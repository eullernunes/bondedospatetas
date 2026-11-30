// Rotas de login com a Steam e o controle de quem pode ver o ao vivo.
import { urlEntrarSteam, verificarRetornoSteam, voltaSegura, nonceRecente } from './steam.js';
import { novoIdSessao, hashSessao, cookieSessao, cookieApagar, lerCookie } from './sessao.js';
import { codigoJogador, statusInicial, nomeConvidado } from './acesso.js';
import * as banco from './banco.js';

const TRINTA_DIAS_MS = 30 * 24 * 3600 * 1000;

export function origensPermitidas(env) {
  return (env.ORIGENS || '').split(',').map((s) => s.trim()).filter(Boolean);
}
export const origemPermitida = (req, env) => origensPermitidas(env).includes(req.headers.get('Origin') || '');

export function corsHeaders(req, env) {
  const origem = req.headers.get('Origin') || '';
  return origensPermitidas(env).includes(origem)
    ? { 'Access-Control-Allow-Origin': origem, 'Access-Control-Allow-Credentials': 'true', 'Vary': 'Origin' }
    : {};
}

export const json = (dados, status, cors) =>
  new Response(JSON.stringify(dados), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const redirecionar = (url, extra = {}) => new Response(null, { status: 302, headers: { Location: url, ...extra } });

function urlRetorno(env, volta) {
  const u = new URL(env.API_URL + '/auth/retorno');
  u.searchParams.set('volta', voltaSegura(volta));
  return u.toString();
}

/** Usuário da sessão do cookie, ou null. */
export async function usuarioDoPedido(req, env) {
  const id = lerCookie(req.headers.get('Cookie'));
  if (!id) return null;
  return banco.usuarioDaSessao(env.BANCO, await hashSessao(id));
}

/** Liberado → { usuario }; senão → { resposta } com 401 (sem sessão) ou 403 (não liberado). */
export async function exigirLiberado(req, env, cors) {
  const u = await usuarioDoPedido(req, env);
  if (!u) return { resposta: json({ erro: 'entre com a Steam' }, 401, cors) };
  if (u.status !== 'liberado') return { resposta: json({ erro: 'sem acesso', status: u.status }, 403, cors) };
  return { usuario: u };
}

// Quem já jogou, pelo data.json do site (cache de 5 min por instância do Worker).
let cacheJogadores = { em: 0, nomes: new Map() };
async function jogadoresDoSite(env) {
  if (Date.now() - cacheJogadores.em < 5 * 60 * 1000) return cacheJogadores.nomes;
  const nomes = new Map();
  try {
    const r = await fetch(env.SITE_URL + '/data.json', { cf: { cacheTtl: 60 } });
    const d = await r.json();
    for (const p of d.partidas || []) for (const j of p.jogadores || []) nomes.set(j.id, j.nome);
    cacheJogadores = { em: Date.now(), nomes };
  } catch {
    return cacheJogadores.nomes; // site fora: usa o que tiver (ou ninguém), não derruba o login
  }
  return nomes;
}

const steamDeTeste = async () => new Response('ns:http://specs.openid.net/auth/2.0\nis_valid:true\n');

export async function rotaEntrar(url, env) {
  return redirecionar(urlEntrarSteam(urlRetorno(env, url.searchParams.get('volta')), env.API_URL));
}

export async function rotaRetorno(url, env) {
  const volta = voltaSegura(url.searchParams.get('volta'));
  const falhou = () => redirecionar(env.SITE_URL + '/ao-vivo?erro=login');
  const fetchSteam = env.DEV === '1' && env.STEAM_FAKE === '1' ? steamDeTeste : fetch;

  const steamid = await verificarRetornoSteam(url.searchParams, urlRetorno(env, volta), fetchSteam);
  if (!steamid) return falhou();
  const nonce = url.searchParams.get('openid.response_nonce');
  if (!nonceRecente(nonce) || !(await banco.usarNonce(env.BANCO, nonce))) return falhou();
  await banco.limparVencidos(env.BANCO);

  const codigo = await codigoJogador(steamid, env.BONDE_SALT);
  const jogadores = await jogadoresDoSite(env);
  const admins = (env.ADMINS_INICIAIS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const inicial = statusInicial({ steamid, codigo, codigosQueJogaram: new Set(jogadores.keys()), adminsIniciais: admins });
  const nome = jogadores.get(codigo) || nomeConvidado(steamid);

  let u = await banco.acharUsuario(env.BANCO, steamid);
  if (!u) {
    u = await banco.criarUsuario(env.BANCO, { steamid, codigo, nome, ...inicial });
  } else {
    const campos = { nome: jogadores.get(codigo) || u.nome };
    // Quem estava aguardando e já jogou uma partida passa a liberado; admin inicial nunca perde o admin.
    if (u.status === 'pendente' && inicial.status === 'liberado') campos.status = 'liberado';
    if (inicial.admin && u.status !== 'bloqueado') { campos.admin = true; campos.status = 'liberado'; }
    u = await banco.atualizarUsuario(env.BANCO, steamid, campos);
  }

  const id = novoIdSessao();
  await banco.gravarSessao(env.BANCO, await hashSessao(id), steamid, new Date(Date.now() + TRINTA_DIAS_MS).toISOString());
  return redirecionar(env.SITE_URL + volta, { 'Set-Cookie': cookieSessao(id) });
}

export async function rotaSair(req, env, cors) {
  if (!origemPermitida(req, env)) return json({ erro: 'origem' }, 403, cors);
  const id = lerCookie(req.headers.get('Cookie'));
  if (id) await banco.apagarSessao(env.BANCO, await hashSessao(id));
  return new Response(null, { status: 204, headers: { ...cors, 'Set-Cookie': cookieApagar() } });
}

export async function rotaEu(req, env, cors) {
  const u = await usuarioDoPedido(req, env);
  if (!u) return json({ logado: false }, 200, cors);
  return json({ logado: true, codigo: u.codigo, nome: u.nome, status: u.status, admin: u.admin }, 200, cors);
}

/**
 * SÓ EM DESENVOLVIMENTO (env.DEV === '1', definido apenas no .dev.vars): cria uma sessão para o
 * SteamID informado e volta para a página, para tirar prints locais sem passar pela Steam.
 * Em produção esta rota não existe (responde 404).
 */
export async function rotaSessaoDev(url, env) {
  if (env.DEV !== '1') return new Response('não encontrado', { status: 404 });
  const steamid = url.searchParams.get('steamid') || '';
  if (!(await banco.acharUsuario(env.BANCO, steamid))) return new Response('usuário não existe no banco local', { status: 400 });
  const id = novoIdSessao();
  await banco.gravarSessao(env.BANCO, await hashSessao(id), steamid, new Date(Date.now() + TRINTA_DIAS_MS).toISOString());
  return redirecionar(env.SITE_URL + voltaSegura(url.searchParams.get('volta')), { 'Set-Cookie': cookieSessao(id).replace('; Secure', '') });
}
