/* Início: hero com a figurinha holográfica do Pato da Semana, troféus da semana,
   últimos resultados e, na lateral, Top 5, números do servidor e atalhos. */
Bonde.pagina({
  menu: 'inicio',
  render(M, main) {
    const B = Bonde;
    B.titulo('');
    B.migalhas(null);

    const { box: trofeus, destaque } = B.blocoPremiosSemana(M, { id: 'semana' });
    main.append(hero(M, destaque), trofeus, B.blocoRaioX(M, { id: 'raio-x' }));

    const cols = B.el('div', 'cols');
    const esq = B.el('div', 'col');
    const dir = B.el('div', 'col');

    // Últimos resultados
    const res = B.caixa('Últimos resultados', B.link('resultados', 'sub', 'Ver todos'));
    if (M.partidas.length) res.append(B.listaResultados(M.partidas.slice(0, B.CONFIG.ULTIMOS_RESULTADOS)));
    else res.append(B.vazio('Nenhuma partida ainda', 'Assim que o servidor registrar a primeira, ela aparece aqui.'));
    esq.append(res);

    // Top 5 de todos os tempos
    const top = B.caixa('Top 5', B.link('estatisticas', 'sub', 'Ranking completo'));
    const fixos = M.ranking.filter((p) => p.partidas >= B.CONFIG.MIN_PARTIDAS_GERAL).sort((a, b) => b.rating - a.rating);
    if (fixos.length) {
      const ol = B.el('ol', 'top5');
      fixos.slice(0, 5).forEach((p, i) => {
        const li = B.el('li');
        li.append(B.el('span', 'ps', String(i + 1)), B.linkJogador(p, { apelido: true }), B.el('span', 'rv', B.fDec(p.rating, 2)));
        ol.append(li);
      });
      top.append(ol, B.el('p', 'note', `Rating Pateta de todos os tempos, para quem jogou ${B.CONFIG.MIN_PARTIDAS_GERAL} partidas ou mais.`));
    } else top.append(B.el('p', 'mini-vazio', `O Top 5 aparece quando alguém completar ${B.CONFIG.MIN_PARTIDAS_GERAL} partidas.`));
    dir.append(top);

    // Números do servidor
    const nums = B.caixa('O servidor em números');
    const g = B.el('div', 'nums');
    const soma = (k) => M.ranking.reduce((s, p) => s + p[k], 0);
    const kills = soma('kills');
    const mapas = B.calcularMapas(M).length;
    const rounds = M.partidas.reduce((s, m) => s + (m.rounds || 0), 0);
    for (const [l, v] of [['Partidas', B.fInt(M.partidas.length)], ['Jogadores', B.fInt(M.ranking.length)], ['Kills', B.fInt(kills)],
      ['Kills de headshot', kills ? B.fPct(100 * soma('hs') / kills) : '–'], [rounds ? 'Rounds' : 'Tiros', B.fInt(rounds || soma('tiros'))], ['Mapas', mapas ? B.fInt(mapas) : '–']]) {
      const d = B.el('div'); d.append(B.el('span', null, l), B.el('b', null, v)); g.append(d);
    }
    nums.append(g);
    dir.append(nums);

    // Atalhos
    const nav = B.caixa('Explore');
    const ul = B.el('ul', 'atalhos');
    const hall = B.calcularHall(M);
    for (const [href, t, s] of [
      ['mapas', 'Mapas', mapas ? `${B.plural(mapas, 'mapa', 'mapas')} e seus reis` : 'Ainda sem mapas registrados'],
      ['jogadores', 'Álbum de jogadores', `${B.plural(M.ranking.length, 'figurinha', 'figurinhas')} para colecionar`],
      ['premios', 'Hall da Fama', B.plural(hall.semanas.length, 'semana premiada', 'semanas premiadas')],
      ['estatisticas#glossario', 'Como o Rating é calculado', 'A fórmula inventada pelo Bonde'],
    ]) { const li = B.el('li'); const a = B.link(href); a.append(B.el('b', null, t), B.el('span', null, s)); li.append(a); ul.append(li); }
    nav.append(ul);
    dir.append(nav);

    cols.append(esq, dir);
    main.append(cols);
  },
});

/** Hero: figurinha holográfica grande à esquerda, frase e números à direita. */
function hero(M, destaque) {
  const B = Bonde;
  const premio = destaque.premios && destaque.premios.find((a) => a.chave === 'pato');
  let p, titulo, frase, ref;
  if (premio) {
    p = premio.p;
    titulo = `${p.nome} foi o Pateta da Semana`;
    frase = premio.piada;
    ref = destaque.final ? `Resultado final da semana de ${B.intervaloSemana(destaque.chave)}` : `Semana de ${B.intervaloSemana(destaque.chave)}, ainda em andamento`;
  } else {
    const fixos = M.ranking.filter((x) => x.partidas >= B.CONFIG.MIN_PARTIDAS_GERAL);
    if (!fixos.length) {
      const s = B.el('section', 'hero');
      s.append(B.vazio('Ainda não tem Pateta da Semana', 'Assim que alguém completar algumas partidas, a figurinha dourada aparece aqui.'));
      return s;
    }
    p = B.melhor(fixos, 'rating');
    titulo = `${p.nome} é o Pateta supremo`;
    frase = 'A semana ainda não tem troféus, então o trono fica com o melhor Rating de todos os tempos.';
    ref = `Todos os tempos, entre quem jogou ${B.CONFIG.MIN_PARTIDAS_GERAL} partidas ou mais`;
  }
  const geral = M.jogadores.get(p.id) || p;
  const s = B.el('section', 'hero'); s.setAttribute('aria-labelledby', 'hero-titulo');

  // A figurinha holográfica: o único elemento ousado do site.
  const fig = B.figurinha('a', '', p.id);
  fig.href = B.urlJogador(p.id);
  fig.setAttribute('aria-label', `Perfil de ${p.nome}`);
  const tit = B.el('span', 'fig-tit'); tit.append(B.el('b', null, premio ? 'Pateta da Semana' : 'Pateta supremo'), B.el('span', null, geral.apelido || ''));
  fig.append(B.avatar(p, 'xl'), B.el('span', 'fig-nome', p.nome), tit);
  B.ativarHolo(fig);

  const txt = B.el('div');
  const h1 = B.el('h1', null, titulo); h1.id = 'hero-titulo';
  txt.append(h1, B.el('p', 'frase', frase));
  const nums = B.el('div', 'nums-linha');
  for (const [l, v] of [['Rating', B.fDec(p.rating, 2)], ['K/D', B.fDec(p.kd, 2)], ['Kills', B.fInt(p.kills)], ['Partidas', B.fInt(p.partidas)]]) {
    const d = B.el('div'); d.append(B.el('b', null, v), B.el('span', null, l)); nums.append(d);
  }
  const acoes = B.el('div', 'acoes');
  acoes.append(B.link(B.urlJogador(p.id), 'btn', 'Ver perfil'), B.el('span', 'ref', ref));
  txt.append(nums, acoes);
  s.append(fig, txt);
  return s;
}
