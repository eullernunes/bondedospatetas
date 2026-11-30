// Quem é quem: código público do jogador (igual ao do site) e regra de entrada.

/** "j" + 8 hex do HMAC-SHA256(salt, steamid) — o mesmo do export_data.py. */
export async function codigoJogador(steamid, salt) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(salt || ''), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', chave, new TextEncoder().encode(String(steamid))));
  return 'j' + [...mac.slice(0, 4)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Quem já jogou entra liberado; admin inicial entra liberado e admin; o resto aguarda. */
export function statusInicial({ steamid, codigo, codigosQueJogaram, adminsIniciais }) {
  if (adminsIniciais.includes(steamid)) return { status: 'liberado', admin: true };
  if (codigosQueJogaram.has(codigo)) return { status: 'liberado', admin: false };
  return { status: 'pendente', admin: false };
}

export const nomeConvidado = (steamid) => 'Convidado ' + String(steamid).slice(-4);
