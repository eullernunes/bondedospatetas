// Sessão de login: id aleatório no cookie (HttpOnly), só o hash no banco.

const NOME = 'bonde_sessao';
const TRINTA_DIAS = 30 * 24 * 3600;

export function novoIdSessao() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashSessao(id) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)));
  return [...h].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export const cookieSessao = (id) => `${NOME}=${id}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${TRINTA_DIAS}`;
export const cookieApagar = () => `${NOME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

export function lerCookie(header, nome = NOME) {
  if (!header) return null;
  for (const parte of header.split(';')) {
    const i = parte.indexOf('=');
    if (i > 0 && parte.slice(0, i).trim() === nome) return parte.slice(i + 1).trim() || null;
  }
  return null;
}
