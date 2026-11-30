/* Mapas: um cartão por mapa com partidas, placar médio, % de jogos apertados e o Rei do mapa. */
Bonde.pagina({
  menu: 'mapas',
  render(M, main) {
    const B = Bonde;
    B.titulo('Mapas');
    B.migalhas([['Início', 'index.html'], ['Mapas']]);
    const mapas = B.calcularMapas(M);
    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Mapas'), B.el('p', null, `Cada mapa tem um Rei: o melhor Rating com pelo menos ${B.CONFIG.MIN_PARTIDAS_REI_MAPA} partidas nele.`));
    main.append(cab);
    if (!mapas.length) {
      const box = B.caixa('Mapas');
      box.append(B.vazio('Ainda sem mapas registrados', `As ${B.plural(M.partidas.length, 'partida', 'partidas')} de hoje vieram sem o nome do mapa. Quando o servidor começar a registrar, os cartões e os Reis aparecem aqui sozinhos.`, B.link('resultados.html', null, 'Ver os resultados')));
      main.append(box);
      return;
    }
    const grade = B.el('div', 'mgrid');
    for (const x of mapas) {
      const a = B.link(B.urlMapa(x.mapa), 'mcard');
      const capa = B.el('div', 'capa'); capa.style.setProperty('--capa', B.corCapa(x.mapa));
      capa.append(B.el('h2', null, x.nome), B.el('span', 'cnt', B.plural(x.ps.length, 'partida', 'partidas')));
      const dl = B.el('dl');
      for (const [t, v] of [
        ['Partidas', B.fInt(x.ps.length)],
        ['Placar médio', x.mediaV == null ? '—' : `${B.fDec(x.mediaV, 1)} x ${B.fDec(x.mediaP, 1)}`],
        ['Apertados', x.pctApertado == null ? '—' : B.fPct(x.pctApertado, 0)],
      ]) { const d = B.el('div'); d.append(B.el('dt', null, t), B.el('dd', null, v)); dl.append(d); }
      const rei = B.el('div', 'rei');
      if (x.rei) {
        rei.append(B.avatar(x.rei, 'md'));
        const t = B.el('span'); t.style.minWidth = '0';
        t.append('👑 Rei da ' + x.nome + ': ', B.el('b', null, x.rei.nome), B.el('br'), `Rating ${B.fDec(x.rei.rating, 2)} em ${B.plural(x.rei.partidas, 'partida', 'partidas')}`);
        rei.append(t);
      } else rei.append(B.el('span', null, `Trono vago: ninguém tem ${B.CONFIG.MIN_PARTIDAS_REI_MAPA} partidas aqui ainda.`));
      a.append(capa, dl, rei);
      a.setAttribute('aria-label', `${x.nome}: ${B.plural(x.ps.length, 'partida', 'partidas')}${x.rei ? ', Rei: ' + x.rei.nome : ''}`);
      grade.append(a);
    }
    main.append(grade, B.el('p', 'note', `Placar médio: vencedor x perdedor, só partidas com placar de rounds. Apertado: diferença de até ${B.CONFIG.APERTADO_ROUNDS} rounds.`));
  },
});
