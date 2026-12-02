/* Admin: liberar quem está aguardando e cuidar de quem tem acesso ao Ao vivo.
   Os dados vêm do serviço (api.bondedospatetas.com.br) com o cookie de login. */
Bonde.pagina({
  menu: null,
  render(M, main) {
    const B = Bonde;
    B.titulo('Admin');
    B.migalhas([['Início', './'], ['Admin']]);
    const raiz = B.el('div', 'admin');
    main.append(raiz);
    const api = B.CONFIG.API_URL;

    const NOMES_STATUS = { liberado: 'Liberado', pendente: 'Aguardando', recusado: 'Recusado', bloqueado: 'Bloqueado' };
    const ROTULO_ACAO = { liberar: 'Liberar', recusar: 'Recusar', bloquear: 'Bloquear', tornar_admin: 'Tornar admin', tirar_admin: 'Tirar admin' };

    B.sessao().then((u) => {
      if (!u.logado) {
        const d = B.el('div', 'av-portao');
        d.append(B.el('h2', null, 'Área de admin'), B.el('p', null, 'Entre com a Steam para continuar.'), B.link(B.urlEntrar(), 'btn-steam', 'Entrar com a Steam'));
        return raiz.replaceChildren(d);
      }
      if (!u.admin) return raiz.replaceChildren(B.vazio('Só para admins', 'Esta página é dos admins do bonde.'));
      carregar(u);
    });

    function carregar(eu) {
      fetch(api + '/admin/usuarios', { credentials: 'include', cache: 'no-store' })
        .then((r) => r.json())
        .then((d) => desenhar(eu, d.usuarios || []))
        .catch(() => raiz.replaceChildren(B.vazio('Sem conexão com o serviço', 'Tente recarregar a página.')));
    }

    function agir(eu, alvo, acao, linha) {
      linha.classList.add('ocupada');
      fetch(api + '/admin/usuario', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo: alvo.codigo, acao }),
      }).then((r) => r.json().then((d) => ({ ok: r.ok, d })))
        .then(({ ok, d }) => {
          if (!ok) { linha.classList.remove('ocupada'); linha.querySelector('.msg').textContent = d.erro || 'Não deu certo.'; return; }
          carregar(eu);
        })
        .catch(() => { linha.classList.remove('ocupada'); linha.querySelector('.msg').textContent = 'Sem conexão. Tente de novo.'; });
    }

    /** Botão que pede confirmação na própria linha (sem caixa de diálogo do navegador). */
    function botao(eu, alvo, acao, linha, perigoso) {
      const b = B.el('button', 'acao' + (perigoso ? ' perigo' : ''), ROTULO_ACAO[acao]);
      b.type = 'button';
      b.addEventListener('click', () => {
        if (perigoso && b.dataset.confirmar !== '1') {
          b.dataset.confirmar = '1';
          b.textContent = 'Confirmar: ' + ROTULO_ACAO[acao].toLowerCase();
          setTimeout(() => { b.dataset.confirmar = ''; b.textContent = ROTULO_ACAO[acao]; }, 4000);
          return;
        }
        agir(eu, alvo, acao, linha);
      });
      return b;
    }

    function linhaUsuario(eu, alvo, acoes) {
      const li = B.el('li', 'usr st-' + alvo.status);
      const quem = B.el('div', 'quem');
      const nome = M.jogadores.get(alvo.codigo) ? B.linkJogador(M.jogadores.get(alvo.codigo)) : B.el('span', 'pl', alvo.nome);
      quem.append(nome, B.el('small', null, `Steam …${alvo.steamid_final4} · ${NOMES_STATUS[alvo.status] || alvo.status}${alvo.admin ? ' · admin' : ''} · desde ${B.fmtData(Date.parse(alvo.criado_em))}`));
      const bts = B.el('div', 'bts');
      for (const [acao, perigoso] of acoes) bts.append(botao(eu, alvo, acao, li, perigoso));
      li.append(quem, bts, B.el('span', 'msg'));
      return li;
    }

    function desenhar(eu, usuarios) {
      const pend = usuarios.filter((x) => x.status === 'pendente');
      const outros = usuarios.filter((x) => x.status !== 'pendente');
      const s1 = B.caixa('Aguardando liberação', B.plural(pend.length, 'pessoa', 'pessoas'));
      if (!pend.length) s1.append(B.el('p', 'mini-vazio', 'Ninguém esperando. Quem já jogou no servidor entra sozinho.'));
      else { const ul = B.el('ul', 'usuarios'); for (const x of pend) ul.append(linhaUsuario(eu, x, [['liberar', false], ['recusar', true]])); s1.append(ul); }

      const s2 = B.caixa('Quem tem conta', B.plural(outros.length, 'pessoa', 'pessoas'));
      const ul2 = B.el('ul', 'usuarios');
      for (const x of outros) {
        const ehEu = x.codigo === eu.codigo;
        const acoes = [];
        if (x.status !== 'liberado') acoes.push(['liberar', false]);
        if (!ehEu && x.status === 'liberado') acoes.push(x.admin ? ['tirar_admin', true] : ['tornar_admin', true]);
        if (!ehEu && x.status !== 'bloqueado') acoes.push(['bloquear', true]);
        ul2.append(linhaUsuario(eu, x, acoes));
      }
      s2.append(ul2);
      raiz.replaceChildren(s1, s2);
    }
  },
});
