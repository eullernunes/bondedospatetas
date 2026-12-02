/* Resultados: todas as partidas agrupadas por dia, com filtros em pílulas (período e mapa) e página guardados na URL. */
Bonde.pagina({
  menu: 'resultados',
  render(M, main) {
    const B = Bonde;
    B.titulo('Resultados');
    B.migalhas([['Início', './'], ['Resultados']]);
    const q = B.params();
    const mapas = B.calcularMapas(M);
    const estado = {
      mapa: mapas.some((x) => x.mapa === q.get('mapa')) ? q.get('mapa') : '',
      periodo: B.PERIODOS.some(([k]) => k === q.get('periodo')) ? q.get('periodo') : 'todos',
      pagina: q.get('pagina') || 1,
    };
    const POR_PAGINA = 15;

    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Resultados'), B.el('p', null, 'Todas as partidas do servidor. Abra uma para ver o placar completo de cada jogador.'));

    const filtros = B.el('div', 'filtros');
    filtros.append(B.pilulas('Período', B.PERIODOS, estado.periodo, (v) => { estado.periodo = v; estado.pagina = 1; desenhar(); }).el);
    if (mapas.length) filtros.append(B.pilulas('Mapa', [['', 'Todos'], ...mapas.map((x) => [x.mapa, x.nome])], estado.mapa, (v) => { estado.mapa = v; estado.pagina = 1; desenhar(); }).el);
    const desc = B.el('p', 'desc'); desc.setAttribute('aria-live', 'polite'); desc.style.margin = '0';
    filtros.append(desc);

    const box = B.caixa('Partidas');
    const corpo = B.el('div');
    const paginas = B.el('div');
    box.append(corpo, paginas, B.el('p', 'note', 'Placar em rounds quando o servidor registra. Sem isso, o número é a soma das kills de cada time.'));

    function desenhar() {
      let ps = B.filtrarPeriodo(M, M.partidas, estado.periodo);
      if (estado.mapa) ps = ps.filter((m) => m.mapa === estado.mapa);
      desc.textContent = `${B.plural(ps.length, 'partida', 'partidas')}, ${B.descricaoPeriodo(M, estado.periodo)}${estado.mapa ? ', na ' + B.nomeMapa(estado.mapa) : ''}.`;
      const pg = B.paginar(ps, estado.pagina, POR_PAGINA);
      estado.pagina = pg.pagina;
      if (pg.paginas > 1) desc.textContent += ` Página ${pg.pagina} de ${pg.paginas}.`;
      corpo.replaceChildren(ps.length ? B.listaResultados(pg.itens, { porDia: true }) : B.vazio('Nenhuma partida nesse filtro', 'Tente outro período ou outro mapa.'));
      paginas.replaceChildren(B.paginador(pg.pagina, pg.paginas, (n) => { estado.pagina = n; desenhar(); box.scrollIntoView({ block: 'start' }); }));
      history.replaceState(null, '', B.url('resultados', { periodo: estado.periodo === 'todos' ? '' : estado.periodo, mapa: estado.mapa, pagina: pg.pagina > 1 ? pg.pagina : '' }));
    }
    main.append(cab, filtros, box);
    desenhar();
  },
});
