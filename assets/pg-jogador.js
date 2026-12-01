/* Perfil do jogador: figurinha grande (holográfica se já foi Pato), números, forma,
   álbum de troféus, melhor/pior partida, por mapa, histórico e companheiros. */
Bonde.pagina({
  menu: 'jogadores',
  render(M, main) {
    const B = Bonde;
    const id = B.params().get('id') || '';
    const p = M.jogadores.get(id);
    if (!p) throw new B.NaoEncontrado('Jogador não encontrado', `Ninguém com o código "${id}" passou pelo servidor. Confira o endereço ou procure no álbum.`, ['Ver o álbum de jogadores', 'jogadores']);
    B.titulo(p.nome);
    B.migalhas([['Início', './'], ['Jogadores', 'jogadores'], [p.nome]]);

    const ps = M.partidas.filter((m) => m.js.some((j) => j.id === id));   // mais recente primeiro
    const minhas = ps.map((m) => m.js.find((j) => j.id === id));
    const hall = B.calcularHall(M);
    const trofeus = hall.porJogador.get(id) || [];
    const reis = B.reinados(M, id);
    const jaFoiPato = trofeus.some((t) => t.premio.chave === 'pato');

    const duas = B.el('div', 'duas');
    duas.append(forma(), melhorPior());
    main.append(cabecalho());
    const rx = B.raioXDaSemana(M);
    const meu = rx && rx.cartoes.find((c) => c.p.id === p.id);
    if (meu) { const box = B.caixa('Raio-X da semana', B.link('premios#raio-x', 'sub', 'Ver de todo mundo')); box.append(B.cartaoRaioX(meu, M)); main.append(box); }
    main.append(boxTrofeus(), duas, porMapa());
    if (p.partidas_armas) main.append(arsenal());
    main.append(historico(), companheiros());

    // ---------------------------------------------------------------
    function cabecalho() {
      const s = B.el('section', 'perfil'); s.setAttribute('aria-labelledby', 'perfil-nome');
      const fig = B.figurinha('div', '', id);
      fig.append(B.avatar(p, 'xl'));
      if (jaFoiPato) B.ativarHolo(fig);
      const info = B.el('div'); info.style.minWidth = '0';
      const h1 = B.el('h1', null, p.nome); h1.id = 'perfil-nome';
      info.append(h1, B.el('div', 'ap', p.apelido));
      const desde = B.el('div', 'desde');
      desde.append(B.el('span', null, p.primeira != null ? `Jogando desde ${B.fmtData(p.primeira)}` : 'Jogando desde a Pré-temporada'));
      if (p.ultima != null) desde.append(B.el('span', null, `Última partida em ${B.fmtData(p.ultima)}`));
      if (p.vitorias + p.derrotas) desde.append(B.el('span', null, `${p.vitorias} vitórias e ${p.derrotas} derrotas (${B.fPct(p.aproveitamento, 0)})`));
      info.append(desde);
      const tit = B.el('div', 'titulos');
      for (const x of reis) tit.append(B.link(B.urlMapa(x.mapa), 'selo rei', '👑 Rei da ' + x.nome));
      const reg = hall.placar.find((r) => r.id === id);
      if (reg) for (const t of [...reg.por.values()].sort((a, b) => a.ruim - b.ruim || b.n - a.n)) tit.append(B.el('span', 'selo' + (t.ruim ? ' ruim' : ''), `${t.n}× ${t.titulo}`));
      if (tit.childNodes.length) info.append(tit);

      const g = B.el('div', 'grade-num');
      const cel = (l, v, sub, c) => { const d = B.el('div', c || ''); d.append(B.el('b', null, v), B.el('span', null, l)); if (sub) d.append(B.el('small', null, sub)); g.append(d); };
      cel('Rating', B.fDec(p.rating, 2), p.partidas < B.CONFIG.MIN_PARTIDAS_GERAL ? 'poucas partidas' : null, 'rt');
      cel('K/D', B.fDec(p.kd, 2), `${p.kills}-${p.deaths}`);
      cel('ADR', p.adr == null ? '—' : B.fDec(p.adr, 1), p.adr == null ? 'sem rounds registrados' : 'dano por round');
      cel('HS %', B.fDec(p.hs_pct, 1), `${p.hs} de ${p.kills}`);
      cel('Kills', B.fInt(p.kills), B.fDec(p.kills / p.partidas, 1) + ' por partida');
      cel('Partidas', B.fInt(p.partidas));
      cel('Dano por partida', B.fInt(p.dano_partida));
      cel('Entry', `${p.entry_wins}/${p.entry_count}`, p.entry_count ? B.fPct(p.entry_pct, 0) + ' das aberturas vencidas' : 'nenhuma abertura disputada');
      cel('Clutch 1v1', `${p.v1_wins}/${p.v1_count}`, p.v1_count ? B.fPct(100 * p.v1_wins / p.v1_count, 0) + ' vencidos' : 'nenhum disputado');
      cel('Clutch 1v2', `${p.v2_wins}/${p.v2_count}`, p.v2_count ? B.fPct(100 * p.v2_wins / p.v2_count, 0) + ' vencidos' : 'nenhum disputado');
      cel('Precisão', B.fPct(p.precisao), `${B.fInt(p.tiros)} tiros`);
      info.append(g);
      s.append(fig, info);
      return s;
    }

    // ---------------------------------------------------------------
    function forma() {
      const n = B.CONFIG.FORMA_PARTIDAS;
      const box = B.caixa('Forma', `Rating nas últimas ${Math.min(n, minhas.length)} partidas`);
      const ult = minhas.slice(0, n).reverse(); // da mais antiga para a mais recente
      if (ult.length < 2) { box.append(B.el('p', 'mini-vazio', 'A forma aparece depois da segunda partida.')); return box; }
      const W = 560, H = 200, topo = 24, base = 150, esq = 34;
      const max = Math.max(1.25, ...ult.map((j) => j.rating)) * 1.12;
      const y = (r) => base - (base - topo) * (r / max);
      const larg = (W - esq) / ult.length;
      const s = B.svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Rating de ${p.nome} nas últimas ${ult.length} partidas: ` + ult.map((j) => B.fDec(j.rating, 2)).join(', ') });
      s.append(B.svgEl('line', { class: 'eixo', x1: esq, x2: W, y1: y(1), y2: y(1) }));
      s.append(B.svgEl('text', { class: 'rot', x: 0, y: y(1) + 4 }, '1,00'));
      ult.forEach((j, i) => {
        const w = Math.min(14, larg * 0.32), x = esq + i * larg + (larg - w) / 2;
        const a = B.svgEl('a', { href: B.urlPartida(j.m) });
        a.append(B.svgEl('title', {}, `Partida ${j.m.rotulo}: Rating ${B.fDec(j.rating, 2)} (${j.kills}-${j.deaths})`));
        a.append(B.svgEl('rect', { x: esq + i * larg, y: topo - 20, width: larg, height: H - topo + 20, fill: 'transparent' }));
        a.append(B.svgEl('rect', { class: 'bar-' + B.classeRating(j.rating), x, y: y(j.rating), width: w, height: Math.max(2, base - y(j.rating)), rx: w / 2 }));
        a.append(B.svgEl('text', { class: 'val', x: x + w / 2, y: y(j.rating) - 7, 'text-anchor': 'middle' }, B.fDec(j.rating, 2)));
        a.append(B.svgEl('text', { class: 'rot', x: x + w / 2, y: base + 20, 'text-anchor': 'middle' }, j.m.t != null ? B.fmtCurto(j.m.t) : j.m.rotulo));
        const res = j.venceu === true ? 'V' : j.venceu === false ? 'D' : '';
        if (res) a.append(B.svgEl('text', { class: 'rot', x: x + w / 2, y: base + 38, 'text-anchor': 'middle' }, res));
        s.append(a);
      });
      const f = B.el('div', 'forma'); f.append(s);
      box.append(f, B.el('p', 'note', 'Cada barra é uma partida; toque para abrir. A linha tracejada é a média (1,00). V e D: vitória e derrota.'));
      return box;
    }

    // ---------------------------------------------------------------
    function boxTrofeus() {
      const box = B.caixa('Troféus', B.link('premios#hall', 'sub', 'Hall da Fama'));
      if (!trofeus.length && !reis.length) { box.append(B.el('p', 'mini-vazio', 'Nenhum troféu ainda. Uma boa semana no servidor resolve isso.')); return box; }
      const album = B.el('div', 'album-trof');
      for (const x of reis) {
        const f = B.figurinha('a', 'mini rei', id + x.mapa); f.href = B.urlMapa(x.mapa);
        f.append(B.el('span', 'icone', '👑'), B.el('span', 'titulo', 'Rei da ' + x.nome), B.el('span', 'quando', `Rating ${B.fDec(x.rei.rating, 2)} no mapa`));
        album.append(f);
      }
      for (const t of trofeus) {
        const a = t.premio;
        const f = B.figurinha('div', 'mini' + (a.ruim ? ' ruim' : '') + (a.chave === 'cegos' ? ' flash' : ''), id + t.semana + a.chave);
        f.title = `${a.valor}. ${a.piada}`;
        f.append(B.medalha(a), B.el('span', 'titulo', a.titulo), B.el('span', 'quando', t.semana === B.PRE ? 'Pré-temporada' : B.intervaloSemana(t.semana)));
        if (a.ruim) f.append(B.el('span', 'carimbo', 'zoeira'));
        album.append(f);
      }
      box.append(album);
      return box;
    }

    // ---------------------------------------------------------------
    function melhorPior() {
      const box = B.caixa('Melhor e pior partida', 'pelo Rating da partida');
      const g = B.el('div', 'mp-card'); g.style.gridTemplateColumns = 'minmax(0,1fr)';
      const cartao = (lbl, j, ruim, piadas) => {
        const a = B.link(B.urlPartida(j.m), ruim ? 'ruim' : '');
        const [t1, t2] = j.m.times;
        const sub = [`Partida ${j.m.rotulo}: ${t1.nome} ${j.m.placar[0]} x ${j.m.placar[1]} ${t2.nome}`];
        if (j.m.mapa) sub.push(`na ${B.nomeMapa(j.m.mapa)}`);
        if (j.m.t != null) sub.push(`em ${B.fmtData(j.m.t)}`);
        a.append(B.el('span', 'lbl', lbl), B.el('span', 'grande', `Rating ${B.fDec(j.rating, 2)}, ${j.kills}-${j.deaths}`),
          B.el('span', 'sub', sub.join(' ')), B.el('span', 'jk', B.escolher(piadas, id + '|' + j.m.chave)));
        g.append(a);
      };
      const melhor = B.topo(minhas, 'rating');
      cartao('Melhor partida', melhor, false, ['Nesse dia ele era o servidor.', 'Jogou como se tivesse lido o manual.', 'Partida pra emoldurar e pendurar na sala.', 'Até o mouse pediu autógrafo.']);
      if (minhas.length >= 2) {
        const pior = minhas.reduce((a, b) => (b.rating < a.rating ? b : a));
        cartao('Pior partida', pior, true, ['Dia de folga da mira.', 'O mouse estava sem pilha, certeza.', 'Até o Pateta do avatar ficou com vergonha.', 'Jogou de olho fechado pra dar chance aos outros.', 'A culpa foi do ping. Sempre é.']);
      } else g.append(B.el('div', 'sub', 'Só uma partida até agora: a pior ainda está por vir.'));
      box.append(g);
      return box;
    }

    // ---------------------------------------------------------------
    function arsenal() {
      const box = B.caixa('Arsenal', `kills por arma em ${B.plural(p.partidas_armas, 'partida', 'partidas')}`);
      const lista = Object.entries(p.armas).sort((a, b) => b[1] - a[1]);
      const total = lista.reduce((s, x) => s + x[1], 0) || 1;
      const max = lista.length ? lista[0][1] : 1;
      const ol = B.el('ol', 'arsenal');
      for (const [arma, q] of lista.slice(0, 10)) {
        const li = B.el('li', arma === 'knife' || arma === 'taser' ? 'esp' : null);
        const barra = B.el('span', 'barra'); barra.style.setProperty('--w', (100 * q / max).toFixed(1) + '%');
        li.append(B.el('span', 'nm', B.nomeArma(arma)), barra, B.el('span', 'q', `${q}`), B.el('span', 'pc', B.fPct(100 * q / total, 0)));
        ol.append(li);
      }
      if (lista.length) box.append(ol); else box.append(B.el('p', 'mini-vazio', 'Nenhuma kill registrada pelo plugin ainda.'));
      const g = B.el('div', 'curios');
      for (const [l, v] of [['na faca', p.facadas], ['de Zeus', p.zeus], ['wallbangs', p.wallbangs], ['no-scope', p.noscopes], ['pela smoke', p.kills_smoke], ['cego', p.kills_cego], ['morreu na faca', p.morreu_faca], ['morreu de Zeus', p.morreu_zeus], ['fogo amigo', p.tks]]) {
        const d = B.el('div', v ? null : 'zero'); d.append(B.el('b', null, B.fInt(v)), B.el('span', null, l)); g.append(d);
      }
      box.append(g);
      return box;
    }

    // ---------------------------------------------------------------
    function porMapa() {
      const box = B.caixa('Por mapa');
      const mapas = [...new Set(ps.filter((m) => m.mapa).map((m) => m.mapa))];
      if (!mapas.length) { box.append(B.el('p', 'mini-vazio', 'Ainda sem mapas registrados. A tabela aparece quando o servidor começar a gravar o mapa de cada partida.')); return box; }
      const linhas = mapas.map((mapa) => {
        const pm = ps.filter((m) => m.mapa === mapa);
        const ag = B.agregar(pm).find((x) => x.id === id);
        return Object.assign(ag, { mapa, nomeMapa: B.nomeMapa(mapa) });
      });
      const comAdr = linhas.some((x) => x.adr != null);
      const cols = [
        { k: 'nomeMapa', rotulo: 'Mapa', cls: 'l', valor: (x) => x.nomeMapa, render: (x) => B.link(B.urlMapa(x.mapa), null, x.nomeMapa) },
        { k: 'partidas', rotulo: 'Partidas' },
        { k: 'vitorias', rotulo: 'V-D', render: (x) => `${x.vitorias}-${x.derrotas}` },
        { k: 'aproveitamento', rotulo: 'Vitórias', render: (x) => (x.aproveitamento == null ? '—' : B.fPct(x.aproveitamento, 0)) },
        { k: 'kd', rotulo: 'K/D', render: (x) => B.fDec(x.kd, 2), classe: (x) => (x.kd >= 1 ? 'good' : 'bad') },
      ];
      if (comAdr) cols.push({ k: 'adr', rotulo: 'ADR', render: (x) => (x.adr == null ? '—' : B.fDec(x.adr, 1)) });
      cols.push({ k: 'rating', rotulo: 'Rating', render: (x) => B.chip(x.rating) });
      box.append(B.tabela(cols, { linhas, ordem: { k: 'partidas', dir: -1 } }));
      const elegiveis = linhas.filter((x) => x.partidas >= B.CONFIG.MIN_PARTIDAS_MAPA_MALDITO);
      if (elegiveis.length >= 2) {
        const mal = elegiveis.reduce((a, b) => (b.rating < a.rating ? b : a));
        const bom = elegiveis.reduce((a, b) => (b.rating > a.rating ? b : a));
        const pm = B.el('p', 'maldito');
        pm.append(B.el('b', null, '☠ Mapa maldito:'), `${mal.nomeMapa}, com Rating ${B.fDec(mal.rating, 2)} em ${B.plural(mal.partidas, 'partida', 'partidas')}. `,
          B.escolher(['Benzedeira já foi chamada.', 'Ele jura que o mapa é bugado.', 'Quando sorteia esse mapa, ele lembra que tem compromisso.', 'Relação complicada: ele ama, o mapa não.'], id + mal.mapa),
          ` O mapa do coração é a ${bom.nomeMapa} (Rating ${B.fDec(bom.rating, 2)}).`);
        box.append(pm);
      } else box.append(B.el('p', 'note', `O mapa maldito aparece quando ele tiver ${B.CONFIG.MIN_PARTIDAS_MAPA_MALDITO} partidas ou mais em pelo menos dois mapas.`));
      return box;
    }

    // ---------------------------------------------------------------
    function historico() {
      const box = B.caixa('Histórico de partidas', B.plural(minhas.length, 'partida', 'partidas'));
      const comAdr = minhas.some((j) => j.adr != null);
      const cols = [
        { k: 't', rotulo: 'Data', cls: 'l', valor: (j) => j.m.t ?? -j.m.matchid * 1e-9 - 1, render: (j) => (j.m.t != null ? B.fmtData(j.m.t) : 'Sem data') },
        { k: 'partida', rotulo: 'Partida', cls: 'l', sort: false, render: (j) => B.link(B.urlPartida(j.m), null, j.m.rotulo) },
        { k: 'mapa', rotulo: 'Mapa', cls: 'l', valor: (j) => j.m.mapa || '', render: (j) => (j.m.mapa ? B.link(B.urlMapa(j.m.mapa), null, B.nomeMapa(j.m.mapa)) : '—') },
        { k: 'time', rotulo: 'Time', cls: 'l', valor: (j) => j.grupo.nome, render: (j) => j.grupo.nome },
        { k: 'placar', rotulo: 'Placar', titulo: 'Placar do time dele primeiro', sort: false, render: (j) => {
          const meu = j.grupo.lado === 2 ? 1 : 0;
          return `${j.m.placar[meu]} x ${j.m.placar[1 - meu]}${j.m.temPlacar ? '' : ' (kills)'}`;
        } },
        { k: 'venceu', rotulo: 'Resultado', cls: 'c', valor: (j) => (j.venceu === true ? 1 : j.venceu === false ? 0 : 0.5), render: (j) => {
          const s = B.el('span', 'vd ' + (j.venceu === true ? 'v' : j.venceu === false ? 'd' : 'e'), j.venceu === true ? 'V' : j.venceu === false ? 'D' : '–');
          s.title = j.venceu === true ? 'Vitória' : j.venceu === false ? 'Derrota' : 'Empate'; return s;
        } },
        { k: 'kills', rotulo: 'K-D', render: (j) => `${j.kills}-${j.deaths}` },
        { k: 'saldo', rotulo: '+/-', valor: (j) => j.kills - j.deaths, render: (j) => B.fSaldo(j.kills - j.deaths), classe: (j) => (j.kills >= j.deaths ? 'good' : 'bad') },
      ];
      if (comAdr) cols.push({ k: 'adr', rotulo: 'ADR', render: (j) => (j.adr == null ? '—' : B.fDec(j.adr, 1)) });
      cols.push({ k: 'rating', rotulo: 'Rating', render: (j) => B.chip(j.rating) });
      box.append(B.tabela(cols, { linhas: minhas, ordem: { k: 't', dir: -1 } }));
      return box;
    }

    // ---------------------------------------------------------------
    function companheiros() {
      const box = B.caixa('Companheiros', 'com quem mais jogou no mesmo time');
      const por = new Map();
      for (const j of minhas) for (const o of j.grupo.js) {
        if (o.id === id) continue;
        let r = por.get(o.id);
        if (!r) { r = { id: o.id, nome: (M.jogadores.get(o.id) || o).nome, apelido: (M.jogadores.get(o.id) || {}).apelido, juntos: 0, v: 0, d: 0 }; por.set(o.id, r); }
        r.juntos++; if (j.venceu === true) r.v++; else if (j.venceu === false) r.d++;
      }
      const lista = [...por.values()].map((r) => Object.assign(r, { apr: r.v + r.d ? 100 * r.v / (r.v + r.d) : null }))
        .sort((a, b) => b.juntos - a.juntos || (b.apr ?? -1) - (a.apr ?? -1)).slice(0, 8);
      if (!lista.length) { box.append(B.el('p', 'mini-vazio', 'Sempre jogou sozinho. Lobo solitário, ou só pateta mesmo.')); return box; }
      box.append(B.tabela([
        { k: 'nome', rotulo: 'Companheiro', cls: 'l', valor: (r) => r.nome, render: (r) => B.linkJogador(r, { apelido: true }) },
        { k: 'juntos', rotulo: 'Partidas juntos' },
        { k: 'v', rotulo: 'V-D', render: (r) => `${r.v}-${r.d}` },
        { k: 'apr', rotulo: 'Aproveitamento', render: (r) => (r.apr == null ? '—' : B.fPct(r.apr, 0)), classe: (r) => (r.apr == null ? '' : r.apr >= 50 ? 'good' : 'bad') },
      ], { linhas: lista, ordem: { k: 'juntos', dir: -1 } }));
      const bom = lista.filter((r) => r.juntos >= 2 && r.apr != null).sort((a, b) => b.apr - a.apr)[0];
      if (bom) box.append(B.el('p', 'note', `Dupla de ouro: com ${bom.nome}, ${B.fPct(bom.apr, 0)} de aproveitamento em ${B.plural(bom.juntos, 'partida', 'partidas')}.`));
      return box;
    }
  },
});
