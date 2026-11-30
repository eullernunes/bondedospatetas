/* Mapa: capa, Rei, jogo mais apertado, maior atropelo, recorde de kills, ranking no mapa e partidas. */
Bonde.pagina({
  menu: 'mapas',
  render(M, main) {
    const B = Bonde;
    const chave = B.params().get('m') || '';
    const mapas = B.calcularMapas(M);
    const x = mapas.find((y) => y.mapa === chave);
    if (!x) {
      throw new B.NaoEncontrado('Mapa não encontrado', mapas.length
        ? `Ninguém jogou "${chave}" por aqui ainda. Escolha um mapa da lista.`
        : 'Ainda sem mapas registrados: as partidas de agora vieram sem o nome do mapa.', ['Ver todos os mapas', 'mapas.html']);
    }
    B.titulo(x.nome);
    B.migalhas([['Início', 'index.html'], ['Mapas', 'mapas.html'], [x.nome]]);

    const head = B.el('section', 'mapa-head'); head.setAttribute('aria-labelledby', 'mapa-nome');
    const capa = B.el('div', 'capa capa-' + x.mapa); capa.setAttribute('aria-hidden', 'true');
    const h1 = B.el('h1', null, x.nome); h1.id = 'mapa-nome';
    const linha = B.el('div', 'linha');
    const num = (v, l) => { const s = B.el('span'); s.append(B.el('b', null, v), l); linha.append(s); };
    num(B.fInt(x.ps.length), x.ps.length === 1 ? 'partida' : 'partidas');
    if (x.mediaV != null) num(`${B.fDec(x.mediaV, 1)} x ${B.fDec(x.mediaP, 1)}`, 'placar médio');
    if (x.pctApertado != null) num(B.fPct(x.pctApertado, 0), 'de jogos apertados');
    head.append(capa, h1, linha);
    if (x.rei) { const r = B.el('div'); r.append(B.link(B.urlJogador(x.rei.id), 'selo rei', `👑 Rei da ${x.nome}: ${x.rei.nome}`), B.el('span', 'rotulo', `  Rating ${B.fDec(x.rei.rating, 2)} em ${B.plural(x.rei.partidas, 'partida', 'partidas')}`)); head.append(r); }
    else head.append(B.el('p', 'rotulo', `Trono vago: ninguém tem ${B.CONFIG.MIN_PARTIDAS_REI_MAPA} partidas aqui ainda.`));

    // Histórias do mapa
    const dest = B.caixa('Histórias da ' + x.nome);
    const g = B.el('div', 'mp-card');
    const decididas = x.ps.filter((m) => m.vence);
    const cartaoPartida = (lbl, m, ruim, frase) => {
      const a = B.link(B.urlPartida(m), ruim ? 'ruim' : '');
      const { v, p, pv, pp } = B.ladosPorResultado(m);
      a.append(B.el('span', 'lbl', lbl), B.el('span', 'grande', `${v.nome} ${pv} x ${pp} ${p.nome}`),
        B.el('span', 'sub', `Partida ${m.rotulo}${m.t != null ? ', ' + B.fmtData(m.t) : ''}`), B.el('span', 'jk', frase));
      g.append(a);
    };
    if (decididas.length) {
      const ap = decididas.reduce((a, b) => (b.dif < a.dif ? b : a));
      const at = decididas.reduce((a, b) => (b.dif > a.dif ? b : a));
      cartaoPartida('Jogo mais apertado', ap, false, B.escolher(['Roeram as unhas até o cotovelo.', 'Decidido no detalhe, como manda o figurino.', 'Coração de ninguém aguentou.'], x.mapa + ap.chave));
      if (at !== ap) cartaoPartida('Maior atropelo', at, true, B.escolher(['Passou o rodo e nem olhou pra trás.', 'Foi treino com plateia.', 'Um time jogou CS, o outro fez turismo.'], x.mapa + at.chave));
    }
    const linhas = x.ps.flatMap((m) => m.js);
    if (linhas.length) {
      const rec = B.topo(linhas, 'kills');
      const d = B.link(B.urlPartida(rec.m));
      d.append(B.el('span', 'lbl', 'Recorde de kills no mapa'), B.el('span', 'grande', `${rec.nome}, ${rec.kills} kills`),
        B.el('span', 'sub', `Partida ${rec.m.rotulo}${rec.m.t != null ? ', ' + B.fmtData(rec.m.t) : ''}, Rating ${B.fDec(rec.rating, 2)}`));
      g.append(d);
    }
    dest.append(g);

    // Ranking no mapa
    const minP = B.CONFIG.MIN_PARTIDAS_RECORTE;
    const rk = B.caixa('Ranking na ' + x.nome, 'Toque no cabeçalho para ordenar');
    rk.append(B.tabela(B.colunasRanking(x.ranking.some((p) => p.adr != null)), {
      linhas: x.ranking, ordem: { k: 'rating', dir: -1 }, numerar: true, cls: 'alta',
      abaixo: (p) => p.partidas < minP, classeLinha: (p) => (p.partidas < minP ? 'poucas' : ''),
    }));
    rk.append(B.el('p', 'note', `* Menos de ${minP} partidas no mapa: fica abaixo da linha tracejada e não concorre a Rei.`));

    const res = B.caixa('Partidas na ' + x.nome, B.link(B.url('resultados.html', { mapa: x.mapa }), 'sub', 'Ver nos resultados'));
    res.append(B.listaResultados(x.ps));

    main.append(head, dest, rk, res);
  },
});
