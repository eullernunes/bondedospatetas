# Login com a Steam no site do Bonde dos Patetas

Data: 30/11/2026 · Status: rascunho para aprovação do Jacaré

## Por quê
A página **Ao vivo** mostra placar, killfeed e o placar do TAB de cada jogador durante a partida.
Aberta para todo mundo, ela é um risco de *ghosting* e expõe o bonde a quem não é do grupo.
O login com a Steam fecha o Ao vivo para quem é do bonde e cria a base para coisas futuras
(perfil próprio, painel de admin maior), sem senha nova para ninguém.

## Objetivos (v1)
1. **Entrar com a Steam** no site (OpenID da Steam). O site nunca vê senha.
2. **Quem pode entrar:**
   - quem **já jogou** no servidor (o código do jogador aparece no `data.json`) → liberado na hora;
   - quem **nunca jogou** → fica **aguardando liberação**; um admin aprova ou recusa.
3. **Ao vivo só para liberados.** O bloqueio vale no serviço (Worker), não só na página.
4. **Painel de admin**: fila de pendentes (aprovar/recusar) e lista de quem tem acesso
   (dar/tirar admin, bloquear).
5. Selo **"AO VIVO" do menu continua público**, só dizendo que tem jogo (sem placar/nomes).

## Fora do escopo (agora)
- Editar perfil, trocar foto, apelido etc. (decidido: fica como está).
- Fechar outras páginas: resultados, estatísticas, perfis e prêmios continuam públicos.
- Controlar o servidor de CS2 pelo site.

## Anti-objetivos (falharia mesmo "funcionando")
- Qualquer conta Steam conseguir ver o Ao vivo.
- Alguém "logar" como outro SteamID (aceitar a volta da Steam sem conferir com a Steam).
- SteamID aparecendo no site público (continua só o código `j…`).
- O servidor de CS2 parar de mandar eventos por causa da mudança.

## Decisões
| Assunto | Decisão | De quem |
|---|---|---|
| Onde fica | No Worker `bonde-aovivo` que já existe (Cloudflare) | Jacaré (caminho A) |
| Sessão | **Cookie `HttpOnly; Secure; SameSite=Lax`**, válido 30 dias | Jacaré (pela segurança) |
| Domínio do serviço | `api.bondedospatetas.com.br` (Worker com domínio próprio) | Jacaré |
| DNS | Passar o DNS do registro.br para a **Cloudflare** (grátis) | Jacaré |
| Admins iniciais | Jacaré e RARE (SteamIDs só no segredo do Worker, nunca no repositório) | Jacaré |
| Custo | Zero | Jacaré |

## Abordagens consideradas
- **A) No Worker que já existe** (escolhida): uma peça só, custo zero, reaproveita ao vivo.
- **B) Serviço separado só de login**: mais organizado, mas duas peças para manter e o ao vivo
  teria que consultar o outro serviço. Não compensa no tamanho atual.
- **C) Esperar o site novo (Next.js/Vercel ou AWS)**: login nasceria junto, mas fica parado até
  a reconstrução, que ainda não tem data. As regras de acesso deste documento valem igual depois.

Sobre a sessão: cookie `HttpOnly` venceu o "passe" no navegador porque script invasor não lê
o cookie. Exige o serviço no mesmo site (subdomínio), daí o DNS na Cloudflare.

## Como funciona

### Peças
```
bondedospatetas.com.br (GitHub Pages, DNS na Cloudflare, sem proxy)
  └─ páginas: ao-vivo (fechada), admin (nova), menu com "Entrar"/nome
api.bondedospatetas.com.br (Worker bonde-aovivo, domínio próprio)
  ├─ /auth/entrar, /auth/retorno, /auth/sair, /eu
  ├─ /admin/... (só admin)
  ├─ /estado e /ws (só liberado)        ← ao vivo
  ├─ /status (público: só "tem jogo?")   ← selo do menu
  └─ /eventos e /bonde (servidor CS2, com X-Bonde-Chave) ← sem mudança
D1 "bonde" (banco da Cloudflare): usuarios, sessoes, nonces
```
O endereço antigo `bonde-aovivo.elrnunes.workers.dev` continua valendo para o servidor de CS2
mandar eventos (nada muda no servidor).

### Login (OpenID 2.0 da Steam)
1. Site → `api…/auth/entrar?volta=/ao-vivo` → redireciona para
   `https://steamcommunity.com/openid/login` (`checkid_setup`, `return_to=https://api…/auth/retorno`).
2. Steam → `/auth/retorno` com a resposta assinada.
3. O Worker **confere com a Steam** (`openid.mode=check_authentication` → `is_valid:true`),
   confere `op_endpoint`, `return_to` e o formato do `claimed_id`
   (`https://steamcommunity.com/openid/id/<17 dígitos>`), e recusa `response_nonce` repetido.
4. Calcula o código do jogador (HMAC com `BONDE_SALT`, o mesmo do site) e decide o status:
   já existe no `data.json` → `liberado`; admin inicial → `liberado` + `admin`;
   senão → `pendente`.
5. Cria sessão (id aleatório de 32 bytes; no banco guarda só o hash) e devolve o cookie.
6. Redireciona para `volta`, que só pode ser um caminho do próprio site (nada de endereço externo).

### Dados (D1)
- `usuarios(steamid PK, codigo, nome, status[liberado|pendente|recusado|bloqueado], admin bool,
  criado_em, decidido_por, decidido_em)`. `nome` vem do `data.json`, se existir;
  senão "Convidado" + 4 últimos dígitos (sem chave da API da Steam).
- `sessoes(hash PK, steamid, criada_em, expira_em)`.
- `nonces(nonce PK, visto_em)`: limpa os de mais de 1 dia.

### Proteções
- `/estado` e `/ws` exigem sessão de usuário `liberado`; o resto recebe 401/403.
- Rotas que mudam algo (`POST /admin/...`, `/auth/sair`) exigem `Origin: https://bondedospatetas.com.br`
  (contra CSRF), além do cookie `SameSite=Lax`.
- CORS só para `https://bondedospatetas.com.br`, com credenciais.
- Nomes vindos do jogo/Steam entram na página sempre como texto (já é o padrão do site).
- Sessão some ao bloquear/recusar o usuário; admin não pode tirar o próprio admin.

### Site
- Menu: botão **Entrar com a Steam** ou o nome de quem está logado (com "Sair";
  "Admin" se for admin, com contador de pendentes).
- `/ao-vivo`: deslogado → convite para entrar; pendente → "aguardando liberação";
  recusado/bloqueado → aviso; liberado → página atual.
- `/admin` (nova): pendentes com Aprovar/Recusar; membros com status, admin e "Bloquear".

### Passos de infraestrutura (com o Jacaré)
1. Adicionar `bondedospatetas.com.br` na Cloudflare (plano grátis); conferir que ela importou
   os 4 registros A e o CNAME `www` como **"DNS only"** (nuvem cinza: o GitHub Pages cuida do HTTPS).
2. **Desligar o DNSSEC no registro.br** (hoje está ligado) e esperar ~1 h.
   Sem isso, trocar os servidores DNS derruba o domínio.
3. Trocar os servidores DNS no registro.br para os dois que a Cloudflare indicar.
4. Quando a Cloudflare marcar o domínio como ativo, religar o DNSSEC pela Cloudflare
   (ela dá o registro DS para colar no registro.br).
5. Ligar o domínio `api.bondedospatetas.com.br` ao Worker.

## Riscos
- **Troca de DNS**: o site pode ficar fora por alguns minutos se a ordem dos passos não for
  respeitada (o DNSSEC é o principal ponto). Mitigação: seguir a ordem; o endereço antigo
  `eullernunes.github.io/bondedospatetas` continua existindo como reserva.
- **Steam fora do ar**: ninguém novo loga; quem já tem sessão continua.
- **`data.json` ainda sem um jogador novo**: ele cai em "pendente" até jogar uma partida
  terminada (ou um admin liberar).

## O que fica para quem constrói
Nomes de rotas e tabelas, layout das telas (seguindo o visual atual), mensagens, como o Worker
guarda em cache o `data.json` (sugestão: 5 min) e a limpeza de sessões e nonces vencidos.
