// Acesso ao D1 (usuários, sessões e nonces do login). Todas recebem o binding `db`.

const agora = () => new Date().toISOString();
const usuario = (r) => (r ? { ...r, admin: !!r.admin } : null);

export async function acharUsuario(db, steamid) {
  return usuario(await db.prepare('SELECT * FROM usuarios WHERE steamid = ?').bind(steamid).first());
}

export async function acharUsuarioPorCodigo(db, codigo) {
  return usuario(await db.prepare('SELECT * FROM usuarios WHERE codigo = ?').bind(codigo).first());
}

export async function criarUsuario(db, { steamid, codigo, nome, status, admin }) {
  await db.prepare('INSERT INTO usuarios (steamid, codigo, nome, status, admin, criado_em) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(steamid, codigo, nome, status, admin ? 1 : 0, agora()).run();
  return acharUsuario(db, steamid);
}

const CAMPOS = ['codigo', 'nome', 'status', 'admin', 'decidido_por', 'decidido_em'];
export async function atualizarUsuario(db, steamid, campos) {
  const chaves = Object.keys(campos).filter((k) => CAMPOS.includes(k));
  if (!chaves.length) return acharUsuario(db, steamid);
  const valores = chaves.map((k) => (k === 'admin' ? (campos[k] ? 1 : 0) : campos[k]));
  await db.prepare(`UPDATE usuarios SET ${chaves.map((k) => `${k} = ?`).join(', ')} WHERE steamid = ?`).bind(...valores, steamid).run();
  return acharUsuario(db, steamid);
}

export async function listarUsuarios(db) {
  const { results } = await db.prepare('SELECT * FROM usuarios ORDER BY criado_em DESC').all();
  return results.map(usuario);
}

export async function gravarSessao(db, hash, steamid, expiraEm) {
  await db.prepare('INSERT INTO sessoes (hash, steamid, criada_em, expira_em) VALUES (?, ?, ?, ?)').bind(hash, steamid, agora(), expiraEm).run();
}

/** Usuário dono da sessão, se ela não venceu. */
export async function usuarioDaSessao(db, hash) {
  const r = await db.prepare(
    'SELECT u.* FROM sessoes s JOIN usuarios u ON u.steamid = s.steamid WHERE s.hash = ? AND s.expira_em > ?',
  ).bind(hash, agora()).first();
  return usuario(r);
}

export async function apagarSessao(db, hash) {
  await db.prepare('DELETE FROM sessoes WHERE hash = ?').bind(hash).run();
}

export async function apagarSessoesDe(db, steamid) {
  await db.prepare('DELETE FROM sessoes WHERE steamid = ?').bind(steamid).run();
}

/** true na primeira vez que o nonce aparece; false se já foi usado (replay). */
export async function usarNonce(db, nonce) {
  const r = await db.prepare('INSERT OR IGNORE INTO nonces (nonce, visto_em) VALUES (?, ?)').bind(nonce, agora()).run();
  return r.meta.changes === 1;
}

export async function limparVencidos(db) {
  const ontem = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  await db.batch([
    db.prepare('DELETE FROM sessoes WHERE expira_em <= ?').bind(agora()),
    db.prepare('DELETE FROM nonces WHERE visto_em <= ?').bind(ontem),
  ]);
}
