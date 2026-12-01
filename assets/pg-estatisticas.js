/* Estatísticas: ranking completo (cabeçalho grudado, jogador fixo), filtros em pílulas,
   pódios de Top 5, recordes numa partida e glossário. */
Bonde.pagina({
  menu: 'estatisticas',
  render(M, main) {
    const B = Bonde;
    B.titulo('Estatísticas');
    B.migalhas([['Início', './'], ['Estatísticas']]);
    const q = B.params();
    const mapas = B.calcularMapas(M);
    const estado = {
      periodo: B.PERIODOS.some(([k]) => k === q.get('periodo')) ? q.get('periodo') : 'todos',
      mapa: mapas.some((x) => x.mapa === q.get('mapa')) ? q.get('mapa') : '',
    };

    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Estatísticas'), B.el('p', null, 'Ranking, pódios e recordes, recalculados para o período e o mapa escolhidos.'));

    const filtros = B.el('div', 'filtros');
    filtros.append(B.pilulas('Período', B.PERIODOS, estado.periodo, (v) => { estado.periodo = v; desenhar(); }).el);
    if (mapas.length) filtros.append(B.pilulas('Mapa', [['', 'Todos'], ...mapas.map((x) => [x.mapa, x.nome])], estado.mapa, (v) => { estado.mapa = v; desenhar(); }).el);
    const desc = B.el('p', 'desc'); desc.setAttribute('aria-live', 'polite'); desc.style.margin = '0';
    filtros.append(desc);

    const area = B.el('div'); area.style.cssText = 'display:grid;gap:52px;min-width:0';
    main.append(cab, filtros, area, glossario());
    desenhar();

    function desenhar() {
      let ps = B.filtrarPeriodo(M, M.partidas, estado.periodo);
      if (estado.mapa) ps = ps.filter((m) => m.mapa === estado.mapa);
      const minP = estado.periodo === 'todos' && !estado.mapa ? B.CONFIG.MIN_PARTIDAS_GERAL : B.CONFIG.MIN_PARTIDAS_RECORTE;
      const ranking = B.agregar(ps, M.apelidos);
      const comAdr = ranking.some((p) => p.adr != null);
      desc.textContent = `${B.plural(ps.length, 'partida', 'partidas')}, ${B.descricaoPeriodo(M, estado.periodo)}${estado.mapa ? ', na ' + B.nomeMapa(estado.mapa) : ''}.`;
      history.replaceState(null, '', B.url('estatisticas', { periodo: estado.periodo === 'todos' ? '' : estado.periodo, mapa: estado.mapa }));

      const rk = B.caixa('Ranking', 'Toque no cabeçalho para ordenar');
      rk.append(B.tabela(B.colunasRanking(comAdr), {
        linhas: ranking, ordem: { k: 'rating', dir: -1 }, numerar: true, cls: 'alta',
        abaixo: (p) => p.partidas < minP, classeLinha: (p) => (p.partidas < minP ? 'poucas' : ''),
        vazio: 'Nenhuma partida com esses filtros. Tente outro período.',
      }));
      rk.append(B.el('p', 'note', `* Menos de ${minP} partidas no recorte: fica abaixo da linha tracejada e fora dos pódios de média.${comAdr ? ' O ADR só conta partidas com placar de rounds.' : ' O ADR aparece quando houver placar de rounds registrado.'}`));

      // Pódios
      const fixos = ranking.filter((p) => p.partidas >= minP);
      const tops = B.el('div', 'tops');
      const podio = (titulo, lista, k, fmt, nota, cls) => {
        const box = B.caixa(titulo, nota || null, cls ? { cls } : {});
        const l = lista.filter((p) => p[k] != null && p[k] > 0).sort((a, b) => b[k] - a[k] || b.rating - a.rating).slice(0, 5);
        if (!l.length) { box.append(B.el('p', 'mini-vazio', 'Ninguém pontuou aqui ainda.')); tops.append(box); return; }
        const ol = B.el('ol', 'podio');
        l.forEach((p, i) => { const li = B.el('li'); li.append(B.el('span', 'ps', String(i + 1)), B.linkJogador(p), B.el('span', 'v', fmt(p[k]))); ol.append(li); });
        box.append(ol); tops.append(box);
      };
      podio('Kills', ranking, 'kills', B.fInt);
      podio('Headshot', fixos, 'hs_pct', (v) => B.fPct(v), `mín. ${minP} partidas`);
      if (comAdr) podio('ADR', fixos, 'adr', (v) => B.fDec(v, 1), `mín. ${minP} partidas`);
      else podio('Dano por partida', fixos, 'dano_partida', B.fInt, `mín. ${minP} partidas`);
      podio('Clutch 1v1', ranking, 'v1_wins', B.fInt, 'vencidos');
      podio('Clutch 1v2', ranking, 'v2_wins', B.fInt, 'vencidos');
      podio('Entry', ranking, 'entry_wins', B.fInt, 'aberturas vencidas');
      const minEntry = estado.periodo === 'todos' && !estado.mapa ? 15 : 5;
      podio('Entry %', ranking.filter((p) => p.entry_count >= minEntry), 'entry_pct', (v) => B.fPct(v, 0), `aproveitamento, mín. ${minEntry} tentativas`);
      podio('Flash', ranking, 'flash', B.fInt, 'inimigos cegados');
      podio('Multikills', ranking, 'multikills', B.fInt, 'rounds com 3+ kills');
      if (ps.some((m) => m.comArmas)) {
        podio('Faca', ranking, 'facadas', B.fInt, 'kills na faca');
        podio('Zeus', ranking, 'zeus', B.fInt, 'kills de Zeus');
        podio('Wallbang', ranking, 'wallbangs', B.fInt, 'kills atravessando parede');
        // Mural da vergonha: morrer na faca é o que há de mais humilhante no mix
        podio('Virou picadinho', ranking, 'morreu_faca', B.fInt, 'mural da vergonha: mortes na faca', 'vergonha');
        podio('Tomou choque', ranking, 'morreu_zeus', B.fInt, 'mural da vergonha: mortes de Zeus', 'vergonha');
      }
      podio('Rating Pateta', fixos, 'rating', (v) => B.fDec(v, 2), `mín. ${minP} partidas`);

      // Recordes numa partida
      const rec = B.caixa('Recordes numa partida');
      const linhas = ps.flatMap((m) => m.js);
      if (!linhas.length) rec.append(B.el('p', 'mini-vazio', 'Sem partidas nesse filtro, sem recordes.'));
      else {
        const ul = B.el('ul', 'recs');
        const item = (lbl, k, fmt) => {
          const l = linhas.filter((j) => j[k] != null); if (!l.length) return;
          const j = B.topo(l, k); if (!j[k]) return;
          const li = B.el('li'); const qd = B.el('span', 'q', 'Partida ');
          qd.append(B.link(B.urlPartida(j.m), null, j.m.rotulo), j.m.mapa ? ` na ${B.nomeMapa(j.m.mapa)}` : '', j.m.t != null ? `, ${B.fmtData(j.m.t)}` : '');
          li.append(B.el('span', 'lbl', lbl), B.el('span', 'v', fmt(j[k])), B.linkJogador(M.jogadores.get(j.id) || j), qd);
          ul.append(li);
        };
        item('Mais kills', 'kills', B.fInt);
        item('Mais dano', 'damage', B.fInt);
        item('Mais headshots', 'head_shot_kills', B.fInt);
        item('Maior ADR', 'adr', (v) => B.fDec(v, 1));
        item('Mais entries', 'entry_wins', B.fInt);
        item('Mais cegados', 'enemies_flashed', B.fInt);
        item('Melhor Rating', 'rating', (v) => B.fDec(v, 2));
        rec.append(ul);
      }
      area.replaceChildren(rk, tops, rec);
    }

    function glossario() {
      const box = B.caixa('Glossário', 'para ninguém dizer que a conta foi roubada', { id: 'glossario' });
      const duas = B.el('div', 'duas');
      const f = B.el('div', 'formula');
      const conta = B.el('div', 'conta');
      for (const [i, l] of ['Rating = 0,40 × K/D', '+ 0,30 × (dano por partida ÷ 1700)', '+ 0,15 × (HS % ÷ 45)', '+ 0,15 × (entries por partida ÷ 2,5)'].entries()) { if (i) conta.append(B.el('br')); conta.append(l); }
      f.append(B.el('h3', null, 'Rating Pateta'), conta,
        B.el('p', null, 'Cada pedaço vale cerca de 1 para um jogador mediano do servidor, então perto de 1,00 é a média. Acima de 1,10 fica verde; abaixo de 0,90, vermelho.'),
        B.el('p', 'aviso', 'Fórmula inventada pelo Bonde numa noite de pouca inspiração. Não é um rating oficial e não vale nada fora deste site.'));
      const dl = B.el('dl', 'gls');
      for (const [t, d] of [
        ['Partida', 'Cada mapa jogado conta como uma partida.'], ['Semana', 'De segunda 00:00 a domingo 23:59, horário de Brasília, pela hora de início.'],
        ['K, M, A', 'Kills, mortes e assistências.'], ['+/-', 'Kills menos mortes.'], ['K/D', 'Kills divididas por mortes.'],
        ['ADR', 'Dano médio por round. Só existe quando o placar de rounds foi registrado.'], ['Dano/P', 'Dano total dividido pelo número de partidas.'],
        ['HS %', 'Parte das kills que foram de headshot.'], ['Entry', 'Duelos de abertura de round (a primeira kill) vencidos.'],
        ['1v1', 'Clutches 1 contra 1 vencidos.'], ['1v2', 'Clutches 1 contra 2 vencidos.'], ['3k+', 'Rounds com 3, 4 ou 5 kills.'], ['Flash', 'Inimigos cegados com flashbang.'],
        ['Precisão', 'Tiros que acertaram alguém, divididos pelos tiros disparados.'], ['V-D', 'Vitórias e derrotas. Sem placar, vale quem fez mais kills.'],
        ['Azul e dourado', 'Cores do time 1 e do time 2 em cada partida, como os lados do jogo.'],
        ['Apelido', 'Gerado pelo perfil de todos os tempos. Reclamações com o algoritmo.'],
      ]) dl.append(B.el('dt', null, t), B.el('dd', null, d));
      duas.append(f, dl); box.append(duas);
      return box;
    }
  },
});
