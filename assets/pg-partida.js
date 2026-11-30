/* Partida: placar grande, mapa/data/vencedor, manchete, destaques e placar completo dos dois times. */
Bonde.pagina({
  menu: 'resultados',
  render(M, main) {
    const B = Bonde;
    const id = B.params().get('id') || '';
    const m = M.porChave.get(id);
    if (!m) throw new B.NaoEncontrado('Partida não encontrada', `Não existe partida com o código "${id}". Talvez ela ainda nem tenha acontecido.`, ['Ver todos os resultados', 'resultados.html']);
    const [t1, t2] = m.times;
    B.titulo(`Partida ${m.rotulo}: ${t1.nome} x ${t2.nome}`);
    B.migalhas([['Início', 'index.html'], ['Resultados', 'resultados.html'], ['Partida ' + m.rotulo]]);

    // ---- Cabeçalho com placar grande
    const head = B.el('section', 'box');
    head.setAttribute('aria-label', 'Placar da partida');
    const pz = B.el('div', 'placarzao');
    const lado = (t, n) => {
      const d = B.el('div', 'lado' + (m.vence && m.vence !== n ? ' perde' : ''));
      const res = m.vence === 0 ? ['Empate', ''] : m.vence === n ? ['Vitória', 'good'] : ['Derrota', 'bad'];
      d.append(B.avatarTime(t, 'lg'), B.el('span', 't', t.nome), B.el('span', 'res ' + res[1], res[0]));
      return d;
    };
    const centro = B.el('div');
    const nm = B.el('div', 'num');
    const cls = (n) => (m.vence === 0 ? 'e' : m.vence === n ? 'w' : 'l');
    nm.append(B.el('span', cls(1), String(m.placar[0])), B.el('span', 'x', ':'), B.el('span', cls(2), String(m.placar[1])));
    centro.append(nm, B.el('div', 'unid', m.temPlacar ? 'rounds' : 'soma das kills (placar não registrado)'));
    pz.append(lado(t1, 1), centro, lado(t2, 2));
    head.append(pz);

    const meta = B.el('div', 'meta-partida');
    const item = (rot, val) => { const s = B.el('span', null, rot + ': '); if (val instanceof Node) s.append(val); else s.append(B.el('b', null, val)); meta.append(s); };
    if (m.mapa) { const a = B.link(B.urlMapa(m.mapa)); a.append(B.el('b', null, B.nomeMapa(m.mapa))); item('Mapa', a); } else item('Mapa', 'não registrado');
    item('Data', m.t != null ? B.fmtDataHora(m.t) : 'sem data (Pré-temporada)');
    if (m.duracao) item('Duração', `${m.duracao} min`);
    item('Vencedor', m.vence ? B.ladosPorResultado(m).v.nome + (m.temPlacar ? '' : ' (pelas kills)') : 'ninguém');
    if (m.semana !== B.PRE) item('Semana', B.intervaloSemana(m.semana));
    head.append(meta);
    const h = B.manchetePartida(m);
    if (h) { const p = B.el('p', 'manchete'); p.append(B.el('b', null, 'Plantão'), h[0] + h[1]); head.append(p); }

    // ---- Destaques do jogo
    const dest = B.caixa('Destaques do jogo');
    const g = B.el('div', 'destaques');
    const todos = m.js;
    const cartao = (lbl, j, val) => { if (!j) return; const d = B.el('div'); d.append(B.el('span', 'lbl', lbl), B.linkJogador(j), B.el('span', 'val', val)); g.append(d); };
    cartao('🦆 Pato da partida', B.topo(todos, 'rating'), 'Rating ' + B.fDec(B.topo(todos, 'rating').rating, 2));
    const k = B.topo(todos, 'kills'); cartao('Mais kills', k, `${k.kills} kills`);
    const dn = B.topo(todos, 'damage'); cartao(m.rounds ? 'Maior ADR' : 'Mais dano', dn, m.rounds ? `${B.fDec(dn.adr, 1)} ADR` : `${B.fInt(dn.damage)} de dano`);
    const hsL = todos.filter((j) => j.kills >= 5); if (hsL.length) { const x = B.topo(hsL, 'hs_pct'); cartao('Mira na testa', x, `${B.fPct(x.hs_pct)} de HS`); }
    const en = B.topo(todos, 'entry_wins'); if (en.entry_wins) cartao('Abre-lata', en, `${en.entry_wins} entries`);
    const cl = B.topo(todos, 'v1_wins'); if (cl.v1_wins) cartao('Sangue frio', cl, `${cl.v1_wins} clutch 1v1`);
    const fl = B.topo(todos, 'enemies_flashed'); if (fl.enemies_flashed) cartao('Fábrica de cegos', fl, `${fl.enemies_flashed} cegados`);
    const sc = B.topo(todos, 'deaths'); cartao('Saco de pancada', sc, `${sc.deaths} mortes`);
    dest.append(g);

    // ---- Placar completo de cada time
    const colunas = [
      { k: 'nome', rotulo: 'Jogador', cls: 'l stk', valor: (j) => j.nome, render: (j) => B.linkJogador(M.jogadores.get(j.id) || j, { apelido: true }) },
      { k: 'kills', rotulo: 'K-D', titulo: 'Kills e mortes', render: (j) => `${j.kills}-${j.deaths}` },
      { k: 'saldo', rotulo: '+/-', valor: (j) => j.kills - j.deaths, render: (j) => B.fSaldo(j.kills - j.deaths), classe: (j) => (j.kills >= j.deaths ? 'good' : 'bad') },
      { k: 'assists', rotulo: 'A', titulo: 'Assistências' },
    ];
    if (m.rounds) colunas.push({ k: 'adr', rotulo: 'ADR', titulo: `Dano ÷ ${m.rounds} rounds`, render: (j) => B.fDec(j.adr, 1) });
    colunas.push(
      { k: 'damage', rotulo: 'Dano', render: (j) => B.fInt(j.damage) },
      { k: 'hs_pct', rotulo: 'HS %', render: (j) => B.fDec(j.hs_pct, 1) },
      { k: 'entry_wins', rotulo: 'Entry', titulo: 'Entries vencidos / tentados', render: (j) => `${j.entry_wins}/${j.entry_count}` },
      { k: 'v1_wins', rotulo: '1v1', titulo: 'Clutches 1v1 vencidos / disputados', render: (j) => `${j.v1_wins}/${j.v1_count}` },
      { k: 'multikills', rotulo: '3k+', titulo: 'Rounds com 3+ kills' },
      { k: 'enemies_flashed', rotulo: 'Flash', titulo: 'Inimigos cegados' },
      { k: 'rating', rotulo: 'Rating', render: (j) => B.chip(j.rating) },
    );
    const placares = [];
    for (const t of m.times) {
      if (!t.js.length) continue;
      const res = m.vence === 0 || !t.lado ? '' : m.vence === t.lado ? ' · vitória' : ' · derrota';
      const box = B.caixa(t.nome, `${t.kills} kills${res}`);
      box.append(B.tabela(colunas, { linhas: t.js, ordem: { k: 'rating', dir: -1 } }));
      placares.push(box);
    }

    // ---- Navegação entre partidas
    const i = M.partidas.indexOf(m);
    const navp = B.el('nav', 'navpartidas'); navp.setAttribute('aria-label', 'Outras partidas');
    const ant = M.partidas[i + 1], prox = M.partidas[i - 1];
    navp.append(ant ? B.link(B.urlPartida(ant), null, `‹ Partida anterior (${ant.rotulo})`) : B.el('span'));
    navp.append(prox ? B.link(B.urlPartida(prox), null, `Próxima partida (${prox.rotulo}) ›`) : B.el('span'));

    main.append(head, dest, ...placares, navp);
    if (!m.rounds) main.append(B.el('p', 'note', 'Sem placar de rounds registrado, então o ADR (dano por round) fica de fora.'));
  },
});
