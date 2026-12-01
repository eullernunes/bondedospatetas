# Zoeira das mortes na faca — plano

> Executar com superpowers:executing-plans (inline, escolhido pelo usuário).

**Goal:** tirar o round da faca da contagem e dar destaque a quem morreu na faca (Plantão, Estatísticas, Partida).
**Architecture:** o exportador Python filtra o round da faca e grava `facadas_lista` por partida; o site (bonde.js) lê a lista em `prepararPartida` e gera manchetes; páginas mostram pódios/cartões.
**Tech Stack:** Python 3 stdlib (unittest), JS de navegador sem build (teste com `node --test` + `vm`).
**Spec:** docs/superpowers/specs/2026-12-01-zoeira-faca-design.md

## Global Constraints
- Nunca SteamID no data.json nem no site: só códigos `j…`.
- Round da faca = sequência inicial (em ordem de tempo) de kills do round 1 da partida, todas de faca, com 3+ kills, antes da primeira kill com outra arma.
- Nada muda no servidor nem no Worker.

## Review Focus
- Partida cuja primeira kill do round 1 é uma facada real isolada (1–2 facadas): tem de contar.
- Partida sem round da faca (kills começam com pistola): nada é descartado.
- Partida antiga sem `facadas_lista` (sem armas): o site não quebra.
- Facada em companheiro de time (tk): fica fora da lista.
- Jogador da lista que não está na partida (código desconhecido): ignorado no site.

### Task 1: Exportador
**Files:** Modify `scripts/export_data.py` (`aplicar_kills`); Test `scripts/test_export_data.py`
**Produces:** `round_da_faca(kills_da_partida: list[dict]) -> set[int]` (índices a descartar); cada partida com armas ganha `facadas_lista: [{"matador": "j…", "vitima": "j…", "round": int}]`.
- [ ] Testes (unittest): `test_descarta_round_da_faca` (5 facadas round 1 + pistola → facadas=0, morreu_faca=0, lista vazia); `test_facada_real_no_round1_conta` (1 facada e depois pistola no round 1 → conta 1); `test_sem_round_da_faca` (nada descartado); `test_lista_sem_tk` (facada no próprio time não entra); `test_lista_usa_codigos` (nenhum valor com 7656119).
- [ ] Ver falhar: `python3 -m unittest scripts/test_export_data.py` → FAIL
- [ ] Implementar; ver passar; commit.

### Task 2: Site
**Files:** Modify `assets/bonde.js` (`prepararPartida`, `manchetes`), `assets/pg-estatisticas.js`, `assets/pg-partida.js`, `assets/bonde.css`; Test `scripts/test_site.test.js`
**Consumes:** `facadas_lista` da Task 1.
**Produces:** `m.facadas: [{matador: jogadorDaPartida, vitima: jogadorDaPartida, round}]` (pula códigos desconhecidos; `[]` sem lista).
- [ ] Testes (node vm com `window` falso e `Bonde._montarModelo`): `facadas vira lista de jogadores`, `partida sem lista → []`, `manchetes inclui "passa a faca em" para cada facada recente e o líder de morreu_faca`.
- [ ] Ver falhar; implementar; ver passar.
- [ ] Estatísticas: bloco "Mural da vergonha" (pódios Morreu na faca, Morreu de Zeus), só com partidas com armas. Partida: cartão "Picadinho da partida" + caixa "Facadas" (matador → vítima, round). `node --check` em todos os assets.
- [ ] Commit; rodar o exportador local com o kills.jsonl real e conferir números.

### Task 3: Publicar
- [ ] Merge em main + push (o robô recalcula o data.json); portar as mesmas edições para `Downloads/site-bonde` (versão com login) sem publicar o login.
