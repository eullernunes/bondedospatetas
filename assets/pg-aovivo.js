/* Ao vivo: o que está rolando agora no servidor. Recebe o estado do serviço
   (Cloudflare Worker) por WebSocket; se o WebSocket cair, consulta a cada 5 s.
   Placar com a foto do mapa, rounds, killfeed, tabela de cada time e quem está online. */
Bonde.pagina({
  menu: 'aovivo',
  render(M, main) {
    const B = Bonde;
    B.titulo('Ao vivo');
    B.migalhas([['Início', './'], ['Ao vivo']]);

    const raiz = B.el('div', 'aovivo');
    main.append(raiz);
    const base = B.CONFIG.API_URL;
    let ultimo = null;

    // ------------------------------------------------------------ acesso (login com a Steam)
    function portao(titulo, texto, comBotao) {
      const d = B.el('div', 'av-portao');
      d.append(B.el('h2', null, titulo), B.el('p', null, texto));
      if (comBotao) d.append(B.link(B.urlEntrar(), 'btn-steam', 'Entrar com a Steam'));
      raiz.replaceChildren(d);
    }
    B.sessao().then((u) => {
      const erroLogin = B.params().get('erro') === 'login';
      if (!u.logado) {
        return portao(erroLogin ? 'Não deu para entrar com a Steam' : 'Ao vivo é só para o bonde',
          erroLogin ? 'Tente de novo. Se continuar, avise um admin.' : 'Entre com a sua conta Steam para acompanhar placar, killfeed e o TAB de cada partida. Sua senha fica só na Steam.', true);
      }
      if (u.status === 'pendente') return portao('Aguardando liberação', `Oi, ${u.nome}! Você ainda não jogou no servidor, então um admin do bonde precisa liberar seu acesso. Volte daqui a pouco.`);
      if (u.status === 'recusado') return portao('Acesso não liberado', 'Um admin do bonde não liberou o seu acesso ao ao vivo.');
      if (u.status === 'bloqueado') return portao('Acesso bloqueado', 'Seu acesso ao ao vivo foi bloqueado por um admin do bonde.');
      conectar();
    });

    // ------------------------------------------------------------ conexão
    let ws = null, tentativas = 0, timerPoll = null, semAcesso = false;
    let difRelogio = 0; // relógio do serviço menos o de quem vê (para o tempo do round bater)
    const aplicar = (e) => { ultimo = e; if (e.agora) difRelogio = Date.parse(e.agora) - Date.now(); desenhar(e); };
    /** Sessão venceu, saiu em outra aba ou foi bloqueado: para tudo e mostra o porquê. */
    function perdeuAcesso(status) {
      semAcesso = true; pararPoll(); try { ws && ws.close(); } catch {}
      if (status === 401) portao('Sua sessão acabou', 'Entre de novo com a Steam para continuar acompanhando.', true);
      else portao('Sem acesso ao ao vivo', 'Seu acesso foi retirado por um admin do bonde.');
    }
    function poll() {
      fetch(base + '/estado', { cache: 'no-store', credentials: 'include' })
        .then((r) => {
          if (r.status === 401 || r.status === 403) { perdeuAcesso(r.status); return null; }
          return r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status));
        })
        .then((e) => { if (e && !semAcesso) aplicar(e); })
        .catch(() => { if (!ultimo && !semAcesso) desenharErro(); });
    }
    function conectar() {
      if (semAcesso) return;
      try { ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws'); } catch { iniciarPoll(); return; }
      ws.onmessage = (m) => { tentativas = 0; pararPoll(); aplicar(JSON.parse(m.data)); };
      ws.onclose = () => { if (semAcesso) return; iniciarPoll(); setTimeout(conectar, Math.min(30000, 2000 * 2 ** tentativas++)); };
      ws.onerror = () => { try { ws.close(); } catch {} };
    }
    function iniciarPoll() { if (!timerPoll && !semAcesso) { poll(); timerPoll = setInterval(poll, 5000); } }
    function pararPoll() { clearInterval(timerPoll); timerPoll = null; }
    // O relógio do "há X s" e o "servidor parado" mudam mesmo sem evento novo.
    setInterval(() => { if (ultimo && !semAcesso) desenhar(ultimo); }, 15000);
    // Tempo do round (BondeKills 2.2+): conta sozinho no navegador, segundo a segundo.
    const relogioAtivo = (e) => (e.servidor.online && !e.servidor.aquecimento ? e.servidor.relogio || null : null);
    function atualizarRelogios() {
      const r = ultimo && !semAcesso ? relogioAtivo(ultimo) : null;
      const txt = B.textoRelogio(r, Date.now() + difRelogio);
      for (const el of raiz.querySelectorAll('.av-relogio')) {
        el.textContent = txt;
        el.hidden = !txt;
        el.className = 'av-relogio' + (r ? ' f-' + r.fase : '');
      }
    }
    setInterval(atualizarRelogios, 1000);
    function relogioEl() { const el = B.el('span', 'av-relogio'); el.setAttribute('aria-label', 'Tempo do round'); el.hidden = true; return el; }

    // ------------------------------------------------------------ desenho
    const jogadorSite = (j) => (j && j.id && M.jogadores.get(j.id)) || j;
    function nomeLink(j, cls) {
      if (!j) return B.el('span', cls, '?');
      const s = jogadorSite(j);
      const a = j.id ? B.link(B.urlJogador(j.id), cls, s.nome || j.nome) : B.el('span', cls, j.nome);
      return a;
    }

    function desenharErro() {
      raiz.replaceChildren(B.vazio('Sem sinal do servidor', 'Não deu para falar com o serviço ao vivo agora. A página tenta de novo sozinha a cada poucos segundos.'));
    }

    function desenhar(e) {
      const p = e.partida;
      // Partida cancelada (restart, troca de modo ou de mapa) não fica na tela.
      const recente = p && (p.ativa || (!p.cancelada && p.fim && Date.now() - Date.parse(p.fim) < 2 * 3600 * 1000));
      raiz.replaceChildren(faixaStatus(e, p));
      if (recente) raiz.append(placar(p), killfeedETimes(e, p));
      else raiz.append(semPartida(e));
      atualizarRelogios();
    }

    function faixaStatus(e, p) {
      const d = B.el('div', 'av-status');
      let txt, cls;
      if (p && p.ativa) { txt = 'AO VIVO'; cls = 'ligado'; }
      else if (e.servidor.online) {
        const competitivo = !e.servidor.modo || /compet/i.test(e.servidor.modo);
        txt = e.servidor.aquecimento ? 'Servidor no aquecimento' : competitivo ? 'Servidor ligado, sem partida valendo' : 'Servidor ligado';
        cls = 'online';
      }
      else { txt = 'Servidor parado'; cls = 'off'; }
      d.classList.add(cls);
      d.append(B.el('i', 'ponto'), B.el('b', null, txt));
      if (e.servidor.online && e.servidor.modo) d.append(B.el('span', 'modo', e.servidor.modo));
      if (e.servidor.online && e.servidor.mapa) {
        const partes = [B.nomeMapa(e.servidor.mapa)];
        if (e.servidor.round && !e.servidor.aquecimento) partes.push('round ' + e.servidor.round);
        partes.push(B.plural(e.servidor.jogadores.filter((j) => !j.bot).length, 'pessoa', 'pessoas') + ' no servidor');
        d.append(B.el('span', null, partes.join(' · ')));
        if (!(p && p.ativa)) d.append(relogioEl()); // com partida valendo, o relógio fica no placar
      }
      if (p && p.cancelada && !p.ativa && p.fim && Date.now() - Date.parse(p.fim) < 30 * 60 * 1000) d.append(B.el('span', null, 'A última partida foi reiniciada ou cancelada.'));
      if (e.atualizado_em) d.append(B.el('span', 'quando', 'último evento ' + B.tempoRelativo(Date.parse(e.atualizado_em))));
      return d;
    }

    /** Antes do primeiro round o MatchZy ainda não mandou os times: monta pelo sinal de vida (quem está de CT e de TR). */
    function timesProvisorios() {
      const js = (ultimo && ultimo.servidor.jogadores) || [];
      const grupo = (lado, nome) => ({ nome, placar: 0, lado, provisorio: true, jogadores: js.filter((j) => j.lado === lado).map((j) => ({ id: j.id, nome: j.nome, k: 0, d: 0, a: 0, dano: 0, hs: 0 })) });
      return { team1: grupo('ct', 'CT'), team2: grupo('t', 'TR') };
    }

    function placar(p) {
      if (!p.times.team1 || !p.times.team2) p.times = timesProvisorios();
      const t1 = p.times.team1;
      const t2 = p.times.team2;
      const mapa = p.mapa || (ultimo && ultimo.servidor.mapa);
      const tx = B.el('section', 'transmissao av-placar');
      tx.setAttribute('aria-label', 'Placar ao vivo');
      if (mapa) { const fundo = B.el('div', 'av-fundo capa capa-' + mapa); fundo.setAttribute('aria-hidden', 'true'); tx.append(fundo); }
      const pl = B.el('div', 'placar');
      const lado = (t, cls) => {
        const d = B.el('div', 'lado ' + cls + ' lado-' + (t.lado || 'x'));
        const txt = B.el('div');
        const st = !p.ativa && p.vencedor ? (p.vencedor === (cls === 'a' ? 'team1' : 'team2') ? ['Vitória', 'v'] : ['Derrota', '']) : [t.lado === 'ct' ? 'jogando de CT' : t.lado === 't' ? 'jogando de TR' : '', ''];
        txt.append(B.el('span', 't', t.nome), B.el('span', 'res ' + st[1], st[0]));
        const cap = t.jogadores.find((j) => j.nome === t.nome) || t.jogadores[0];
        d.append(cap ? B.avatar(jogadorSite(cap), 'lg') : B.avatar({ nome: t.nome }, 'lg', true), txt);
        return d;
      };
      const centro = B.el('div');
      const nm = B.el('div', 'num');
      nm.append(B.el('span', 'n-' + (t1.lado || 'x'), String(t1.placar)), B.el('span', 'x', ':'), B.el('span', 'n-' + (t2.lado || 'x'), String(t2.placar)));
      centro.append(nm, B.el('div', 'unid', p.ativa ? `round ${p.round + 1}` : 'fim de jogo'));
      if (p.ativa) centro.append(relogioEl());
      pl.append(lado(t1, 'a'), centro, lado(t2, 'b'));
      tx.append(pl);
      // Sequência de rounds: cada marcador na cor do lado de quem ganhou
      if (p.rounds.length) {
        const r = B.el('div', 'av-rounds'); r.setAttribute('aria-label', 'Rounds');
        for (const rd of p.rounds) {
          const i = B.el('i', (rd.lado || 'x') + (rd.time === 'team1' ? ' t1' : ' t2'));
          i.title = `Round ${rd.n}: ${rd.time === 'team1' ? t1.nome : t2.nome}`;
          if (rd.n === 13) r.append(B.el('span', 'meio'));
          r.append(i);
        }
        tx.append(r);
      }
      const meta = B.el('div', 'meta-partida');
      const item = (rot, val) => { const s = B.el('span', null, rot); const b = B.el('b'); if (val instanceof Node) b.append(val); else b.textContent = val; s.prepend(b); meta.append(s); };
      item('Mapa', mapa ? B.link(B.urlMapa(mapa), null, B.nomeMapa(mapa)) : '?');
      item('Começou', B.fmtHora(Date.parse(p.inicio)));
      item('Rounds jogados', String(p.rounds.length));
      tx.append(meta);
      return tx;
    }

    /** Placar de jogadores (o mesmo do TAB). rounds > 0 mostra ADR. Quem está morto aparece apagado. */
    function tabelaJogadores(lista, rounds) {
      const cols = [
        { k: 'nome', rotulo: 'Jogador', cls: 'l stk', valor: (j) => j.nome, render: (j) => { const n = j.id ? B.linkJogador(jogadorSite(j)) : B.el('span', 'pl', j.nome + (j.bot ? ' (bot)' : '')); if (j.vivo === false) n.classList.add('morto'); return n; } },
        { k: 'k', rotulo: 'K' }, { k: 'd', rotulo: 'M' }, { k: 'a', rotulo: 'A' },
        { k: 'saldo', rotulo: '+/-', valor: (j) => j.k - j.d, render: (j) => B.fSaldo(j.k - j.d), classe: (j) => (j.k >= j.d ? 'good' : 'bad') },
      ];
      if (rounds > 0) cols.push({ k: 'adr', rotulo: 'ADR', valor: (j) => j.dano / rounds, render: (j) => B.fDec(j.dano / rounds, 0) });
      cols.push({ k: 'hs', rotulo: 'HS %', valor: (j) => (j.k ? (100 * j.hs) / j.k : 0), render: (j) => (j.k ? B.fDec((100 * j.hs) / j.k, 0) : '0') });
      if (lista.some((j) => j.mvp)) cols.push({ k: 'mvp', rotulo: 'MVP', titulo: 'Estrelas de MVP' });
      return B.tabela(cols, { linhas: lista, ordem: { k: 'k', dir: -1 } });
    }
    /** Jogadores do sinal de vida (BondeKills 2.1+), com o placar do TAB. Vazio se o plugin for antigo. */
    const aoVivo = (e) => (e.servidor.online ? e.servidor.jogadores.filter((j) => j.k != null && j.lado) : []);
    const timeAoVivo = (e, lado) => aoVivo(e).filter((j) => j.lado === lado).map((j) => ({ ...j, dano: j.dano || 0, hs: j.hs || 0 }));

    function killfeedETimes(e, p) {
      const wrap = B.el('div', 'av-corpo');
      // Tabelas dos dois times: placar ao vivo do sinal de vida (a cada 10 s); sem ele, o do fim do round (MatchZy)
      const times = B.el('div', 'av-times');
      for (const k of ['team1', 'team2']) {
        const t = p.times[k];
        if (!t) continue;
        const box = B.caixa(t.nome, t.lado === 'ct' ? 'CT' : t.lado === 't' ? 'TR' : '', { cls: 'av-time lado-' + (t.lado || 'x') });
        const vivo = t.lado ? timeAoVivo(e, t.lado) : [];
        box.append(tabelaJogadores(vivo.length ? vivo : t.jogadores, Math.max(1, p.rounds.length)));
        times.append(box);
      }
      // Killfeed
      const kf = B.caixa('Killfeed', e.killfeed.length ? B.plural(e.killfeed.length, 'kill recente', 'kills recentes') : '');
      if (!e.killfeed.length) kf.append(B.el('p', 'mini-vazio', 'Nenhuma kill ainda. Assim que alguém cair, aparece aqui.'));
      else {
        const ol = B.el('ol', 'av-kf');
        for (const k of e.killfeed.slice(0, 25)) {
          const li = B.el('li');
          const arma = B.el('span', 'arma' + (k.arma === 'knife' || k.arma.includes('knife') || k.arma === 'taser' ? ' esp' : ''), B.nomeArma(k.arma.includes('knife') || k.arma.includes('bayonet') ? 'knife' : k.arma));
          const tags = B.el('span', 'tags');
          if (k.hs) tags.append(B.el('i', 'hs', 'HS'));
          if (k.wallbang) tags.append(B.el('i', null, 'parede'));
          if (k.smoke) tags.append(B.el('i', null, 'smoke'));
          if (k.noscope) tags.append(B.el('i', null, 'no-scope'));
          if (k.cego) tags.append(B.el('i', null, 'cego'));
          li.append(B.el('span', 'rd', k.round ? 'R' + k.round : ''), nomeLink(k.matador, 'q ' + (k.matador?.lado || 'x')), arma, tags, nomeLink(k.vitima, 'q morto ' + (k.vitima?.lado || 'x')));
          ol.append(li);
        }
        kf.append(ol);
      }
      wrap.append(times, kf);
      return wrap;
    }

    function semPartida(e) {
      const d = B.el('div', 'av-sem');
      const quem = e.servidor.online ? e.servidor.jogadores.filter((j) => !j.bot) : [];
      const box = B.caixa('No servidor agora', e.servidor.online ? B.plural(quem.length, 'pessoa', 'pessoas') : '');
      if (!e.servidor.online) box.append(B.vazio('Ninguém jogando', 'Quando alguém der .start no competitivo, o placar, o killfeed e a tabela aparecem aqui na hora.', B.link('resultados', 'sub', 'Ver os últimos resultados')));
      else if (!quem.length) box.append(B.el('p', 'mini-vazio', 'Servidor ligado e vazio. Bora jogar?'));
      else if (aoVivo(e).length) {
        // Placar ao vivo em qualquer modo: por time (Retake, Competitivo no aquecimento) ou todo mundo junto (Arena, DM)
        const individual = /arena|death|dm/i.test(e.servidor.modo || '') || /^am_/.test(e.servidor.mapa || '');
        if (individual) box.append(tabelaJogadores(aoVivo(e), 0));
        else {
          const pl = e.servidor.placar;
          for (const [lado, nome] of [['ct', 'CT'], ['t', 'TR']]) {
            const lista = timeAoVivo(e, lado);
            if (!lista.length) continue;
            const t = B.el('div', 'av-time lado-' + lado);
            t.append(B.el('h3', null, pl ? `${nome} · ${pl[lado]}` : nome), tabelaJogadores(lista, 0));
            box.append(t);
          }
        }
      } else {
        const ul = B.el('ul', 'av-online');
        for (const j of quem) { const li = B.el('li', j.lado || 'x'); li.append(j.id ? B.linkJogador(jogadorSite(j)) : B.el('span', 'pl', j.nome)); ul.append(li); }
        box.append(ul);
      }
      d.append(box);
      if (e.killfeed.length) d.append(killfeedETimes(e, { times: {}, rounds: [] }));
      return d;
    }
  },
});
