/* Prêmios: Prêmios da Semana (com fallback), Quem mais levou troféu, Hall da Fama, Reis dos mapas e regulamento. */
Bonde.pagina({
  menu: 'premios',
  render(M, main) {
    const B = Bonde;
    B.titulo('Prêmios');
    B.migalhas([['Início', 'index.html'], ['Prêmios']]);
    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Prêmios do Bonde'), B.el('p', null, 'Troféus de papelão, distribuídos toda semana com base só nos números. Ninguém está a salvo.'));
    main.append(cab, B.blocoPremiosSemana(M, { id: 'semana', regra: false }).box);

    const hall = B.calcularHall(M);
    const cols = B.el('div', 'cols');

    // Hall da Fama (semanas)
    const hf = B.caixa('Hall da Fama', 'Semanas encerradas, da mais recente para a mais antiga', { id: 'hall' });
    const grade = B.el('div', 'semanas');
    for (const s of hall.semanas) {
      const card = B.el('div', 'semana');
      const h = B.el('div', 'sem-h', B.rotuloSemana(s.chave, true) + ' '); h.append(B.el('small', null, B.plural(s.ps.length, 'partida', 'partidas')));
      card.append(h);
      if (!s.premios) card.append(B.el('p', 'sem-p', `Só ${B.plural(s.ps.length, 'partida', 'partidas')}: pouca coisa para dar troféu. Fica o registro.`));
      else {
        const ul = B.el('ul');
        for (const a of s.premios) {
          const li = B.el('li'); const body = B.el('div'); body.style.minWidth = '0';
          const w = B.el('div', 'w'); w.append(B.link(B.urlJogador(a.p.id), null, a.p.nome), ' ', B.el('small', null, '· ' + a.valor));
          w.title = a.piada;
          body.append(B.el('div', 'pn' + (a.ruim ? ' ruim' : ''), a.titulo), w);
          li.append(B.medalha(a, true), body); ul.append(li);
        }
        card.append(ul);
      }
      grade.append(card);
    }
    if (!hall.semanas.length) hf.append(B.vazio('Hall vazio', 'Nenhuma semana encerrada ainda. A primeira estátua está sendo esculpida.'));
    else hf.append(grade);
    hf.append(B.el('p', 'note', 'Partidas sem data ficam na Pré-temporada, que conta como uma semana à parte. Passe o mouse num vencedor para ver a piada da semana.'));

    // Quem mais levou troféu
    const side = B.el('div', 'col');
    const tq = B.caixa('Quem mais levou troféu');
    if (!hall.placar.length) tq.append(B.el('p', 'mini-vazio', 'Ninguém levantou troféu ainda.'));
    else {
      const ol = B.el('ol', 'trof');
      hall.placar.forEach((r, i) => {
        const li = B.el('li');
        const tot = B.el('span', 'tot', String(r.total)); tot.append(B.el('small', null, r.total === 1 ? ' troféu' : ' troféus'));
        const det = B.el('div', 'det');
        for (const t of [...r.por.values()].sort((a, b) => a.ruim - b.ruim || b.n - a.n)) det.append(B.el('span', 'tag-p' + (t.ruim ? ' ruim' : ''), `${t.n}× ${t.titulo}`));
        li.append(B.el('span', 'ps', String(i + 1)), B.linkJogador(M.jogadores.get(r.id) || r), tot, det);
        ol.append(li);
      });
      tq.append(ol, B.el('p', 'note', 'Ordem: mais Patos da Semana, depois troféus bons, depois total. Vermelho é troféu de zoeira.'));
    }
    side.append(tq);

    // Reis dos mapas
    const rm = B.caixa('Reis dos mapas', B.link('mapas.html', 'sub', 'Mapas ›'));
    const reis = B.calcularMapas(M).filter((x) => x.rei);
    if (!reis.length) rm.append(B.el('p', 'mini-vazio', 'Sem mapas registrados, sem coroas. Por enquanto.'));
    else {
      const ol = B.el('ol', 'top5');
      for (const x of reis) {
        const li = B.el('li'); li.style.gridTemplateColumns = 'minmax(0,1fr) auto';
        const t = B.el('span'); t.append(B.link(B.urlMapa(x.mapa), null, '👑 ' + x.nome));
        li.append(t, B.linkJogador(x.rei));
        ol.append(li);
      }
      rm.append(ol);
    }
    side.append(rm);

    cols.append(hf, side);

    // Regulamento
    const reg = B.caixa('Regulamento', 'Como cada troféu é decidido');
    const dl = B.el('dl', 'regulamento');
    for (const d of B.PREMIOS) {
      const div = B.el('div');
      const dt = B.el('dt'); dt.append(B.medalha(d, true));
      div.append(dt);
      const nome = B.el('dt', null, d.titulo); nome.style.gridColumn = '2'; nome.style.gridRow = '1'; if (d.ruim) nome.style.color = 'var(--bad)';
      div.append(nome, B.el('dd', null, d.regra));
      dl.append(div);
    }
    reg.append(dl, B.el('p', 'regra', `Uma semana só distribui troféus com ${B.CONFIG.MIN_PARTIDAS_PARA_PREMIAR}+ partidas. Prêmios de média (Pato, Lanterna, Mão de Alface, Cabeça de Ímã) exigem ${B.CONFIG.MIN_PARTIDAS_RECORTE}+ partidas na semana. As piadas mudam de semana para semana, mas são sempre as mesmas para a mesma semana. Tudo na brincadeira: o alvo é o desempenho no jogo, nunca a pessoa.`));

    main.append(cols, reg);
  },
});
