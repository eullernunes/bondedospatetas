// Painel de admin: quem libera, recusa, bloqueia e dá/tira admin.
import * as banco from './banco.js';
import { json, origemPermitida, usuarioDoPedido } from './login.js';

const ACOES = {
  liberar: () => ({ status: 'liberado' }),
  recusar: () => ({ status: 'recusado', admin: false }),
  bloquear: () => ({ status: 'bloqueado', admin: false }),
  tornar_admin: (alvo) => (alvo.status === 'liberado' ? { admin: true } : null),
  tirar_admin: () => ({ admin: false }),
};
const CONTRA_SI = new Set(['recusar', 'bloquear', 'tirar_admin']);

/** Decide uma ação de admin sem tocar no banco. */
export function decisaoAdmin(autor, alvo, acao) {
  if (!autor || !autor.admin || autor.status !== 'liberado') return { ok: false, motivo: 'só admin' };
  if (!ACOES[acao]) return { ok: false, motivo: 'ação desconhecida' };
  if (autor.steamid === alvo.steamid && CONTRA_SI.has(acao)) return { ok: false, motivo: 'não dá para fazer isso com você mesmo' };
  const campos = ACOES[acao](alvo);
  if (!campos) return { ok: false, motivo: 'só quem está liberado pode virar admin' };
  return { ok: true, campos: { ...campos, decidido_por: autor.steamid, decidido_em: new Date().toISOString() } };
}

/** Lista para o painel: nunca o SteamID inteiro, só os 4 últimos dígitos. */
const publico = (u) => ({ steamid_final4: u.steamid.slice(-4), codigo: u.codigo, nome: u.nome, status: u.status, admin: u.admin, criado_em: u.criado_em });

export async function rotaAdmin(req, url, env, cors) {
  const autor = await usuarioDoPedido(req, env);
  if (!autor || !autor.admin || autor.status !== 'liberado') return json({ erro: 'só admin' }, 403, cors);

  if (req.method === 'GET' && url.pathname === '/admin/usuarios') {
    return json({ usuarios: (await banco.listarUsuarios(env.BANCO)).map(publico) }, 200, cors);
  }
  if (req.method === 'POST' && url.pathname === '/admin/usuario') {
    if (!origemPermitida(req, env)) return json({ erro: 'origem' }, 403, cors);
    let corpo;
    try { corpo = await req.json(); } catch { return json({ erro: 'JSON inválido' }, 400, cors); }
    const alvo = await banco.acharUsuarioPorCodigo(env.BANCO, String(corpo.codigo || ''));
    if (!alvo) return json({ erro: 'usuário não encontrado' }, 404, cors);
    const d = decisaoAdmin(autor, alvo, corpo.acao);
    if (!d.ok) return json({ erro: d.motivo }, 400, cors);
    const novo = await banco.atualizarUsuario(env.BANCO, alvo.steamid, d.campos);
    if (d.campos.status === 'recusado' || d.campos.status === 'bloqueado') await banco.apagarSessoesDe(env.BANCO, alvo.steamid);
    return json({ usuario: publico(novo) }, 200, cors);
  }
  return json({ erro: 'rota' }, 404, cors);
}
