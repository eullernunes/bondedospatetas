/* Sobre o Bonde: quem somos, o mascote original e a arte da turma (homenagem). */
Bonde.pagina({
  menu: 'sobre',
  render(M, main) {
    const B = Bonde;
    B.titulo('Sobre o Bonde');
    B.migalhas([['Início', 'index.html'], ['Sobre o Bonde']]);
    const cab = B.el('div', 'titulo-pg');
    cab.append(B.el('h1', null, 'Sobre o Bonde'),
      B.el('p', null, 'Uma turma que se junta para jogar mix de CS2 no próprio servidor. Este site conta os números de cada partida e entrega troféus de papelão toda semana.'));
    main.append(cab);

    const sobre = B.el('div', 'sobre');

    const arte = B.el('figure', 'sobre-arte');
    const img = B.el('img'); img.src = 'assets/arte-bonde.jpg'; img.width = 640; img.height = 640; img.loading = 'lazy';
    img.alt = 'Arte da turma: sete Patetas em versão de quebrada sob a faixa "Bonde dos Patetas".';
    arte.append(img, B.el('figcaption', null, 'A arte original da turma. Os Patetas são da Disney; aqui é só homenagem de fã, sem fins comerciais.'));

    const texto = B.el('div', 'sobre-texto');
    const masc = B.el('img', 'sobre-mascote'); masc.src = 'assets/mascote.svg'; masc.width = 120; masc.height = 120;
    masc.alt = 'Caramelo, o mascote do site: vira-lata caramelo de boné virado, dentes de coelho e corrente de ouro.';
    texto.append(
      B.el('h2', null, 'O mascote'), masc,
      B.el('p', null, 'No resto do site quem representa a turma é o Caramelo: vira-lata pateta de boné virado para trás, dente de coelho e corrente de ouro. É ele que aparece no lugar da foto de quem ainda não mandou a sua.'),
      B.el('h2', null, 'De onde vêm os números'),
      B.el('p', null, `Do plugin MatchZy, que registra cada partida no servidor. Só contam partidas terminadas: as abandonadas ou de teste ficam de fora. Hoje são ${B.plural(M.partidas.length, 'partida', 'partidas')} e ${B.plural(M.ranking.length, 'jogador', 'jogadores')}.`),
      B.el('h2', null, 'Fotos dos jogadores'),
      B.el('p', null, 'Quer trocar o Caramelo pela sua foto? Mande para quem cuida do site. A foto aparece no seu perfil e no álbum de jogadores.'));
    sobre.append(arte, texto);
    main.append(sobre);
  },
});
