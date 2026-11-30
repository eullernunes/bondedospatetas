/* Jogadores: álbum de figurinhas (foto ou pato, nick, apelido, Rating grande e selos), ordenável. */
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
    cab.append(B.el('h1', null, 'Álbum de jogadores'), B.el('p', null, `${B.plural(M.ranking.length, 'figurinha', 'figurinhas')}. Abra uma para ver o perfil completo.`));

    const ORDENS = [['rating', 'Rating'], ['kills', 'Kills'], ['partidas', 'Partidas'], ['nome', 'Nome']];
    const q = B.params().get('ordem');
    let ordem = ORDENS.some(([k]) => k === q) ? q : 'rating';
    const filtros = B.el('div', 'filtros');
    filtros.append(B.pilulas('Ordenar por', ORDENS, ordem, (v) => { ordem = v; desenhar(); }).el);

    const album = B.el('div', 'album');
    function figurinha(p) {
      const a = B.figurinha('a', 'pcard', p.id);
      a.href = B.urlJogador(p.id);
      a.append(B.avatar(p, 'xl'), B.el('span', 'nm', p.nome), B.el('span', 'ap', p.apelido));
      const linha = B.el('span', 'linha');
      linha.append(B.el('span', 'rating ' + B.classeRating(p.rating), B.fDec(p.rating, 2)),
        B.el('span', 'partidas', p.partidas < minP ? `${B.plural(p.partidas, 'partida', 'partidas')}, poucas ainda` : B.plural(p.partidas, 'partida', 'partidas')));
      a.append(linha);
      const selos = B.el('span', 'selos');
      for (const x of mapas) if (x.rei && x.rei.id === p.id) selos.append(B.el('span', 'selo rei', '👑 ' + x.nome));
      const reg = hall.placar.find((r) => r.id === p.id);
      if (reg && reg.patos) selos.append(B.el('span', 'selo', `${reg.patos}× Pateta da Semana`));
      if (reg && reg.total - reg.patos > 0) selos.append(B.el('span', 'selo', B.plural(reg.total - reg.patos, 'troféu', 'troféus')));
      if (selos.childNodes.length) a.append(selos);
      a.setAttribute('aria-label', `${p.nome}, ${p.apelido}, Rating ${B.fDec(p.rating, 2)}, ${B.plural(p.partidas, 'partida', 'partidas')}`);
      return a;
    }
    function desenhar() {
      const lista = B.ordenarRanking(M.ranking, ordem, ordem === 'nome' ? 1 : -1, minP, ordem === 'rating');
      album.replaceChildren(...lista.map(figurinha));
      history.replaceState(null, '', B.url('jogadores.html', { ordem: ordem === 'rating' ? '' : ordem }));
    }
    main.append(cab, filtros, album, B.el('p', 'note', `Por Rating, quem jogou menos de ${minP} partidas fica no fim do álbum.`));
    desenhar();
  },
});
