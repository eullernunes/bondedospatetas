/* Resultados: todas as partidas agrupadas por dia, com filtro de mapa e de período (guardados na URL). */
Bonde.pagina({
  menu: 'resultados',
  render(M, main) {
    const B = Bonde;
    B.titulo('Resultados');
    B.migalhas([['Início', 'index.html'], ['Resultados']]);
    const q = B.params();
    const mapas = B.calcularMapas(M);
    const estado = {
      mapa: mapas.some((x) => x.mapa === q.get('mapa')) ? q.get('mapa') : '',
      periodo: B.PERIODOS.some(([k]) => k === q.get('periodo')) ? q.get('periodo') : 'todos',
    };

    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Resultados'), B.el('p', null, 'Time A · placar · Time B · mapa. Clique numa partida para ver o placar completo.'));

    // Filtros
    const filtros = B.el('div', 'filtros');
    const selPer = B.el('select'); selPer.id = 'f-periodo';
    for (const [k, t] of B.PERIODOS) { const o = B.el('option', null, t); o.value = k; selPer.append(o); }
    selPer.value = estado.periodo;
    const lp = B.el('label', null, 'Período'); lp.htmlFor = 'f-periodo';
    const selMapa = B.el('select'); selMapa.id = 'f-mapa';
    const o0 = B.el('option', null, 'Todos os mapas'); o0.value = ''; selMapa.append(o0);
    for (const x of mapas) { const o = B.el('option', null, `${x.nome} (${x.ps.length})`); o.value = x.mapa; selMapa.append(o); }
    selMapa.value = estado.mapa;
    selMapa.disabled = !mapas.length;
    const lm = B.el('label', null, 'Mapa'); lm.htmlFor = 'f-mapa';
    const desc = B.el('span', 'desc'); desc.setAttribute('aria-live', 'polite');
    filtros.append(lp, selPer, lm, selMapa, desc);
    if (!mapas.length) selMapa.title = 'Ainda sem mapas registrados';

    const box = B.caixa('Partidas');
    const corpo = B.el('div');
    box.append(corpo, B.el('p', 'note', 'Placar em rounds quando o servidor registra. Sem isso, o número é a soma das kills de cada time (e aparece "mapa/placar não registrados").'));

    function desenhar() {
      let ps = B.filtrarPeriodo(M, M.partidas, estado.periodo);
      if (estado.mapa) ps = ps.filter((m) => m.mapa === estado.mapa);
      desc.textContent = `${B.plural(ps.length, 'partida', 'partidas')} · ${B.descricaoPeriodo(M, estado.periodo)}`;
      corpo.replaceChildren(ps.length ? B.listaResultados(ps, { porDia: true }) : B.vazio('Nenhuma partida', 'Nada jogado com esses filtros. O servidor agradece o descanso.'));
      history.replaceState(null, '', B.url('resultados.html', { periodo: estado.periodo === 'todos' ? '' : estado.periodo, mapa: estado.mapa }));
    }
    selPer.addEventListener('change', () => { estado.periodo = selPer.value; desenhar(); });
    selMapa.addEventListener('change', () => { estado.mapa = selMapa.value; desenhar(); });

    main.append(cab, filtros, box);
    desenhar();
  },
});
