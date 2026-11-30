/* Início: Prêmios da Semana, últimos resultados, Pato da Semana, Top 5, números e atalhos. */
Bonde.pagina({
  menu: 'inicio',
  render(M, main) {
    const B = Bonde;
    B.titulo('');
    B.migalhas(null);
    const cols = B.el('div', 'cols');
    const esq = B.el('div', 'col');
    const dir = B.el('div', 'col');

    // Prêmios da Semana (com o resultado final da semana anterior às segundas)
    const { box, destaque } = B.blocoPremiosSemana(M, { id: 'semana' });
    esq.append(box);

    // Últimos resultados
    const res = B.caixa('Últimos resultados', B.link('resultados.html', 'sub', 'Ver todos ›'));
    if (M.partidas.length) res.append(B.listaResultados(M.partidas.slice(0, B.CONFIG.ULTIMOS_RESULTADOS)));
    else res.append(B.vazio('Nenhuma partida', 'O servidor ainda não registrou nada.'));
    esq.append(res);

    // Pato da Semana (ou Pato Supremo, se a semana ainda não tem prêmios)
    dir.append(cartaoPato(M, destaque));

    // Top 5 de todos os tempos
    const top = B.caixa('Top 5 · Rating Pateta', B.link('estatisticas.html', 'sub', 'Ranking ›'));
    const fixos = M.ranking.filter((p) => p.partidas >= B.CONFIG.MIN_PARTIDAS_GERAL).sort((a, b) => b.rating - a.rating);
    if (fixos.length) {
      const ol = B.el('ol', 'top5');
      fixos.slice(0, 5).forEach((p, i) => {
        const li = B.el('li');
        const mtr = B.el('span', 'mtr'); const fill = B.el('i'); fill.style.width = Math.max(0, 100 * p.rating / fixos[0].rating) + '%'; mtr.append(fill);
        li.append(B.el('span', 'ps', String(i + 1)), B.linkJogador(p, { apelido: true }), mtr, B.el('span', 'rv', B.fDec(p.rating, 2)));
        ol.append(li);
      });
      top.append(ol);
    } else top.append(B.el('p', 'mini-vazio', `Ninguém jogou ${B.CONFIG.MIN_PARTIDAS_GERAL} partidas ainda.`));
    top.append(B.el('p', 'note', `Todos os tempos, só quem jogou ${B.CONFIG.MIN_PARTIDAS_GERAL} partidas ou mais.`));
    dir.append(top);

    // Números do servidor
    const nums = B.caixa('Números do servidor');
    const g = B.el('div', 'nums');
    const soma = (k) => M.ranking.reduce((s, p) => s + p[k], 0);
    const kills = soma('kills');
    const mapas = B.calcularMapas(M).length;
    const rounds = M.partidas.reduce((s, m) => s + (m.rounds || 0), 0);
    for (const [l, v] of [['Partidas', B.fInt(M.partidas.length)], ['Jogadores', B.fInt(M.ranking.length)], ['Kills', B.fInt(kills)],
      ['Kills de HS', kills ? B.fPct(100 * soma('hs') / kills) : '–'], [rounds ? 'Rounds' : 'Tiros', B.fInt(rounds || soma('tiros'))], ['Mapas', mapas ? B.fInt(mapas) : '–']]) {
      const d = B.el('div'); d.append(B.el('span', null, l), B.el('b', null, v)); g.append(d);
    }
    nums.append(g);
    dir.append(nums);

    // Atalhos
    const nav = B.caixa('Explore');
    const ul = B.el('ul', 'atalhos');
    const hall = B.calcularHall(M);
    for (const [href, t, s] of [
      ['resultados.html', 'Resultados', `${B.plural(M.partidas.length, 'partida', 'partidas')}, com filtro por mapa e período`],
      ['jogadores.html', 'Jogadores', `${B.plural(M.ranking.length, 'perfil', 'perfis')} com forma, troféus e mapa maldito`],
      ['estatisticas.html', 'Estatísticas', 'Ranking completo, tops e recordes'],
      ['mapas.html', 'Mapas', mapas ? `${B.plural(mapas, 'mapa', 'mapas')} e seus reis` : 'Ainda sem mapas registrados'],
      ['premios.html', 'Prêmios', `Hall da Fama com ${B.plural(hall.semanas.length, 'semana', 'semanas')}`],
    ]) { const li = B.el('li'); const a = B.link(href); a.append(B.el('b', null, t), B.el('span', null, s)); li.append(a); ul.append(li); }
    nav.append(ul);
    dir.append(nav);

    cols.append(esq, dir);
    main.append(cols);
  },
});

/** Cartão grande do Pato da Semana; sem prêmios na semana, mostra o Pato Supremo de todos os tempos. */
function cartaoPato(M, destaque) {
  const B = Bonde;
  const premio = destaque.premios && destaque.premios.find((a) => a.chave === 'pato');
  let p, kicker, frase;
  if (premio) {
    p = premio.p;
    kicker = `Pato da Semana · ${B.intervaloSemana(destaque.chave)}${destaque.final ? ' (final)' : ''}`;
    frase = premio.piada;
  } else {
    const fixos = M.ranking.filter((x) => x.partidas >= B.CONFIG.MIN_PARTIDAS_GERAL);
    if (!fixos.length) { const c = B.caixa('Pato da Semana'); c.append(B.vazio('Sem pato', 'Ninguém se qualificou ainda.')); return c; }
    p = B.melhor(fixos, 'rating');
    kicker = 'Pato Supremo · todos os tempos';
    frase = 'Enquanto a semana não esquenta, o trono é do melhor Rating de todos os tempos.';
  }
  const geral = M.jogadores.get(p.id) || p;
  const box = B.caixa(premio ? 'Pato da Semana' : 'Pato Supremo');
  const st = B.el('div', 'star');
  const topo = B.el('div', 'topo');
  const info = B.el('div'); info.style.minWidth = '0';
  const h3 = B.el('h3'); h3.append(B.link(B.urlJogador(p.id), null, p.nome));
  info.append(B.el('div', 'kicker', kicker), h3, B.el('div', 'ap', geral.apelido ? `“${geral.apelido}”` : ''));
  topo.append(B.avatar(p, 'lg'), info);
  const stats = B.el('div', 'stats');
  for (const [l, v, c] of [['Rating', B.fDec(p.rating, 2), 'rt'], ['K/D', B.fDec(p.kd, 2)], ['Partidas', B.fInt(p.partidas)], ['Kills', B.fInt(p.kills)]]) {
    const d = B.el('div', c || ''); d.append(B.el('span', null, l), B.el('b', null, v)); stats.append(d);
  }
  st.append(topo, stats, B.el('p', 'quote', frase));
  box.append(st);
  return box;
}
