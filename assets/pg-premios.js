/* Prêmios: troféus da semana (com fallback), pódio de quem mais levou troféu,
   Hall da Fama como álbum por semana, Reis dos mapas e regulamento. */
Bonde.pagina({
  menu: 'premios',
  render(M, main) {
    const B = Bonde;
    B.titulo('Prêmios');
    B.migalhas([['Início', './'], ['Prêmios']]);
    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Prêmios do Bonde'), B.el('p', null, 'Troféus de papelão, entregues toda semana só com base nos números. Ninguém está a salvo.'));
    main.append(cab, B.blocoPremiosSemana(M, { id: 'semana', regra: false }).box, B.blocoRaioX(M, { id: 'raio-x' }));

    const hall = B.calcularHall(M);
    const cols = B.el('div', 'cols');

    // Hall da Fama: álbum por semana
    const hf = B.caixa('Hall da Fama', 'da semana mais recente para a mais antiga', { id: 'hall' });
    for (const s of hall.semanas) {
      const bloco = B.el('div', 'semana-album');
      const h3 = B.el('h3', null, B.rotuloSemana(s.chave, true)); h3.append(B.el('small', null, B.plural(s.ps.length, 'partida', 'partidas')));
      bloco.append(h3);
      if (!s.premios) bloco.append(B.el('p', 'mini-vazio', `Só ${B.plural(s.ps.length, 'partida', 'partidas')}, pouco para dar troféu. Fica o registro.`));
      else {
        const album = B.el('div', 'album-trof');
        for (const a of s.premios) {
          const f = B.figurinha('div', 'mini' + (a.ruim ? ' ruim' : '') + (a.chave === 'cegos' ? ' flash' : ''), s.chave + a.chave);
          f.title = a.piada;
          const quem = B.el('span', 'quem'); quem.append(B.link(B.urlJogador(a.p.id), null, a.p.nome));
          f.append(B.medalha(a), B.el('span', 'titulo', a.titulo), quem, B.el('span', 'val', a.valor));
          if (a.ruim) f.append(B.el('span', 'carimbo', 'zoeira'));
          album.append(f);
        }
        bloco.append(album);
      }
      hf.append(bloco);
    }
    if (!hall.semanas.length) hf.append(B.vazio('O Hall ainda está vazio', 'Quando a primeira semana fechar com troféus, ela aparece aqui.'));
    hf.append(B.el('p', 'note', 'Partidas sem data ficam na Pré-temporada, que conta como uma semana à parte. Passe o mouse num troféu para ler a piada.'));

    // Pódio de quem mais levou troféu
    const side = B.el('div', 'col');
    const tq = B.caixa('Quem mais levou troféu');
    if (!hall.placar.length) tq.append(B.el('p', 'mini-vazio', 'Ninguém levantou troféu ainda.'));
    else {
      const top3 = hall.placar.slice(0, 3);
      const deg = B.el('div', 'degraus');
      for (const pos of [1, 0, 2]) {   // 2º, 1º, 3º, como num pódio
        const r = top3[pos]; if (!r) { deg.append(B.el('div')); continue; }
        const d = B.el('div', 'degrau p' + (pos + 1));
        const jog = M.jogadores.get(r.id) || r;
        const a = B.link(B.urlJogador(r.id), 'pl'); a.append(B.avatar(jog, 'md'), B.el('span', 'nm', jog.nome));
        d.append(a, B.el('span', 'tot', `${B.plural(r.total, 'troféu', 'troféus')}${r.patos ? `, ${r.patos}× Pateta da Semana` : ''}`), B.el('div', 'bloco', String(pos + 1)));
        deg.append(d);
      }
      tq.append(deg);
      const ol = B.el('ol', 'trof'); ol.start = 1;
      hall.placar.forEach((r, i) => {
        const li = B.el('li');
        const det = B.el('div', 'det');
        for (const t of [...r.por.values()].sort((a, b) => a.ruim - b.ruim || b.n - a.n)) det.append(B.el('span', 'selo' + (t.ruim ? ' ruim' : ''), `${t.n}× ${t.titulo}`));
        li.append(B.el('span', 'ps', String(i + 1)), B.linkJogador(M.jogadores.get(r.id) || r), B.el('span', 'tot', String(r.total)), det);
        ol.append(li);
      });
      tq.append(ol, B.el('p', 'note', 'Ordem: mais vezes Pateta da Semana, depois troféus bons, depois o total. Vermelho é troféu de zoeira.'));
    }
    side.append(tq);

    // Reis dos mapas
    const rm = B.caixa('Reis dos mapas', B.link('mapas', 'sub', 'Ver mapas'));
    const reis = B.calcularMapas(M).filter((x) => x.rei);
    if (!reis.length) rm.append(B.el('p', 'mini-vazio', 'Sem mapas registrados, sem coroas por enquanto.'));
    else {
      const ul = B.el('ul', 'top5');
      for (const x of reis) {
        const li = B.el('li'); li.style.gridTemplateColumns = 'minmax(0,1fr) auto';
        li.append(B.link(B.urlMapa(x.mapa), 'selo rei', '👑 ' + x.nome), B.linkJogador(x.rei));
        ul.append(li);
      }
      rm.append(ul);
    }
    side.append(rm);
    cols.append(hf, side);

    // Regulamento
    const reg = B.caixa('Regulamento', 'como cada troféu é decidido');
    const dl = B.el('dl', 'regulamento');
    for (const d of B.PREMIOS) {
      const div = B.el('div');
      const ic = B.el('dt'); ic.append(B.medalha(d)); ic.style.gridRow = '1 / 3';
      const nome = B.el('dt', null, d.titulo); if (d.ruim) nome.style.color = 'var(--bad-ink)';
      div.append(ic, nome, B.el('dd', null, d.regra));
      dl.append(div);
    }
    reg.append(dl, B.el('p', 'regra', `Uma semana só entrega troféus com ${B.CONFIG.MIN_PARTIDAS_PARA_PREMIAR} ou mais partidas. Os prêmios de média (Pateta da Semana, Lanterna, Mão de Alface e Cabeça de Ímã) exigem ${B.CONFIG.MIN_PARTIDAS_RECORTE} partidas na semana. As piadas mudam de uma semana para outra. É tudo brincadeira: o alvo é o desempenho no jogo, nunca a pessoa.`));

    main.append(cols, reg);
  },
});
