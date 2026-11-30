// Login com a Steam (OpenID 2.0). O site nunca vê senha: a Steam só devolve o SteamID.
// A resposta só vale depois de conferida com a própria Steam (check_authentication).

const STEAM_LOGIN = 'https://steamcommunity.com/openid/login';
const NS = 'http://specs.openid.net/auth/2.0';
const SELECIONAR = 'http://specs.openid.net/auth/2.0/identifier_select';
const ID_STEAM = /^https:\/\/steamcommunity\.com\/openid\/id\/(\d{17})$/;

export function urlEntrarSteam(retornoUrl, realm) {
  const p = new URLSearchParams({
    'openid.ns': NS,
    'openid.mode': 'checkid_setup',
    'openid.return_to': retornoUrl,
    'openid.realm': realm,
    'openid.identity': SELECIONAR,
    'openid.claimed_id': SELECIONAR,
  });
  return `${STEAM_LOGIN}?${p}`;
}

/** SteamID64 se a Steam confirmar a resposta; senão null. */
export async function verificarRetornoSteam(params, retornoUrl, fetchFn = fetch) {
  if (params.get('openid.mode') !== 'id_res') return null;
  if (params.get('openid.op_endpoint') !== STEAM_LOGIN) return null;
  if (params.get('openid.return_to') !== retornoUrl) return null;
  const m = ID_STEAM.exec(params.get('openid.claimed_id') || '');
  if (!m) return null;

  const corpo = new URLSearchParams();
  for (const [k, v] of params) if (k.startsWith('openid.')) corpo.set(k, v);
  corpo.set('openid.mode', 'check_authentication');
  let texto;
  try {
    const r = await fetchFn(STEAM_LOGIN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: corpo.toString(),
    });
    texto = await r.text();
  } catch {
    return null;
  }
  return /(^|\n)is_valid:true(\n|$)/.test(texto) ? m[1] : null;
}

/** Só caminhos do próprio site ("/algo"), nunca "//outro" nem URL completa. */
export function voltaSegura(volta) {
  return typeof volta === 'string' && volta.startsWith('/') && !volta.startsWith('//') && !volta.startsWith('/\\') ? volta : '/';
}

/**
 * A Steam põe a hora no começo do response_nonce ("2026-11-30T20:08:00Zxyz").
 * Só aceita resposta dos últimos 10 min (e até 1 min "no futuro", por diferença de relógio):
 * assim um link de volta antigo não serve para entrar, mesmo depois que o nonce sai do banco.
 */
export function nonceRecente(nonce, agoraMs = Date.now()) {
  const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)/.exec(nonce || '');
  if (!m) return false;
  const t = Date.parse(m[1]);
  return !Number.isNaN(t) && t <= agoraMs + 60 * 1000 && agoraMs - t <= 10 * 60 * 1000;
}
