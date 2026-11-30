/* Jogadores: grade de cartões (foto, nick, apelido, rating, partidas), ordenável. */
Bonde.pagina({
  menu: 'jogadores',
  render(M, main) {
    const B = Bonde;
    B.titulo('Jogadores');
    B.migalhas([['Início', 'index.html'], ['Jogadores']]);
    const minP = B.CONFIG.MIN_PARTIDAS_GERAL;
    const hall = B.calcularHall(M);
    const mapas = B.calcularMapas(M);

    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Jogadores'), B.el('p', null, `${B.plural(M.ranking.length, 'pato', 'patos')} no lago. Clique num cartão para ver o perfil completo.`));

    const ORDENS = [['rating', 'Rating'], ['kills', 'Kills'], ['partidas', 'Partidas'], ['nome', 'Nome']];
    const q = B.params().get('ordem');
    let ordem = ORDENS.some(([k]) => k === q) ? q : 'rating';
    const filtros = B.el('div', 'filtros');
    const rot = B.el('span', null, 'Ordenar por'); rot.id = 'rot-ordem';
    rot.style.cssText = 'color:var(--muted);font-family:var(--display);font-weight:700;text-transform:uppercase;letter-spacing:.05em;font-size:14px';
    const seg = B.el('div', 'seg'); seg.setAttribute('role', 'group'); seg.setAttribute('aria-labelledby', 'rot-ordem');
    for (const [k, t] of ORDENS) {
      const b = B.el('button', null, t); b.type = 'button'; b.dataset.k = k;
      b.addEventListener('click', () => { ordem = k; desenhar(); });
      seg.append(b);
    }
    filtros.append(rot, seg);

    const grade = B.el('div', 'pgrid');
    function cartao(p) {
      const a = B.link(B.urlJogador(p.id), 'pcard');
      a.append(B.avatar(p, 'lg'), B.el('span', 'nm', p.nome), B.el('span', 'ap', p.apelido));
      const linha = B.el('span', 'linha');
      linha.append(B.chip(p.rating), B.el('span', null, B.plural(p.partidas, 'partida', 'partidas')), B.el('span', null, 'K/D ' + B.fDec(p.kd, 2)));
      a.append(linha);
      const coroas = B.el('span', 'coroas');
      for (const x of mapas) if (x.rei && x.rei.id === p.id) coroas.append(B.el('span', 'tag-p rei', '👑 Rei da ' + x.nome));
      const reg = hall.placar.find((r) => r.id === p.id);
      if (reg && reg.patos) coroas.append(B.el('span', 'tag-p', `${reg.patos}× Pato da Semana`));
      if (reg && reg.total - reg.patos > 0) coroas.append(B.el('span', 'tag-p' + (reg.bons - reg.patos > 0 ? '' : ' ruim'), B.plural(reg.total - reg.patos, 'outro troféu', 'outros troféus')));
      if (coroas.childNodes.length) a.append(coroas);
      if (p.partidas < minP) a.append(B.el('span', 'poucas', 'poucas partidas'));
      a.setAttribute('aria-label', `${p.nome}, ${p.apelido}, Rating ${B.fDec(p.rating, 2)}, ${B.plural(p.partidas, 'partida', 'partidas')}`);
      return a;
    }
    function desenhar() {
      for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.k === ordem));
      const lista = B.ordenarRanking(M.ranking, ordem, ordem === 'nome' ? 1 : -1, minP, ordem === 'rating');
      grade.replaceChildren(...lista.map(cartao));
      history.replaceState(null, '', B.url('jogadores.html', { ordem: ordem === 'rating' ? '' : ordem }));
    }
    main.append(cab, filtros, grade, B.el('p', 'note', `Ordenando por Rating, quem jogou menos de ${minP} partidas aparece no fim.`));
    desenhar();
  },
});
