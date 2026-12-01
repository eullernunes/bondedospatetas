/* Partida: placar de transmissão (lado azul à esquerda, dourado à direita), pips,
   destaques em figurinhas e o placar completo de cada time. */
Bonde.pagina({
  menu: 'resultados',
  render(M, main) {
    const B = Bonde;
    const id = B.params().get('id') || '';
    const m = M.porChave.get(id);
    if (!m) throw new B.NaoEncontrado('Partida não encontrada', `Não existe partida com o código "${id}". Confira o endereço ou volte para a lista.`, ['Ver todos os resultados', 'resultados']);
    const [t1, t2] = m.times;
    B.titulo(`Partida ${m.rotulo}: ${t1.nome} x ${t2.nome}`);
    B.migalhas([['Início', './'], ['Resultados', 'resultados'], ['Partida ' + m.rotulo]]);

    // ---- Placar de transmissão
    const tx = B.el('section', 'transmissao'); tx.setAttribute('aria-label', 'Placar da partida');
    const pl = B.el('div', 'placar');
    const lado = (t, n, cls) => {
      const d = B.el('div', 'lado ' + cls);
      const txt = B.el('div');
      const res = m.vence === 0 ? ['Empate', ''] : m.vence === n ? ['Vitória', 'v'] : ['Derrota', ''];
      txt.append(B.el('span', 't', t.nome), B.el('span', 'res ' + res[1], res[0]));
      d.append(B.avatarTime(t, 'lg'), txt);
      return d;
    };
    const centro = B.el('div');
    const nm = B.el('div', 'num');
    nm.append(B.el('span', 'a' + (m.vence === 2 ? ' perde' : ''), String(m.placar[0])), B.el('span', 'x', ':'), B.el('span', 'b' + (m.vence === 1 ? ' perde' : ''), String(m.placar[1])));
    nm.setAttribute('aria-label', `${m.placar[0]} a ${m.placar[1]}${m.temPlacar ? '' : ' em kills'}`);
    centro.append(nm, B.el('div', 'unid', m.temPlacar ? 'rounds' : 'soma das kills (placar não registrado)'));
    pl.append(lado(t1, 1, 'a'), centro, lado(t2, 2, 'b'));
    tx.append(pl);
    const pp = B.pips(m, true); if (pp) tx.append(pp);

    const meta = B.el('div', 'meta-partida');
    const item = (rot, val) => { const s = B.el('span', null, rot); const b = B.el('b'); if (val instanceof Node) b.append(val); else b.textContent = val; s.prepend(b); meta.append(s); };
    item('Mapa', m.mapa ? B.link(B.urlMapa(m.mapa), null, B.nomeMapa(m.mapa)) : 'Não registrado');
    item('Data', m.t != null ? B.fmtDataHora(m.t) : 'Sem data');
    if (m.duracao) item('Duração', `${m.duracao} min`);
    item('Vencedor', m.vence ? B.ladosPorResultado(m).v.nome : 'Ninguém');
    item('Semana', m.semana !== B.PRE ? B.intervaloSemana(m.semana) : 'Pré-temporada');
    tx.append(meta);
    const h = B.manchetePartida(m);
    if (h) { const p = B.el('p', 'manchete'); p.append(B.el('b', null, h[0]), h[1]); tx.append(p); }

    // ---- Destaques do jogo (figurinhas pequenas)
    const dest = B.caixa('Destaques do jogo');
    const g = B.el('div', 'destaques');
    const todos = m.js;
    const cartao = (lbl, j, val, cls) => {
      if (!j) return;
      const f = B.figurinha('div', cls || '', m.chave + lbl);
      f.append(B.el('span', 'lbl', lbl), B.linkJogador(M.jogadores.get(j.id) || j), B.el('span', 'val', val));
      g.append(f);
    };
    const pato = B.topo(todos, 'rating');
    cartao('Pateta da partida', pato, 'Rating ' + B.fDec(pato.rating, 2));
    const k = B.topo(todos, 'kills'); cartao('Mais kills', k, `${k.kills} kills`);
    const dn = B.topo(todos, 'damage'); cartao(m.rounds ? 'Maior ADR' : 'Mais dano', dn, m.rounds ? `${B.fDec(dn.adr, 1)} ADR` : `${B.fInt(dn.damage)} de dano`);
    const hsL = todos.filter((j) => j.kills >= 5); if (hsL.length) { const x = B.topo(hsL, 'hs_pct'); cartao('Mira na testa', x, `${B.fPct(x.hs_pct)} de HS`); }
    const en = B.topo(todos, 'entry_wins'); if (en.entry_wins) cartao('Abre-lata', en, `${en.entry_wins} entries`);
    const cl = B.topo(todos, 'v1_wins'); if (cl.v1_wins) cartao('Sangue frio', cl, `${cl.v1_wins} clutch 1v1`);
    const c2 = B.topo(todos, 'v2_wins'); if (c2.v2_wins) cartao('Dois é pouco', c2, B.plural(c2.v2_wins, 'clutch 1v2', 'clutches 1v2'));
    if (m.comArmas) {
      const fa = B.topo(todos, 'facadas'); if (fa.facadas) cartao('Açougueiro', fa, B.plural(fa.facadas, 'kill na faca', 'kills na faca'));
      const ze = B.topo(todos, 'zeus'); if (ze.zeus) cartao('Eletricista', ze, B.plural(ze.zeus, 'kill de Zeus', 'kills de Zeus'));
      const pc = B.topo(todos, 'morreu_faca'); if (pc.morreu_faca) cartao('Picadinho da partida', pc, B.plural(pc.morreu_faca, 'morte na faca', 'mortes na faca'), 'ruim');
    }
    const sc = B.topo(todos, 'deaths'); cartao('Saco de pancada', sc, `${sc.deaths} mortes`, 'ruim');
    dest.append(g);

    // ---- Placar completo de cada time (cabeçalho na cor do lado)
    const colunas = [
      { k: 'nome', rotulo: 'Jogador', cls: 'l stk', valor: (j) => j.nome, render: (j) => B.linkJogador(M.jogadores.get(j.id) || j, { apelido: true }) },
      { k: 'kills', rotulo: 'K-D', titulo: 'Kills e mortes', render: (j) => `${j.kills}-${j.deaths}` },
      { k: 'saldo', rotulo: '+/-', valor: (j) => j.kills - j.deaths, render: (j) => B.fSaldo(j.kills - j.deaths), classe: (j) => (j.kills >= j.deaths ? 'good' : 'bad') },
      { k: 'assists', rotulo: 'A', titulo: 'Assistências' },
    ];
    if (m.rounds) colunas.push({ k: 'adr', rotulo: 'ADR', titulo: `Dano dividido por ${m.rounds} rounds`, render: (j) => B.fDec(j.adr, 1) });
    colunas.push(
      { k: 'damage', rotulo: 'Dano', render: (j) => B.fInt(j.damage) },
      { k: 'hs_pct', rotulo: 'HS %', render: (j) => B.fDec(j.hs_pct, 1) },
      { k: 'entry_wins', rotulo: 'Entry', titulo: 'Entries vencidos de tentados', render: (j) => `${j.entry_wins}/${j.entry_count}` },
      { k: 'entry_pct', rotulo: 'Entry %', titulo: 'Aproveitamento nos duelos de abertura', valor: (j) => (j.entry_count ? j.entry_wins / j.entry_count : -1), render: (j) => (j.entry_count ? B.fDec(100 * j.entry_wins / j.entry_count, 0) : '—') },
      { k: 'v1_wins', rotulo: '1v1', titulo: 'Clutches 1v1 vencidos de disputados', render: (j) => `${j.v1_wins}/${j.v1_count}` },
      { k: 'v2_wins', rotulo: '1v2', titulo: 'Clutches 1v2 vencidos de disputados', render: (j) => `${j.v2_wins}/${j.v2_count}` },
      { k: 'multikills', rotulo: '3k+', titulo: 'Rounds com 3 ou mais kills' },
      { k: 'enemies_flashed', rotulo: 'Flash', titulo: 'Inimigos cegados' },
      { k: 'rating', rotulo: 'Rating', render: (j) => B.chip(j.rating) },
    );
    const placares = [];
    for (const t of m.times) {
      if (!t.js.length) continue;
      const res = m.vence === 0 || !t.lado ? '' : m.vence === t.lado ? ', vitória' : ', derrota';
      const cor = t.lado === 1 ? 'ct' : t.lado === 2 ? 'tr' : '';
      const box = B.caixa(t.nome, `${t.kills} kills${res}`, { hcls: cor });
      box.append(B.tabela(colunas, { linhas: t.js, ordem: { k: 'rating', dir: -1 }, tabCls: cor ? 'tab-' + cor : '' }));
      placares.push(box);
    }
    if (!m.rounds) placares[placares.length - 1].append(B.el('p', 'note', 'Sem placar de rounds registrado, o ADR fica de fora.'));

    // ---- Navegação entre partidas
    const i = M.partidas.indexOf(m);
    const navp = B.el('nav', 'navpartidas'); navp.setAttribute('aria-label', 'Outras partidas');
    const ant = M.partidas[i + 1], prox = M.partidas[i - 1];
    navp.append(ant ? B.link(B.urlPartida(ant), null, `Partida anterior (${ant.rotulo})`) : B.el('span'));
    navp.append(prox ? B.link(B.urlPartida(prox), null, `Próxima partida (${prox.rotulo})`) : B.el('span'));

    // ---- Quem esfaqueou quem
    const extras = [];
    if (m.facadas.length) {
      const fc = B.caixa('Facadas', `${B.plural(m.facadas.length, 'humilhação', 'humilhações')} registradas`, { cls: 'vergonha' });
      const ul = B.el('ul', 'facadas');
      for (const f of m.facadas) {
        const li = B.el('li');
        li.append(B.linkJogador(M.jogadores.get(f.matador.id) || f.matador), B.el('span', 'faca', ' passou a faca em '), B.linkJogador(M.jogadores.get(f.vitima.id) || f.vitima), B.el('span', 'rd', `round ${f.round}`));
        ul.append(li);
      }
      fc.append(ul);
      extras.push(fc);
    }
    main.append(tx, dest, ...extras, ...placares, navp);
  },
});
