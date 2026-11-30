/* Perfil do jogador: cabeçalho, forma recente, troféus, melhor/pior partida, por mapa, histórico e companheiros. */
Bonde.pagina({
  menu: 'jogadores',
  render(M, main) {
    const B = Bonde;
    const id = B.params().get('id') || '';
    const p = M.jogadores.get(id);
    if (!p) throw new B.NaoEncontrado('Jogador não encontrado', `Ninguém com o código "${id}" passou pelo servidor. Ou é muito bom em se esconder.`, ['Ver todos os jogadores', 'jogadores.html']);
    B.titulo(p.nome);
    B.migalhas([['Início', 'index.html'], ['Jogadores', 'jogadores.html'], [p.nome]]);

    const ps = M.partidas.filter((m) => m.js.some((j) => j.id === id));   // mais recente primeiro
    const minhas = ps.map((m) => m.js.find((j) => j.id === id));
    const hall = B.calcularHall(M);
    const trofeus = hall.porJogador.get(id) || [];
    const reis = B.reinados(M, id);

    main.append(cabecalho(), B.el('div', 'duas'));
    const duas = main.lastChild;
    duas.append(forma(), boxTrofeus());
    main.append(melhorPior(), porMapa(), historico(), companheiros());

    // ---------------------------------------------------------------
    function cabecalho() {
      const box = B.el('section', 'box'); box.setAttribute('aria-label', 'Perfil');
      const topo = B.el('div', 'perfil');
      const info = B.el('div'); info.style.minWidth = '0';
      info.append(B.el('h1', null, p.nome), B.el('div', 'ap', p.apelido));
      const desde = p.primeira != null ? `Jogando desde ${B.fmtData(p.primeira)}` : 'Jogando desde a Pré-temporada';
      const ult = p.ultima != null ? ` · última partida em ${B.fmtData(p.ultima)}` : '';
      const vd = p.vitorias + p.derrotas ? ` · ${p.vitorias}V ${p.derrotas}D (${B.fPct(p.aproveitamento, 0)})` : '';
      info.append(B.el('div', 'desde', desde + ult + vd));
      const tit = B.el('div', 'titulos');
      for (const x of reis) { const a = B.link(B.urlMapa(x.mapa), 'tag-p rei', '👑 Rei da ' + x.nome); tit.append(a); }
      const reg = hall.placar.find((r) => r.id === id);
      if (reg) for (const t of [...reg.por.values()].sort((a, b) => a.ruim - b.ruim || b.n - a.n)) tit.append(B.el('span', 'tag-p' + (t.ruim ? ' ruim' : ''), `${t.n}× ${t.titulo}`));
      if (tit.childNodes.length) info.append(tit);
      topo.append(B.avatar(p, 'xl'), info);
      box.append(topo);

      const st = B.el('div', 'perfil-stats'); const g = B.el('div', 'stats');
      const cel = (l, v, sub, c) => { const d = B.el('div', c || ''); d.append(B.el('span', null, l), B.el('b', null, v)); if (sub) d.append(B.el('small', null, sub)); g.append(d); };
      cel('Rating', B.fDec(p.rating, 2), p.partidas < B.CONFIG.MIN_PARTIDAS_GERAL ? 'poucas partidas' : null, 'rt');
      cel('K/D', B.fDec(p.kd, 2), `${p.kills}-${p.deaths}`);
      cel('ADR', p.adr == null ? '—' : B.fDec(p.adr, 1), p.adr == null ? 'sem rounds registrados' : 'dano por round');
      cel('HS %', B.fDec(p.hs_pct, 1), `${p.hs} de ${p.kills}`);
      cel('Kills', B.fInt(p.kills), B.fDec(p.kills / p.partidas, 1) + ' por partida');
      cel('Partidas', B.fInt(p.partidas), p.vitorias + p.derrotas ? `${p.vitorias}V ${p.derrotas}D` : null);
      cel('Dano/partida', B.fInt(p.dano_partida));
      cel('Entry', B.fInt(p.entry_wins), p.entry_count ? `de ${p.entry_count} tentativas` : null);
      cel('Clutch 1v1', `${p.v1_wins}/${p.v1_count}`, p.v1_count ? B.fPct(100 * p.v1_wins / p.v1_count, 0) + ' vencidos' : 'nenhum disputado');
      cel('Precisão', B.fPct(p.precisao), `${B.fInt(p.tiros)} tiros`);
      st.append(g); box.append(st);
      return box;
    }

    // ---------------------------------------------------------------
    function forma() {
      const n = B.CONFIG.FORMA_PARTIDAS;
      const box = B.caixa('Forma', `Rating nas últimas ${Math.min(n, minhas.length)} partidas`);
      const ult = minhas.slice(0, n).reverse(); // da mais antiga para a mais recente
      if (ult.length < 2) { box.append(B.el('p', 'mini-vazio', 'Precisa de pelo menos 2 partidas para desenhar a forma.')); return box; }
      const W = 600, H = 190, topo = 22, base = 150, esq = 30;
      const max = Math.max(1.25, ...ult.map((j) => j.rating)) * 1.12;
      const y = (r) => base - (base - topo) * (r / max);
      const larg = (W - esq - 6) / ult.length;
      const s = B.svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Rating de ${p.nome} nas últimas ${ult.length} partidas: ` + ult.map((j) => B.fDec(j.rating, 2)).join(', ') });
      // linha do 1,00 (média)
      s.append(B.svgEl('line', { class: 'eixo', x1: esq, x2: W, y1: y(1), y2: y(1) }));
      s.append(B.svgEl('text', { class: 'rot', x: 0, y: y(1) + 3 }, '1,00'));
      ult.forEach((j, i) => {
        const x = esq + i * larg + larg * 0.18, w = larg * 0.64;
        const a = B.svgEl('a', { href: B.urlPartida(j.m) });
        a.append(B.svgEl('title', {}, `Partida ${j.m.rotulo}: Rating ${B.fDec(j.rating, 2)} (${j.kills}-${j.deaths})`));
        a.append(B.svgEl('rect', { class: 'bar-' + B.classeRating(j.rating), x, y: y(j.rating), width: w, height: Math.max(1, base - y(j.rating)), rx: 2 }));
        a.append(B.svgEl('text', { class: 'val', x: x + w / 2, y: y(j.rating) - 5, 'text-anchor': 'middle' }, B.fDec(j.rating, 2)));
        a.append(B.svgEl('text', { class: 'rot', x: x + w / 2, y: base + 17, 'text-anchor': 'middle' }, j.m.t != null ? B.fmtCurto(j.m.t) : j.m.rotulo));
        const res = j.venceu === true ? 'V' : j.venceu === false ? 'D' : '';
        if (res) a.append(B.svgEl('text', { class: 'rot', x: x + w / 2, y: base + 32, 'text-anchor': 'middle' }, res));
        s.append(a);
      });
      const f = B.el('div', 'forma'); f.append(s);
      box.append(f, B.el('p', 'note', 'Cada barra é uma partida (clique para abrir). Verde acima de 1,10, vermelho abaixo de 0,90. V/D: vitória ou derrota.'));
      return box;
    }

    // ---------------------------------------------------------------
    function boxTrofeus() {
      const box = B.caixa('Troféus do Bonde', B.link('premios.html#hall', 'sub', 'Hall da Fama ›'));
      if (!trofeus.length && !reis.length) { box.append(B.el('p', 'mini-vazio', 'Nenhum troféu ainda. O Hall da Fama está de portas abertas.')); return box; }
      const ul = B.el('ul', 'trof-sem');
      if (reis.length) {
        const li = B.el('li'); const tags = B.el('span', 'tags');
        for (const x of reis) tags.append(B.link(B.urlMapa(x.mapa), 'tag-p rei', `👑 Rei da ${x.nome} (Rating ${B.fDec(x.rei.rating, 2)})`));
        li.append(B.el('span', 'sem', 'Títulos de mapa'), tags); ul.append(li);
      }
      const porSemana = new Map();
      for (const t of trofeus) { if (!porSemana.has(t.semana)) porSemana.set(t.semana, []); porSemana.get(t.semana).push(t.premio); }
      for (const [k, lista] of porSemana) {
        const li = B.el('li'); const tags = B.el('span', 'tags');
        for (const a of lista.sort((x, y) => x.ruim - y.ruim)) { const t = B.el('span', 'tag-p' + (a.ruim ? ' ruim' : ''), `${a.icone} ${a.titulo}`); t.title = `${a.valor}. ${a.piada}`; tags.append(t); }
        li.append(B.el('span', 'sem', B.rotuloSemana(k, true)), tags); ul.append(li);
      }
      box.append(ul);
      return box;
    }

    // ---------------------------------------------------------------
    function melhorPior() {
      const box = B.caixa('Melhor e pior partida', 'pelo Rating da partida');
      const g = B.el('div', 'mp-card');
      const cartao = (lbl, j, ruim, piadas) => {
        const a = B.link(B.urlPartida(j.m), ruim ? 'ruim' : '');
        const [t1, t2] = j.m.times;
        a.append(B.el('span', 'lbl', lbl), B.el('span', 'grande', `Rating ${B.fDec(j.rating, 2)} · ${j.kills}-${j.deaths}`),
          B.el('span', 'sub', `Partida ${j.m.rotulo}: ${t1.nome} ${j.m.placar[0]} x ${j.m.placar[1]} ${t2.nome}${j.m.mapa ? ' · ' + B.nomeMapa(j.m.mapa) : ''}${j.m.t != null ? ' · ' + B.fmtData(j.m.t) : ''}`),
          B.el('span', 'jk', B.escolher(piadas, id + '|' + j.m.chave)));
        g.append(a);
      };
      const melhor = B.topo(minhas, 'rating');
      cartao('Melhor partida', melhor, false, ['Nesse dia ele era o servidor.', 'Jogou como se tivesse lido o manual.', 'Partida pra emoldurar e pendurar na sala.', 'Até o mouse pediu autógrafo.']);
      if (minhas.length >= 2) {
        const pior = minhas.reduce((a, b) => (b.rating < a.rating ? b : a));
        cartao('Pior partida', pior, true, ['Dia de folga da mira.', 'O mouse estava sem pilha, certeza.', 'Até o pato do avatar ficou com vergonha.', 'Jogou de olho fechado pra dar chance aos outros.', 'A culpa foi do ping. Sempre é.']);
      } else g.append(B.el('div', 'sub', 'Só uma partida: a pior ainda está por vir.'));
      box.append(g);
      return box;
    }

    // ---------------------------------------------------------------
    function porMapa() {
      const box = B.caixa('Por mapa');
      const mapas = [...new Set(ps.filter((m) => m.mapa).map((m) => m.mapa))];
      if (!mapas.length) { box.append(B.el('p', 'mini-vazio', 'Ainda sem mapas registrados para este jogador.')); return box; }
      const linhas = mapas.map((mapa) => {
        const pm = ps.filter((m) => m.mapa === mapa);
        const ag = B.agregar(pm).find((x) => x.id === id);
        return Object.assign(ag, { mapa, nomeMapa: B.nomeMapa(mapa) });
      });
      const comAdr = linhas.some((x) => x.adr != null);
      const cols = [
        { k: 'nomeMapa', rotulo: 'Mapa', cls: 'l', valor: (x) => x.nomeMapa, render: (x) => B.link(B.urlMapa(x.mapa), null, x.nomeMapa) },
        { k: 'partidas', rotulo: 'P', titulo: 'Partidas' },
        { k: 'vitorias', rotulo: 'V-D', render: (x) => `${x.vitorias}-${x.derrotas}` },
        { k: 'aproveitamento', rotulo: 'Vit. %', render: (x) => (x.aproveitamento == null ? '—' : B.fPct(x.aproveitamento, 0)) },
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
        pm.append(B.el('b', null, '☠ Mapa maldito'), `${mal.nomeMapa}: Rating ${B.fDec(mal.rating, 2)} em ${B.plural(mal.partidas, 'partida', 'partidas')}. `,
          B.escolher(['Benzedeira já foi chamada.', 'Ele jura que o mapa é bugado.', 'Quando sorteia esse mapa, ele lembra que tem compromisso.', 'Relação complicada: ele ama, o mapa não.'], id + mal.mapa),
          ` Mapa do coração: ${bom.nomeMapa} (Rating ${B.fDec(bom.rating, 2)}).`);
        box.append(pm);
      } else box.append(B.el('p', 'note', `O "Mapa maldito" aparece quando ele tiver ${B.CONFIG.MIN_PARTIDAS_MAPA_MALDITO}+ partidas em pelo menos dois mapas.`));
      return box;
    }

    // ---------------------------------------------------------------
    function historico() {
      const box = B.caixa('Histórico de partidas', B.plural(minhas.length, 'partida', 'partidas'));
      const comAdr = minhas.some((j) => j.adr != null);
      const cols = [
        { k: 't', rotulo: 'Data', cls: 'l', valor: (j) => j.m.t ?? -j.m.matchid * 1e-9 - 1, render: (j) => (j.m.t != null ? B.fmtData(j.m.t) : 'sem data') },
        { k: 'partida', rotulo: 'Partida', cls: 'l', sort: false, render: (j) => B.link(B.urlPartida(j.m), null, j.m.rotulo) },
        { k: 'mapa', rotulo: 'Mapa', cls: 'l', valor: (j) => j.m.mapa || '', render: (j) => (j.m.mapa ? B.link(B.urlMapa(j.m.mapa), null, B.nomeMapa(j.m.mapa)) : '—') },
        { k: 'time', rotulo: 'Time', cls: 'l', valor: (j) => j.grupo.nome, render: (j) => j.grupo.nome },
        { k: 'placar', rotulo: 'Placar', titulo: 'Placar do time dele primeiro', sort: false, render: (j) => {
          const meu = j.grupo.lado === 2 ? 1 : 0;
          return `${j.m.placar[meu]} x ${j.m.placar[1 - meu]}${j.m.temPlacar ? '' : ' k'}`;
        } },
        { k: 'venceu', rotulo: 'Res.', cls: 'c', valor: (j) => (j.venceu === true ? 1 : j.venceu === false ? 0 : 0.5), render: (j) => {
          const s = B.el('span', 'vd ' + (j.venceu === true ? 'v' : j.venceu === false ? 'd' : 'e'), j.venceu === true ? 'V' : j.venceu === false ? 'D' : '–');
          s.title = j.venceu === true ? 'Vitória' : j.venceu === false ? 'Derrota' : 'Empate'; return s;
        } },
        { k: 'kills', rotulo: 'K-D', render: (j) => `${j.kills}-${j.deaths}` },
        { k: 'saldo', rotulo: '+/-', valor: (j) => j.kills - j.deaths, render: (j) => B.fSaldo(j.kills - j.deaths), classe: (j) => (j.kills >= j.deaths ? 'good' : 'bad') },
      ];
      if (comAdr) cols.push({ k: 'adr', rotulo: 'ADR', render: (j) => (j.adr == null ? '—' : B.fDec(j.adr, 1)) });
      cols.push({ k: 'rating', rotulo: 'Rating', render: (j) => B.chip(j.rating) });
      box.append(B.tabela(cols, { linhas: minhas, ordem: { k: 't', dir: -1 } }));
      if (minhas.some((j) => !j.m.temPlacar)) box.append(B.el('p', 'note', '"k" no placar: soma das kills de cada time, porque o placar de rounds não foi registrado.'));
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
      if (!lista.length) { box.append(B.el('p', 'mini-vazio', 'Sempre jogou sozinho. Lobo solitário (ou pato).')); return box; }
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
