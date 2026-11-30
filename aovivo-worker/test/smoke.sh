#!/usr/bin/env bash
# Teste de fumaça do login contra o `wrangler dev` local (porta 8787, .dev.vars com DEV=1 e STEAM_FAKE=1).
# Uso: (npx wrangler dev --port 8787 --ip 127.0.0.1 &) ; bash test/smoke.sh
set -u
cd "$(dirname "$0")/.."
API=http://127.0.0.1:8787
SITE=http://127.0.0.1:8770
falhas=0
ok()   { echo "ok   - $1"; }
erro() { echo "FAIL - $1"; falhas=$((falhas+1)); }
checa() { [ "$2" = "$3" ] && ok "$1" || erro "$1 (esperado '$3', veio '$2')"; }
sql()  { npx wrangler d1 execute bonde --local --command "$1" >/dev/null 2>&1; }
cod()  { curl -s -o /dev/null -w '%{http_code}' "$@"; }

sql "DELETE FROM sessoes; DELETE FROM nonces; DELETE FROM usuarios;"

checa "/estado sem cookie → 401" "$(cod $API/estado)" 401
checa "/status é público → 200" "$(cod $API/status)" 200
curl -s $API/status | grep -q '"ao_vivo"' && ok "/status tem ao_vivo" || erro "/status sem ao_vivo"
loc=$(curl -s -o /dev/null -w '%{redirect_url}' "$API/auth/entrar?volta=//evil.com")
case "$loc" in https://steamcommunity.com/openid/login*) ok "/auth/entrar manda para a Steam";; *) erro "/auth/entrar foi para '$loc'";; esac
checa "/eu deslogado" "$(curl -s $API/eu)" '{"logado":false}'

# Sessão de um usuário liberado, inserida direto no banco local (hash de "sessao-teste")
H=$(printf 'sessao-teste' | sha256sum | cut -d' ' -f1)
sql "INSERT INTO usuarios (steamid,codigo,nome,status,admin,criado_em) VALUES ('76561198000000001','jaaaaaaaa','Teste','liberado',0,datetime('now'));
     INSERT INTO sessoes (hash,steamid,criada_em,expira_em) VALUES ('$H','76561198000000001',datetime('now'),datetime('now','+1 day'));"
checa "/estado com sessão liberada → 200" "$(cod -H 'Cookie: bonde_sessao=sessao-teste' $API/estado)" 200
curl -s -H 'Cookie: bonde_sessao=sessao-teste' $API/eu | grep -q '"status":"liberado"' && ok "/eu mostra liberado" || erro "/eu não mostra liberado"
sql "UPDATE usuarios SET status='bloqueado' WHERE steamid='76561198000000001';"
checa "/estado bloqueado → 403" "$(cod -H 'Cookie: bonde_sessao=sessao-teste' $API/estado)" 403
checa "/ws bloqueado → 403" "$(cod -H 'Cookie: bonde_sessao=sessao-teste' -H 'Upgrade: websocket' $API/ws)" 403

# Volta da Steam (STEAM_FAKE confirma qualquer resposta bem formada); o mesmo nonce duas vezes
RET="$API/auth/retorno"
Q="openid.ns=http%3A%2F%2Fspecs.openid.net%2Fauth%2F2.0&openid.mode=id_res&openid.op_endpoint=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Flogin&openid.claimed_id=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F76561198000000002&openid.identity=https%3A%2F%2Fsteamcommunity.com%2Fopenid%2Fid%2F76561198000000002&openid.return_to=$(python3 -c "import urllib.parse;print(urllib.parse.quote('$RET?volta=%2Fao-vivo',safe=''))")&openid.response_nonce=$(date -u +%Y-%m-%dT%H%%3A%M%%3A%SZ)smoke$RANDOM&openid.assoc_handle=1&openid.signed=x&openid.sig=y"
r1=$(curl -s -D - -o /dev/null "$RET?volta=%2Fao-vivo&$Q")
echo "$r1" | tr -d '\r' | grep -qix "location: $SITE/ao-vivo" && ok "retorno válido volta para /ao-vivo" || erro "retorno válido: $(echo "$r1" | grep -i '^location')"
echo "$r1" | grep -qi "^set-cookie: bonde_sessao=.*HttpOnly" && ok "retorno grava o cookie HttpOnly" || erro "retorno sem cookie"
r2=$(curl -s -D - -o /dev/null "$RET?volta=%2Fao-vivo&$Q")
echo "$r2" | grep -qi "^location: $SITE/ao-vivo?erro=login" && ok "nonce repetido é recusado" || erro "nonce repetido: $(echo "$r2" | grep -i '^location')"
VELHO=$(echo "$Q" | sed "s/openid.response_nonce=[^&]*/openid.response_nonce=2026-01-01T00%3A00%3A00Zvelho/")
r3=$(curl -s -D - -o /dev/null "$RET?volta=%2Fao-vivo&$VELHO")
echo "$r3" | grep -qi "^location: $SITE/ao-vivo?erro=login" && ok "link de volta antigo é recusado" || erro "link antigo: $(echo "$r3" | grep -i '^location')"
npx wrangler d1 execute bonde --local --json --command "SELECT status FROM usuarios WHERE steamid='76561198000000002'" 2>/dev/null | grep -q '"pendente"' && ok "quem nunca jogou fica pendente" || erro "status do convidado"

checa "POST /auth/sair sem Origin → 403" "$(cod -X POST -H 'Cookie: bonde_sessao=sessao-teste' $API/auth/sair)" 403

# Admin: membro comum não entra; admin precisa de Origin para mudar algo
sql "UPDATE usuarios SET status='liberado' WHERE steamid='76561198000000001';"
checa "/admin/usuarios para não admin → 403" "$(cod -H 'Cookie: bonde_sessao=sessao-teste' $API/admin/usuarios)" 403
sql "UPDATE usuarios SET admin=1 WHERE steamid='76561198000000001';"
lista=$(curl -s -H 'Cookie: bonde_sessao=sessao-teste' $API/admin/usuarios)
echo "$lista" | grep -q '"steamid_final4":"0002"' && ok "admin vê a lista (só 4 dígitos)" || erro "lista de admin: $lista"
echo "$lista" | grep -q '7656119' && erro "lista vazou SteamID inteiro" || ok "lista sem SteamID inteiro"
CODIGO2=$(echo "$lista" | python3 -c "import sys,json;print([u['codigo'] for u in json.load(sys.stdin)['usuarios'] if u['steamid_final4']=='0002'][0])")
checa "POST /admin/usuario sem Origin → 403" "$(cod -X POST -H 'Cookie: bonde_sessao=sessao-teste' -H 'Content-Type: application/json' -d "{\"codigo\":\"$CODIGO2\",\"acao\":\"liberar\"}" $API/admin/usuario)" 403
checa "admin libera o convidado" "$(cod -X POST -H 'Cookie: bonde_sessao=sessao-teste' -H "Origin: $SITE" -H 'Content-Type: application/json' -d "{\"codigo\":\"$CODIGO2\",\"acao\":\"liberar\"}" $API/admin/usuario)" 200
npx wrangler d1 execute bonde --local --json --command "SELECT status FROM usuarios WHERE steamid='76561198000000002'" 2>/dev/null | grep -q '"liberado"' && ok "convidado ficou liberado" || erro "convidado não foi liberado"
checa "admin não tira o próprio admin" "$(cod -X POST -H 'Cookie: bonde_sessao=sessao-teste' -H "Origin: $SITE" -H 'Content-Type: application/json' -d '{"codigo":"jaaaaaaaa","acao":"tirar_admin"}' $API/admin/usuario)" 400

CH=$(grep '^CHAVE_SERVIDOR=' .dev.vars | cut -d= -f2)
checa "servidor de CS2 segue mandando eventos (/bonde com a chave)" "$(cod -X POST -H "X-Bonde-Chave: $CH" -H 'Content-Type: application/json' -d '{"tipo":"status","mapa":"de_dust2","jogadores":[]}' $API/bonde)" 200
checa "/bonde sem chave → 401" "$(cod -X POST -d '{}' $API/bonde)" 401

echo "falhas: $falhas"
[ "$falhas" -eq 0 ]
