// Bonde dos Patetas: serviço "ao vivo".
//
// O servidor de CS2 manda eventos para cá:
//   POST /eventos  ← MatchZy (matchzy_remote_log_url): going_live, round_end, map_result...
//   POST /bonde    ← plugin BondeKills: cada kill e um "sinal de vida" (mapa e quem está online)
// Os dois precisam do cabeçalho X-Bonde-Chave com o segredo CHAVE_SERVIDOR.
//
// O site lê daqui (api.bondedospatetas.com.br, com o cookie de login):
//   GET /status    → público: { ao_vivo } (selo do menu)
//   GET /estado    → JSON com o estado atual        (só usuário liberado)
//   GET /ws        → WebSocket com o estado novo     (só usuário liberado)
//   /auth/entrar, /auth/retorno, /auth/sair, /eu → login com a Steam (login.js)
//   /admin/usuarios, /admin/usuario → painel de admin (admin.js)
//
// SteamIDs nunca saem daqui: cada jogador vira o mesmo código do site
// ("j" + HMAC-SHA256(BONDE_SALT, steamid)[:8]), que liga ao perfil e à foto.

import { codigoJogador } from './acesso.js';
import { corsHeaders, json, exigirLiberado, rotaEntrar, rotaRetorno, rotaSair, rotaEu, rotaSessaoDev } from './login.js';
import { rotaAdmin } from './admin.js';

const MAX_KILLFEED = 40;
const PARTIDA_INATIVA_MS = 15 * 60 * 1000; // sem eventos por 15 min: a partida é dada como encerrada
const SERVIDOR_OFFLINE_MS = 2 * 60 * 1000; // sem sinal de vida por 2 min: servidor parado

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
    }
    const stub = env.PARTIDA.get(env.PARTIDA.idFromName('bonde'));
    const rota = `${req.method} ${url.pathname}`;

    // Servidor de CS2 (MatchZy e BondeKills)
    if (rota === 'POST /eventos' || rota === 'POST /bonde') {
      if (!env.CHAVE_SERVIDOR || req.headers.get('X-Bonde-Chave') !== env.CHAVE_SERVIDOR) {
        return new Response('chave inválida', { status: 401 });
      }
      return stub.fetch(req);
    }

    // Login
    if (rota === 'GET /auth/entrar') return rotaEntrar(url, env);
    if (rota === 'GET /auth/retorno') return rotaRetorno(url, env);
    if (rota === 'POST /auth/sair') return rotaSair(req, env, cors);
    if (rota === 'GET /eu') return rotaEu(req, env, cors);
    if (rota === 'GET /dev/sessao') return rotaSessaoDev(url, env); // 404 fora do desenvolvimento

    // Painel de admin
    if (url.pathname.startsWith('/admin/')) return rotaAdmin(req, url, env, cors);

    // Ao vivo
    if (rota === 'GET /status') {
      const e = await (await stub.fetch(new Request(url.origin + '/estado'))).json();
      return json({ ao_vivo: !!(e.partida && e.partida.ativa) }, 200, cors);
    }
    if (rota === 'GET /ws' || rota === 'GET /estado') {
      const acesso = await exigirLiberado(req, env, cors);
      if (acesso.resposta) return acesso.resposta;
      if (rota === 'GET /ws') {
        if (req.headers.get('Upgrade') !== 'websocket') return new Response('use WebSocket', { status: 426 });
        return stub.fetch(req);
      }
      const r = await stub.fetch(req);
      return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    }
    return new Response('Bonde dos Patetas: ao vivo', { status: 404, headers: cors });
  },
};

function estadoVazio() {
  return {
    servidor: { online: false, mapa: null, jogadores: [], visto_em: null },
    partida: null,       // partida do MatchZy em andamento (ou a última encerrada)
    killfeed: [],
    atualizado_em: null,
  };
}

export class Partida {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.estado = null;
    this.cacheIds = new Map();
    ctx.blockConcurrencyWhile(async () => {
      this.estado = (await ctx.storage.get('estado')) || estadoVazio();
    });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      const [cliente, servidor] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(servidor);
      servidor.send(JSON.stringify(this.publico()));
      return new Response(null, { status: 101, webSocket: cliente });
    }
    if (url.pathname === '/estado') return Response.json(this.publico());

    let corpo;
    try { corpo = await req.json(); } catch { return new Response('JSON inválido', { status: 400 }); }
    if (url.pathname === '/eventos') await this.eventoMatchZy(corpo);
    else await this.eventoBonde(corpo);
    this.estado.atualizado_em = new Date().toISOString();
    await this.ctx.storage.put('estado', this.estado);
    this.transmitir();
    return new Response('ok');
  }

  // O WebSocket é só de saída; mensagens do navegador são ignoradas.
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code, 'tchau'); } catch {} }

  transmitir() {
    const msg = JSON.stringify(this.publico());
    for (const ws of this.ctx.getWebSockets()) { try { ws.send(msg); } catch {} }
  }

  /** Estado com "online" e "ativa" recalculados pelo relógio. */
  publico() {
    const e = structuredClone(this.estado);
    const agora = Date.now();
    e.servidor.online = !!e.servidor.visto_em && agora - Date.parse(e.servidor.visto_em) < SERVIDOR_OFFLINE_MS;
    if (e.partida && e.partida.ativa && agora - Date.parse(e.partida.ultimo_evento) > PARTIDA_INATIVA_MS) e.partida.ativa = false;
    e.agora = new Date(agora).toISOString();
    return e;
  }

  async codigo(steamid) {
    if (!steamid || steamid === 'BOT' || steamid === '0') return null;
    const s = String(steamid);
    if (!this.cacheIds.has(s)) this.cacheIds.set(s, await codigoJogador(s, this.env.BONDE_SALT));
    return this.cacheIds.get(s);
  }


  // ---------------------------------------------------------------- MatchZy
  async eventoMatchZy(ev) {
    const e = this.estado;
    const agora = new Date().toISOString();
    switch (ev.event) {
      case 'going_live':
        e.partida = {
          matchid: ev.matchid, mapa_numero: ev.map_number ?? 0, mapa: e.servidor.mapa, modo: e.servidor.modo || null,
          ativa: true, inicio: agora, ultimo_evento: agora, fim: null,
          round: 0, rounds: [], times: { team1: null, team2: null }, vencedor: null,
        };
        e.killfeed = [];
        break;
      case 'round_end':
      case 'map_result': {
        if (!e.partida || e.partida.matchid !== ev.matchid) {
          // Começou antes do serviço existir: monta a partida a partir do primeiro round recebido.
          e.partida = { matchid: ev.matchid, mapa_numero: ev.map_number ?? 0, mapa: e.servidor.mapa, ativa: true,
            inicio: agora, ultimo_evento: agora, fim: null, round: 0, rounds: [], times: {}, vencedor: null };
        }
        const p = e.partida;
        p.ultimo_evento = agora;
        p.times = { team1: await this.time(ev.team1), team2: await this.time(ev.team2) };
        if (ev.event === 'round_end') {
          p.round = (ev.round_number ?? p.rounds.length) + 1;
          p.rounds = p.rounds.filter((r) => r.n < p.round);
          p.rounds.push({ n: p.round, time: ev.winner?.team || null, lado: ev.winner?.side || null, motivo: ev.reason ?? null });
        } else {
          p.ativa = false;
          p.fim = agora;
          p.vencedor = ev.winner?.team || null;
          await this.dispararRobo();
        }
        break;
      }
      case 'series_end':
        if (e.partida) { e.partida.ativa = false; e.partida.fim = e.partida.fim || agora; }
        break;
      default:
        // series_start, side_picked e outros: só marcam atividade
        if (e.partida) e.partida.ultimo_evento = agora;
    }
  }

  /**
   * Fim de mapa: pede ao GitHub para rodar já o robô "Atualizar estatísticas", que lê o banco
   * e publica o site. Sem GITHUB_TOKEN configurado, não faz nada (o robô roda a cada 15 min).
   */
  async dispararRobo() {
    if (!this.env.GITHUB_TOKEN || !this.env.GITHUB_REPO) return;
    try {
      const r = await fetch(`https://api.github.com/repos/${this.env.GITHUB_REPO}/actions/workflows/atualizar-estatisticas.yml/dispatches`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'User-Agent': 'bonde-aovivo', 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main' }),
      });
      this.estado.ultimo_robo = { em: new Date().toISOString(), status: r.status };
    } catch (e) {
      this.estado.ultimo_robo = { em: new Date().toISOString(), erro: String(e).slice(0, 120) };
    }
  }

  async time(t) {
    if (!t) return null;
    const jogadores = [];
    for (const pl of t.players || []) {
      const s = pl.stats || {};
      jogadores.push({
        id: await this.codigo(pl.steamid), nome: pl.name,
        k: s.kills || 0, d: s.deaths || 0, a: s.assists || 0, dano: s.damage || 0,
        hs: s.headshot_kills || 0, rounds: s.rounds_played || 0, faca: s.knife_kills || 0,
        mk: (s['3k'] || 0) + (s['4k'] || 0) + (s['5k'] || 0),
      });
    }
    jogadores.sort((a, b) => b.k - a.k || a.d - b.d);
    return { nome: (t.name || '').replace(/^team_/, '').replace(/_/g, ' '), placar: t.score ?? 0, lado: t.side || null, jogadores };
  }

  // ---------------------------------------------------------------- BondeKills
  async eventoBonde(ev) {
    const e = this.estado;
    const agora = new Date().toISOString();
    if (ev.tipo === 'status') {
      e.servidor.visto_em = agora;
      e.servidor.mapa = ev.mapa || null;
      e.servidor.aquecimento = !!ev.aquecimento;
      // BondeKills 2.1+: modo (GameModeManager), round, placar por lado e o placar do TAB de cada jogador.
      // Nada de dinheiro, armas ou vida (anti-ghosting); "vivo" e K/M/A já aparecem no TAB do jogo.
      e.servidor.modo = ev.modo || e.servidor.modo || null;
      e.servidor.round = ev.round ?? null;
      e.servidor.placar = ev.placar ? { ct: ev.placar.ct ?? 0, t: ev.placar.t ?? 0 } : null;
      // BondeKills 2.2+: relógio do round. Com a C4 plantada só vai a fase "c4", sem contagem.
      const FASES = ['compra', 'jogando', 'c4', 'fim'];
      e.servidor.relogio = FASES.includes(ev.fase)
        ? { fase: ev.fase, inicio: ev.fase === 'jogando' ? ev.round_inicio || null : null, tempo: ev.fase === 'jogando' ? ev.round_tempo || null : null }
        : null;
      const lista = [];
      for (const j of ev.jogadores || []) {
        lista.push({
          id: await this.codigo(j.steamid), nome: j.nome, lado: lado(j.time), bot: j.steamid === 'BOT',
          k: j.k ?? null, d: j.d ?? null, a: j.a ?? null, dano: j.dano ?? null, hs: j.hs ?? null, mvp: j.mvp ?? null,
          vivo: j.vivo ?? null,
        });
      }
      e.servidor.jogadores = lista;
      const p = e.partida;
      if (p && p.ativa) {
        // O MatchZy 0.8.15 não avisa quando a partida é reiniciada (.restart), cancelada ou o modo
        // muda. Se o servidor voltou para o aquecimento ou trocou de mapa, a partida acabou sem resultado.
        const recemComecou = Date.now() - Date.parse(p.inicio) < 45000; // sinal de vida pode ter saído antes do going_live
        const trocouModo = !!(p.modo && e.servidor.modo && p.modo !== e.servidor.modo);
        const trocouMapa = !!(p.mapa && e.servidor.mapa && p.mapa !== e.servidor.mapa);
        if (trocouModo || (!recemComecou && (e.servidor.aquecimento || trocouMapa))) {
          p.ativa = false; p.cancelada = true; p.fim = agora;
        } else {
          if (!p.mapa) p.mapa = e.servidor.mapa;
          if (!p.modo) p.modo = e.servidor.modo;
        }
      }
      return;
    }
    if (ev.tipo === 'kill') {
      e.servidor.visto_em = agora;
      if (ev.mapa) e.servidor.mapa = ev.mapa;
      if (e.partida && e.partida.ativa && ev.mapa) e.partida.mapa = ev.mapa;
      const quem = async (p) => (p ? { id: await this.codigo(p.steamid), nome: p.nome, lado: lado(p.time) } : null);
      e.killfeed.unshift({
        t: ev.t || agora, round: ev.round ?? null,
        matador: await quem(ev.matador), vitima: await quem(ev.vitima), assist: await quem(ev.assist),
        arma: (ev.arma || '').toLowerCase(), hs: !!ev.hs, wallbang: !!ev.wallbang, noscope: !!ev.noscope,
        smoke: !!ev.smoke, cego: !!ev.cego,
      });
      e.killfeed.length = Math.min(e.killfeed.length, MAX_KILLFEED);
      if (e.partida && e.partida.ativa) e.partida.ultimo_evento = agora;
    }
  }
}

function lado(teamNum) {
  return teamNum === 3 || teamNum === 'ct' ? 'ct' : teamNum === 2 || teamNum === 't' ? 't' : null;
}
