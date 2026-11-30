# Login com a Steam — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entrar com a Steam no site; Ao vivo só para usuários liberados; painel /admin para liberar convidados.

**Architecture:** Tudo no Worker `bonde-aovivo` (Cloudflare), servido também em `api.bondedospatetas.com.br`. Lógica pura em módulos pequenos (`steam.js`, `sessao.js`, `acesso.js`) testados com `node --test`; persistência em D1; o site estático ganha menu de login, página Ao vivo fechada e página `/admin`.

**Tech Stack:** Cloudflare Workers + Durable Objects (já existe), D1, Web Crypto, `node:test` (sem dependências novas), HTML/JS do site atual.

**Spec:** `docs/superpowers/specs/2026-11-30-login-steam-design.md`

## Global Constraints

- Custo zero (planos grátis da Cloudflare/GitHub).
- SteamID nunca no site público nem no repositório; no site só o código `j…` (HMAC-SHA256 com `BONDE_SALT`, 8 hex).
- Cookie de sessão: nome `bonde_sessao`, `HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000` (30 dias), host `api.bondedospatetas.com.br`.
- Origem do site permitida: exatamente `https://bondedospatetas.com.br` (mais `http://127.0.0.1:8770` só em dev).
- Rotas que mudam estado (`POST`) exigem `Origin` permitido.
- `/eventos` e `/bonde` (servidor de CS2) não mudam: continuam com `X-Bonde-Chave`, também no endereço `workers.dev`.
- Admins iniciais vêm do segredo `ADMINS_INICIAIS` (SteamIDs separados por vírgula), nunca do código.
- Nomes vindos do jogo/Steam entram nas páginas só via `textContent` (helper `B.el`).
- Textos da interface em português, no tom do site.

## Review Focus

1. Resposta da Steam forjada (assinatura não conferida, `claimed_id` de outro domínio, `return_to` trocado) → login recusado. Testes na Task 1.
2. `response_nonce` repetido (replay da mesma volta da Steam) → recusado. Teste na Task 3.
3. `volta` com endereço externo (`//evil.com`, `https://evil.com`) → cai em `/`. Teste na Task 1.
4. Usuário bloqueado/recusado com sessão aberta → novas chamadas a `/estado` e `/ws` negadas na hora (um WebSocket já aberto pode durar até a pessoa recarregar; aceito na v1). Teste na Task 3.
5. Admin tentando tirar o próprio admin ou se bloquear → recusado (não pode ficar sem admin por engano). Teste na Task 4.

---

### Task 1: Módulo Steam OpenID (`steam.js`)

**Files:**
- Create: `aovivo-worker/src/steam.js`
- Test: `aovivo-worker/test/steam.test.js`
- Modify: `aovivo-worker/package.json` (script `"test": "node --test test/"`)

**Interfaces:**
- Produces:
  - `urlEntrarSteam(retornoUrl: string, realm: string): string`
  - `async verificarRetornoSteam(params: URLSearchParams, retornoUrl: string, fetchFn = fetch): Promise<string|null>` → SteamID64 ou `null`
  - `voltaSegura(volta: string|null): string` → caminho que começa com `/` e não com `//`; senão `'/'`

- [ ] **Step 1: Testes que falham** — `urlEntrarSteam` gera `https://steamcommunity.com/openid/login?…` com `openid.mode=checkid_setup`, `openid.ns=http://specs.openid.net/auth/2.0`, `openid.return_to=<retornoUrl>`, `openid.realm=<realm>`, `openid.identity` e `openid.claimed_id` = `http://specs.openid.net/auth/2.0/identifier_select`. `verificarRetornoSteam`:
  - válido: params com `openid.mode=id_res`, `openid.op_endpoint=https://steamcommunity.com/openid/login`, `openid.return_to=<retornoUrl>`, `openid.claimed_id=https://steamcommunity.com/openid/id/76561198000000001`; `fetchFn` falso devolve `"ns:http://specs.openid.net/auth/2.0\nis_valid:true\n"` → `'76561198000000001'`; e confere que o `fetchFn` recebeu POST para o `op_endpoint` com `openid.mode=check_authentication`.
  - `is_valid:false` → `null`; `claimed_id` `https://evil.com/openid/id/765…` → `null` sem chamar `fetchFn`; `return_to` diferente → `null`; `op_endpoint` diferente → `null`; `openid.mode=cancel` → `null`.
  - `voltaSegura('/ao-vivo')==='/ao-vivo'`, `voltaSegura('//evil.com')==='/'`, `voltaSegura('https://evil.com')==='/'`, `voltaSegura(null)==='/'`.
- [ ] **Step 2:** `cd aovivo-worker && npm test` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar** — `check_authentication`: reenvia todos os `openid.*` recebidos, trocando só `openid.mode`, como `application/x-www-form-urlencoded`. Regex do id: `^https://steamcommunity\.com/openid/id/(\d{17})$`.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** — `feat(login): verificação do OpenID da Steam`.

### Task 2: Sessão e acesso (`sessao.js`, `acesso.js`)

**Files:**
- Create: `aovivo-worker/src/sessao.js`, `aovivo-worker/src/acesso.js`
- Test: `aovivo-worker/test/sessao.test.js`, `aovivo-worker/test/acesso.test.js`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `novoIdSessao(): string` (32 bytes aleatórios em base64url)
  - `async hashSessao(id: string): Promise<string>` (SHA-256 hex)
  - `cookieSessao(id: string): string` e `cookieApagar(): string` (atributos da seção Global Constraints; apagar = `Max-Age=0`)
  - `lerCookie(header: string|null, nome = 'bonde_sessao'): string|null`
  - `async codigoJogador(steamid: string, salt: string): Promise<string>` (`'j'` + 8 hex do HMAC; mover a função que hoje está em `index.js`)
  - `statusInicial({ steamid, codigo, codigosQueJogaram: Set<string>, adminsIniciais: string[] }): { status: 'liberado'|'pendente', admin: boolean }`
  - `nomeConvidado(steamid: string): string` → `'Convidado ' + últimos 4 dígitos`

- [ ] **Step 1: Testes que falham** — `codigoJogador('76561198125498306', <salt do teste>)` tem formato `/^j[0-9a-f]{8}$/` e é estável; `statusInicial` → admin inicial: `{status:'liberado', admin:true}`; código no Set: `{status:'liberado', admin:false}`; senão `{status:'pendente', admin:false}`; `cookieSessao('x')` contém `HttpOnly`, `Secure`, `SameSite=Lax`, `Max-Age=2592000`; `lerCookie('a=1; bonde_sessao=abc', ) === 'abc'`; `nomeConvidado('76561198000001234')==='Convidado 1234'`; dois `novoIdSessao()` diferentes e com ≥ 43 caracteres.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implementar** com Web Crypto (`crypto.subtle`, `crypto.getRandomValues`), que roda igual no Node 22 e no Worker. Em `index.js`, trocar o HMAC interno por `codigoJogador`.
- [ ] **Step 4:** `npm test` → PASS (inclui os testes da Task 1).
- [ ] **Step 5: Commit** — `feat(login): sessão, cookie e regra de acesso`.

### Task 3: D1 + rotas de login + Ao vivo fechado

**Files:**
- Create: `aovivo-worker/schema.sql`, `aovivo-worker/src/banco.js`, `aovivo-worker/test/smoke.sh`
- Modify: `aovivo-worker/src/index.js` (roteamento), `aovivo-worker/wrangler.jsonc` (D1 `BANCO`, `vars.SITE_URL`, `vars.API_URL`, `ORIGENS`)

**Interfaces:**
- Consumes: Task 1 e Task 2.
- Produces (rotas):
  - `GET /auth/entrar?volta=` → 302 para a Steam
  - `GET /auth/retorno` → verifica, grava nonce, cria/atualiza usuário, grava sessão, `Set-Cookie`, 302 para `SITE_URL + voltaSegura(volta)`; falha → 302 para `SITE_URL/ao-vivo?erro=login`
  - `POST /auth/sair` → apaga a sessão e o cookie
  - `GET /eu` → `{ logado:false }` ou `{ logado:true, codigo, nome, status, admin }`
  - `GET /status` (público) → `{ ao_vivo: boolean }`
  - `GET /estado` e `GET /ws` → exigem `status==='liberado'` (401 sem sessão, 403 se não liberado)
- Produces (banco.js, todas `async`, recebem `db`): `acharUsuario(steamid)`, `criarUsuario({steamid,codigo,nome,status,admin})`, `atualizarUsuario(steamid, campos)`, `listarUsuarios()`, `gravarSessao(hash, steamid, expiraEm)`, `usuarioDaSessao(hash) → usuario|null` (ignora vencida), `apagarSessao(hash)`, `apagarSessoesDe(steamid)`, `usarNonce(nonce) → boolean` (false se já existia), `limparVencidos()`.
- `schema.sql`: tabelas `usuarios`, `sessoes`, `nonces` com as colunas da spec (seção "Dados (D1)").

- [ ] **Step 1:** Criar o banco: `npx wrangler d1 create bonde` e colocar o `database_id` no `wrangler.jsonc`; aplicar `schema.sql` local e remoto (`npx wrangler d1 execute bonde --file schema.sql [--remote]`).
- [ ] **Step 2: Smoke test que falha** (`test/smoke.sh`, contra `wrangler dev` na porta 8787):
  - `GET /estado` sem cookie → 401;
  - `GET /status` → 200 com `ao_vivo`;
  - `GET /auth/entrar?volta=//evil.com` → 302 com `Location` começando em `https://steamcommunity.com/openid/login`;
  - `GET /eu` → `{"logado":false}`.
  - Com uma sessão inserida direto no D1 local (usuário `liberado`) → `/estado` 200; após `UPDATE usuarios SET status='bloqueado'` → 403;
  - mesmo `response_nonce` duas vezes em `/auth/retorno` (com `fetchFn` da Steam respondendo válido via variável `STEAM_FAKE=1` só em dev) → a segunda cai em `?erro=login`.
- [ ] **Step 3:** `bash test/smoke.sh` → FAIL.
- [ ] **Step 4: Implementar** `banco.js` e as rotas em `index.js`. O `data.json` (para `codigosQueJogaram`) vem de `SITE_URL + '/data.json'` com cache em memória de 5 min. Chamar `limparVencidos()` em cada `/auth/retorno` (barato, mantém sessões e nonces enxutos). CORS: `Access-Control-Allow-Origin` = origem permitida e `Access-Control-Allow-Credentials: true`.
- [ ] **Step 5:** `npm test && bash test/smoke.sh` → PASS.
- [ ] **Step 6: Commit** — `feat(login): rotas de login com D1 e Ao vivo só para liberados`.

### Task 4: Rotas de admin

**Files:**
- Create: `aovivo-worker/src/admin.js`, `aovivo-worker/test/admin.test.js`
- Modify: `aovivo-worker/src/index.js`, `aovivo-worker/test/smoke.sh`

**Interfaces:**
- Consumes: `banco.js` (Task 3).
- Produces:
  - `decisaoAdmin(autor: Usuario, alvo: Usuario, acao: 'liberar'|'recusar'|'bloquear'|'tornar_admin'|'tirar_admin'): { ok: true, campos } | { ok: false, motivo }` (puro)
  - Rotas (só `admin`, `POST` exige `Origin` permitido): `GET /admin/usuarios` → lista `{ steamid_final4, codigo, nome, status, admin, criado_em }` (nunca o SteamID inteiro); `POST /admin/usuario` com `{ codigo, acao }`.
  - `recusar`/`bloquear` também chamam `apagarSessoesDe`.

- [ ] **Step 1: Testes que falham** (`admin.test.js`): autor tirando o próprio admin → `{ok:false}`; autor se bloqueando → `{ok:false}`; `liberar` em pendente → `campos.status==='liberado'`; não admin como autor → `{ok:false}`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3: Implementar** `decisaoAdmin` e as rotas; incluir no smoke: não admin em `/admin/usuarios` → 403; `POST` sem `Origin` → 403.
- [ ] **Step 4:** `npm test && bash test/smoke.sh` → PASS.
- [ ] **Step 5: Commit** — `feat(login): painel de admin no serviço`.

### Task 5: Site — menu de login, Ao vivo fechado e página /admin

**Files:**
- Modify: `site-bonde/assets/bonde.js` (`CONFIG.API_URL`, sessão no menu, selo via `/status`), `site-bonde/assets/pg-aovivo.js`, `site-bonde/assets/bonde.css`
- Create: `site-bonde/admin.html`, `site-bonde/assets/pg-admin.js`

**Interfaces:**
- Consumes: rotas das Tasks 3 e 4 (sempre `fetch(..., { credentials: 'include' })`).
- Produces: `B.sessao(): Promise<{logado, codigo?, nome?, status?, admin?}>` (uma chamada a `/eu` por página, em cache), usada pelo menu, pelo Ao vivo e pelo admin.

- [ ] **Step 1:** `CONFIG.API_URL`: `https://api.bondedospatetas.com.br`; em `127.0.0.1`, `http://127.0.0.1:8787`. O selo do menu passa a usar `/status`.
- [ ] **Step 2:** Menu: deslogado → link "Entrar com a Steam" (`API_URL/auth/entrar?volta=<caminho atual>`); logado → nome + "Sair" (POST `/auth/sair`) + "Admin" (com nº de pendentes) se `admin`.
- [ ] **Step 3:** Ao vivo: deslogado → convite "Entre com a Steam para acompanhar ao vivo"; `pendente` → "Aguardando liberação de um admin"; `recusado`/`bloqueado` → aviso; `?erro=login` → "Não deu para entrar com a Steam, tente de novo"; liberado → página atual. `/estado` e `/ws` vão com credenciais.
- [ ] **Step 4:** `/admin`: só admin (outros veem aviso). Duas seções: **Aguardando liberação** (nome, código, há quanto tempo; botões Liberar/Recusar) e **Membros** (status, admin; ações Bloquear, Tornar/Tirar admin). Ações pedem confirmação na própria linha (sem `confirm()`).
- [ ] **Step 5: Verificar** com `wrangler dev` + `python3 -m http.server 8770`: prints (headless Chrome) de Ao vivo deslogado, pendente e liberado, e do `/admin` com 1 pendente (sessões inseridas direto no D1 local). `node --check` em todos os `assets/*.js`.
- [ ] **Step 6: Commit** pelo `publicar.sh` só depois da Task 6 (o domínio `api.` precisa existir); antes disso, commit local.

### Task 6: Infraestrutura e entrada no ar (com o Jacaré)

**Files:**
- Modify: `aovivo-worker/wrangler.jsonc` (`routes: [{ pattern: "api.bondedospatetas.com.br", custom_domain: true }]`)

- [ ] **Step 1 (Jacaré):** adicionar `bondedospatetas.com.br` na Cloudflare (plano Free); conferir 4 registros A (`185.199.108-111.153`) e CNAME `www → eullernunes.github.io`, todos **DNS only**.
- [ ] **Step 2 (Jacaré):** desligar o DNSSEC no registro.br; esperar ~1 h. Verificar: `rdap.registro.br` sem `delegationSigned:true`.
- [ ] **Step 3 (Jacaré):** trocar os servidores DNS no registro.br para os da Cloudflare. Verificar: `https://bondedospatetas.com.br` → 200 e certificado válido; Cloudflare marca o domínio como **Active**.
- [ ] **Step 4:** segredos `ADMINS_INICIAIS` (Jacaré e RARE) e `npx wrangler d1 execute bonde --remote --file schema.sql`; `npx wrangler deploy`. Verificar: `https://api.bondedospatetas.com.br/status` → 200; `/estado` → 401; `bonde-aovivo.elrnunes.workers.dev/bonde` com a chave → 200 (servidor de CS2 segue funcionando).
- [ ] **Step 5:** publicar o site (`publicar.sh "Login com a Steam"`). Verificar com o Jacaré: login real dele → Ao vivo abre; admin abre; um amigo que nunca jogou → "aguardando liberação" → Jacaré libera → abre.
- [ ] **Step 6 (Jacaré):** religar o DNSSEC pela Cloudflare (DS no registro.br).
- [ ] **Step 7: Commit** — `feat(login): login com a Steam no ar`.
