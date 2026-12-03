/* =====================================================================
   bonde.js: núcleo compartilhado do site Bonde dos Patetas
   ---------------------------------------------------------------------
   Todas as páginas carregam este arquivo e depois um script próprio
   (assets/pg-*.js) que chama Bonde.pagina({ menu, render }).

   Seções:
     1. Configuração ........ números mágicos que dá para ajustar
     2. Utilidades .......... DOM, números, sorteio determinístico
     3. Datas e semanas ..... tudo no fuso do data.json (São Paulo)
     4. Preparação .......... data.json -> partidas prontas para uso
     5. Agregação ........... estatísticas por jogador, Rating Pateta, apelidos
     6. Prêmios ............. prêmios da semana, Hall da Fama, reis de mapa
     7. Manchetes ........... frases do ticker "Plantão"
     8. Componentes ......... avatar (pato ou foto), links, tabelas, linhas de resultado
     9. Esqueleto ........... cabeçalho, faixa de exemplo, ticker, migalhas, rodapé
    10. Inicialização ....... carrega o data.json e chama o render da página

   Regra de ouro: dados (nomes, times, mapas) entram SEMPRE por textContent.
   innerHTML só aparece com texto fixo escrito aqui (o logo em SVG).
   ===================================================================== */
(function () {
  'use strict';

  // ===================================================================
  // 1. Configuração
  // ===================================================================
  const CONFIG = {
    ARQUIVO_DADOS: 'data.json',
    PASTA_FOTOS: 'fotos/',          // fotos/<id>.jpg
    FUSO_PADRAO: 'America/Sao_Paulo',
    MIN_PARTIDAS_GERAL: 3,          // "Todos os tempos": destaque, prêmios de média, topo do ranking
    MIN_PARTIDAS_RECORTE: 2,        // semana, mês ou um mapa só
    MIN_PARTIDAS_PARA_PREMIAR: 2,   // semana com menos partidas não distribui prêmios
    MIN_PARTIDAS_TURISTA: 3,        // "Turista" só faz sentido em semana movimentada
    MIN_PARTIDAS_REI_MAPA: 2,       // Rei do mapa: melhor Rating com pelo menos isso no mapa
    MIN_PARTIDAS_MAPA_MALDITO: 2,
    RATING_SORTE: 1.10,             // "Sorte de Principiante" exige pelo menos esse Rating
    APERTADO_ROUNDS: 3, APERTADO_KILLS: 5,   // diferença máxima para "jogo apertado"
    ATROPELO_ROUNDS: 6, ATROPELO_KILLS: 15,  // diferença mínima para "atropelo"
    ULTIMOS_RESULTADOS: 8,
    // Serviço do site (Cloudflare Worker): login com a Steam, ao vivo e admin.
    // No teste local (127.0.0.1) usa o wrangler dev.
    API_URL: /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8787' : 'https://api.bondedospatetas.com.br',
    FORMA_PARTIDAS: 10,
  };
  const PRE = 'pre';                // chave da "semana" das partidas sem data (Pré-temporada)

  // ===================================================================
  // 2. Utilidades
  // ===================================================================
  const $ = (id) => document.getElementById(id);
  /** Cria um elemento; o texto entra por textContent. */
  function el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  }
  /** Cria um <a> com texto. */
  function link(href, cls, txt) { const a = el('a', cls, txt); a.href = href; return a; }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, txt) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) e.setAttribute(k, attrs[k]);
    if (txt != null) e.textContent = txt;
    return e;
  }
  const num = (v) => Number(v) || 0;
  const NF0 = new Intl.NumberFormat('pt-BR');
  const fInt = (v) => NF0.format(Math.round(v));
  const fDec = (v, d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);
  const fPct = (v, d = 1) => fDec(v, d) + '%';
  const fSaldo = (v) => (v > 0 ? '+' : '') + fInt(v);
  const plural = (q, um, varios) => `${fInt(q)} ${q === 1 ? um : varios}`;
  /** Maior valor de k na lista (o primeiro vence empates). */
  const melhor = (lista, k) => lista.reduce((a, b) => (b[k] > a[k] ? b : a), lista[0]);
  const pior = (lista, k) => lista.reduce((a, b) => (b[k] < a[k] ? b : a), lista[0]);
  /** Hash FNV-1a: usado para cores e para sortear piadas sempre iguais para a mesma semente. */
  function hashStr(s) {
    let h = 2166136261;
    for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const escolher = (lista, semente) => lista[hashStr(semente) % lista.length];
  const params = () => new URLSearchParams(location.search);
  /** Monta "pagina.html?a=b" com os parâmetros que tiverem valor. */
  function url(pagina, q) {
    const s = new URLSearchParams();
    for (const k in q || {}) if (q[k] != null && q[k] !== '') s.set(k, q[k]);
    const t = s.toString();
    return pagina + (t ? '?' + t : '');
  }
  const urlJogador = (id) => url('jogador', { id });
  const urlPartida = (m) => url('partida', { id: m.chave });
  const urlMapa = (mapa) => url('mapa', { m: mapa });

  // ===================================================================
  // 3. Datas e semanas
  // ===================================================================
  let FUSO = CONFIG.FUSO_PADRAO;
  const DIA = 864e5;
  const pad = (x) => String(x).padStart(2, '0');
  const DIAS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DIAS_PT = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']; // índice de getUTCDay
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  let fmtPartes = null;
  /** Ano, mês, dia, hora, minuto e dia da semana (0 = segunda) no fuso do site. */
  function partesLocais(t) {
    if (!fmtPartes) fmtPartes = new Intl.DateTimeFormat('en-US', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' });
    const o = {};
    for (const p of fmtPartes.formatToParts(new Date(t))) o[p.type] = p.value;
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, wd: DIAS_EN.indexOf(o.weekday) };
  }
  const chaveUTC = (t) => new Date(t).toISOString().slice(0, 10);
  const somaDias = (chave, n) => chaveUTC(Date.parse(chave + 'T00:00:00Z') + n * DIA);
  /** "AAAA-MM-DD" do dia local. */
  function diaDe(t) { const p = partesLocais(t); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; }
  /** Chave da semana = "AAAA-MM-DD" da segunda-feira local. */
  function semanaDe(t) { const p = partesLocais(t); return chaveUTC(Date.UTC(p.y, p.m - 1, p.d) - p.wd * DIA); }
  function mesDe(t) { const p = partesLocais(t); return `${p.y}-${pad(p.m)}`; }
  const ddmm = (chave) => chave.slice(8, 10) + '/' + chave.slice(5, 7);
  function intervaloSemana(chave) { return `${ddmm(chave)} a ${ddmm(somaDias(chave, 6))}`; }
  function rotuloSemana(chave, comAno) {
    if (chave === PRE) return 'Pré-temporada';
    return 'Semana de ' + intervaloSemana(chave) + (comAno ? '/' + somaDias(chave, 6).slice(0, 4) : '');
  }
  function rotuloDia(chaveDia) {
    const d = new Date(chaveDia + 'T12:00:00Z');
    return `${DIAS_PT[d.getUTCDay()]}, ${chaveDia.slice(8, 10)}/${chaveDia.slice(5, 7)}/${chaveDia.slice(0, 4)}`;
  }
  function rotuloMes(chaveMes) { return MESES[+chaveMes.slice(5, 7) - 1] + ' de ' + chaveMes.slice(0, 4); }
  function fmtData(t) { const p = partesLocais(t); return `${pad(p.d)}/${pad(p.m)}/${p.y}`; }
  function fmtHora(t) { const p = partesLocais(t); return `${pad(p.h)}h${pad(p.mi)}`; }
  function fmtDataHora(t) { const p = partesLocais(t); return `${pad(p.d)}/${pad(p.m)}/${p.y} às ${pad(p.h)}:${pad(p.mi)}`; }
  function fmtCurto(t) { const p = partesLocais(t); return `${pad(p.d)}/${pad(p.m)}`; }
  /** "de_dust2" -> "Dust2". */
  const nomeMapa = (m) => (m ? m.replace(/^(de|cs|ar|dz|aim|awp|fy)_/i, '').replace(/_/g, ' ').replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : null);
  /** Cor de "capa" fixa por mapa (sem imagens externas). */
  const CAPAS = { de_dust2: '#7a5a2e', de_mirage: '#6b4a3a', de_inferno: '#6e3426', de_ancient: '#2f5a44', de_nuke: '#2f4d6b', de_anubis: '#6b5d2e', de_train: '#4a4f58', de_overpass: '#3d5a5a', de_vertigo: '#4a3f6b' };
  const corCapa = (mapa) => CAPAS[mapa] || ['#4a3f6b', '#2f4d6b', '#6b4a3a', '#2f5a44'][hashStr(mapa) % 4];

  // ===================================================================
  // 4. Preparação das partidas
  // ===================================================================
  /** Rating Pateta: fórmula inventada pelo Bonde (ver glossário em estatisticas.html). */
  const calcRating = (kd, danoP, hsPct, entryP) => 0.40 * kd + 0.30 * (danoP / 1700) + 0.15 * (hsPct / 45) + 0.15 * (entryP / 2.5);
  const classeRating = (r) => (r >= 1.10 ? 'hi' : r < 0.90 ? 'lo' : 'md');
  const CAMPOS = ['kills', 'deaths', 'assists', 'damage', 'head_shot_kills', 'entry_wins', 'entry_count', 'v1_wins', 'v1_count', 'v2_wins', 'v2_count', 'enemy3ks', 'enemy4ks', 'enemy5ks', 'enemies_flashed', 'shots_fired_total', 'shots_on_target_total', 'flash_count', 'flash_successes', 'utility_damage'];
  /** Campos do plugin BondeKills (só existem nas partidas com com_armas). */
  const CAMPOS_ARMAS = ['facadas', 'zeus', 'morreu_faca', 'morreu_zeus', 'wallbangs', 'noscopes', 'kills_smoke', 'kills_cego', 'tks'];
  const NOMES_ARMA = { knife: 'Faca', taser: 'Zeus', ak47: 'AK-47', m4a1: 'M4A4', m4a1_silencer: 'M4A1-S', awp: 'AWP', ssg08: 'Scout', deagle: 'Deagle', glock: 'Glock', usp_silencer: 'USP-S', hkp2000: 'P2000', p250: 'P250', tec9: 'Tec-9', fiveseven: 'Five-SeveN', cz75a: 'CZ75', elite: 'Dual Berettas', revolver: 'R8', galilar: 'Galil', famas: 'FAMAS', sg556: 'SG 553', aug: 'AUG', mac10: 'MAC-10', mp9: 'MP9', mp7: 'MP7', mp5sd: 'MP5-SD', ump45: 'UMP-45', p90: 'P90', bizon: 'Bizon', nova: 'Nova', xm1014: 'XM1014', mag7: 'MAG-7', sawedoff: 'Sawed-Off', m249: 'M249', negev: 'Negev', g3sg1: 'G3SG1', scar20: 'SCAR-20', hegrenade: 'Granada', inferno: 'Molotov', molotov: 'Molotov', incgrenade: 'Incendiária', flashbang: 'Flash na cara', smokegrenade: 'Smoke na cara', decoy: 'Decoy', world: 'Gravidade', planted_c4: 'C4' };
  const nomeArma = (a) => NOMES_ARMA[a] || a.replace(/_/g, ' ').toUpperCase();

  /** Recebe um item de data.json.partidas (um mapa jogado) e devolve a partida pronta. */
  function prepararPartida(p) {
    const temPlacar = p.placar1 != null && p.placar2 != null;
    const rounds = temPlacar ? num(p.placar1) + num(p.placar2) : null;
    const js = (p.jogadores || []).filter((j) => j.time !== 'Spectator').map((j) => {
      const r = { id: String(j.id), nome: String(j.nome), time: String(j.time || ''), lado: j.lado };
      for (const c of CAMPOS) r[c] = num(j[c]);
      for (const c of CAMPOS_ARMAS) r[c] = num(j[c]);
      r.armas = p.com_armas && j.armas ? j.armas : null;
      r.kd = r.kills / Math.max(r.deaths, 1);
      r.hs_pct = r.kills ? 100 * r.head_shot_kills / r.kills : 0;
      r.multikills = r.enemy3ks + r.enemy4ks + r.enemy5ks;
      r.adr = rounds ? r.damage / rounds : null;
      r.rating = calcRating(r.kd, r.damage, r.hs_pct, r.entry_wins);
      return r;
    });
    const porKills = (a, b) => b.kills - a.kills || b.damage - a.damage;
    const times = [1, 2].map((lado) => {
      const lista = js.filter((j) => j.lado === lado).sort(porKills);
      const nome = String((lado === 1 ? p.time1 : p.time2) || (lista[0] && lista[0].time) || `Time ${lado}`);
      return { lado, nome, js: lista, kills: lista.reduce((s, j) => s + j.kills, 0) };
    });
    const semLado = js.filter((j) => j.lado !== 1 && j.lado !== 2).sort(porKills);
    if (semLado.length) times.push({ lado: 0, nome: 'Sem time', js: semLado, kills: semLado.reduce((s, j) => s + j.kills, 0) });
    const placar = temPlacar ? [num(p.placar1), num(p.placar2)] : [times[0].kills, times[1].kills];
    let vence = 0; // 1, 2 ou 0 (empate / desconhecido)
    if (p.vencedor && p.vencedor === times[0].nome) vence = 1;
    else if (p.vencedor && p.vencedor === times[1].nome) vence = 2;
    else if (placar[0] !== placar[1]) vence = placar[0] > placar[1] ? 1 : 2;
    const t = p.inicio ? Date.parse(p.inicio) : NaN;
    const tFim = p.fim ? Date.parse(p.fim) : NaN;
    const temData = !Number.isNaN(t);
    const m = {
      matchid: num(p.matchid), mapnumber: num(p.mapnumber), mapa: p.mapa || null,
      chave: p.mapnumber ? `${p.matchid}-${p.mapnumber}` : String(p.matchid),
      js, times, temPlacar, placar, rounds, vence, comArmas: !!p.com_armas,
      t: temData ? t : null,
      duracao: temData && !Number.isNaN(tFim) && tFim > t ? Math.round((tFim - t) / 60000) : null,
      semana: temData ? semanaDe(t) : PRE,
      dia: temData ? diaDe(t) : null,
      mes: temData ? mesDe(t) : null,
    };
    m.rotulo = '#' + m.chave;
    m.dif = Math.abs(placar[0] - placar[1]);
    m.apertado = m.vence !== 0 && m.dif <= (temPlacar ? CONFIG.APERTADO_ROUNDS : CONFIG.APERTADO_KILLS);
    m.atropelo = m.dif >= (temPlacar ? CONFIG.ATROPELO_ROUNDS : CONFIG.ATROPELO_KILLS);
    for (const tm of times) for (const j of tm.js) { j.grupo = tm; j.m = m; j.venceu = vence ? j.lado === vence : null; }
    // Quem esfaqueou quem (só partidas com o plugin; códigos que não estão na partida ficam de fora)
    const porId = new Map(js.map((j) => [j.id, j]));
    m.facadas = (Array.isArray(p.facadas_lista) ? p.facadas_lista : [])
      .map((f) => ({ matador: porId.get(String(f.matador)), vitima: porId.get(String(f.vitima)), round: num(f.round) }))
      .filter((f) => f.matador && f.vitima);
    return m;
  }
  /** Mais recente primeiro; sem data vai para o fim. */
  const ordemPartidas = (a, b) => (b.t ?? -Infinity) - (a.t ?? -Infinity) || b.matchid - a.matchid || b.mapnumber - a.mapnumber;
  /** Nome do lado vencedor/perdedor e placar na ordem "vencedor x perdedor". */
  function ladosPorResultado(m) {
    const [a, b] = m.times;
    return m.vence === 2 ? { v: b, p: a, pv: m.placar[1], pp: m.placar[0] } : { v: a, p: b, pv: m.placar[0], pp: m.placar[1] };
  }
  /** Melhor jogador de uma lista de linhas por um campo (desempate: rating). */
  const topo = (linhas, k) => linhas.reduce((x, y) => (y[k] > x[k] || (y[k] === x[k] && y.rating > x.rating) ? y : x), linhas[0]);

  // ===================================================================
  // 5. Agregação por jogador
  // ===================================================================
  /**
   * Soma as linhas de cada jogador nas partidas dadas e calcula as médias.
   * apelidos (opcional): Map id -> apelido de todos os tempos.
   * Devolve lista ordenada por kills.
   */
  function agregar(partidas, apelidos) {
    const porJogador = new Map();
    for (const m of partidas) {
      const ordem = (m.t ?? -1e15) + m.matchid * 1e-3;
      for (const r of m.js) {
        let p = porJogador.get(r.id);
        if (!p) {
          p = { id: r.id, nome: r.nome, _ordem: -Infinity, partidas: 0, kills: 0, deaths: 0, assists: 0, dano: 0, hs: 0, entry_wins: 0, entry_count: 0,
            v1_wins: 0, v1_count: 0, v2_wins: 0, v2_count: 0, partidas_armas: 0, armas: {}, facadas: 0, zeus: 0, morreu_faca: 0, morreu_zeus: 0, wallbangs: 0, noscopes: 0, kills_smoke: 0, kills_cego: 0, tks: 0, multikills: 0, aces: 0, flash: 0, flashes: 0, flashes_ok: 0, dano_granada: 0, tiros: 0, acertos: 0, vitorias: 0, derrotas: 0, rounds: 0, dano_r: 0, primeira: null, ultima: null };
          porJogador.set(r.id, p);
        }
        if (ordem > p._ordem) { p._ordem = ordem; p.nome = r.nome; }
        p.partidas++; p.kills += r.kills; p.deaths += r.deaths; p.assists += r.assists; p.dano += r.damage; p.hs += r.head_shot_kills;
        p.entry_wins += r.entry_wins; p.entry_count += r.entry_count; p.v1_wins += r.v1_wins; p.v1_count += r.v1_count; p.v2_wins += r.v2_wins; p.v2_count += r.v2_count;
        if (r.armas) { p.partidas_armas++; for (const [a, q] of Object.entries(r.armas)) p.armas[a] = (p.armas[a] || 0) + q; }
        for (const c of CAMPOS_ARMAS) p[c] += r[c];
        p.multikills += r.multikills; p.aces += r.enemy5ks; p.flash += r.enemies_flashed; p.tiros += r.shots_fired_total;
        p.flashes += r.flash_count; p.flashes_ok += r.flash_successes; p.dano_granada += r.utility_damage; p.acertos += r.shots_on_target_total;
        if (r.venceu === true) p.vitorias++; else if (r.venceu === false) p.derrotas++;
        if (m.rounds) { p.rounds += m.rounds; p.dano_r += r.damage; }
        if (m.t != null) { if (p.primeira == null || m.t < p.primeira) p.primeira = m.t; if (p.ultima == null || m.t > p.ultima) p.ultima = m.t; }
      }
    }
    return [...porJogador.values()].map((p) => {
      const kd = p.kills / Math.max(p.deaths, 1);
      const hs_pct = p.kills ? 100 * p.hs / p.kills : 0;
      const dano_partida = p.dano / p.partidas;
      return Object.assign(p, {
        kd, hs_pct, dano_partida,
        saldo: p.kills - p.deaths,
        precisao: p.tiros ? 100 * p.acertos / p.tiros : 0,
        adr: p.rounds ? p.dano_r / p.rounds : null,
        aproveitamento: p.vitorias + p.derrotas ? 100 * p.vitorias / (p.vitorias + p.derrotas) : null,
        entry_pct: p.entry_count ? 100 * p.entry_wins / p.entry_count : null,
        rating: calcRating(kd, dano_partida, hs_pct, p.entry_wins / p.partidas),
        apelido: (apelidos && apelidos.get(p.id)) || '',
      });
    }).sort((a, b) => b.kills - a.kills);
  }

  /** Apelido automático pelo perfil de todos os tempos (primeira regra que bater). */
  const REGRAS_APELIDO = [
    [(p) => p.partidas < 2, 'Participação Especial'],
    [(p) => p.hs_pct >= 55, 'Cabeça de Ímã'],
    [(p) => p.kd >= 1.25, 'Exterminador do Lobby'],
    [(p) => p.entry_wins / p.partidas >= 2.5, 'Abre-Porta Oficial'],
    [(p) => p.flash / p.partidas >= 6, 'Fiscal da Ótica'],
    [(p) => p.assists / p.partidas >= 6, 'Garçom de Frag'],
    [(p) => p.dano_partida >= 2000, 'Trator de Dano'],
    [(p) => p.precisao < 16, 'Spray e Reza'],
    [(p) => p.kd < 0.6, 'Turista de Respawn'],
    [(p) => p.kd < 0.9, 'Escudo Humano'],
    [() => true, 'Operário Padrão'],
  ];
  const calcularApelidos = (ranking) => new Map(ranking.map((p) => [p.id, REGRAS_APELIDO.find(([teste]) => teste(p))[1]]));

  /**
   * Ordena um ranking. Quem tem menos de minP partidas vai para o fim
   * (se abaixoNoFim), e dentro de cada grupo vale a coluna escolhida.
   */
  function ordenarRanking(lista, k, dir, minP, abaixoNoFim = true) {
    const abaixo = (p) => (abaixoNoFim && p.partidas < minP ? 1 : 0);
    const val = (p) => (p[k] == null ? -Infinity : p[k]);
    return [...lista].sort((a, b) => abaixo(a) - abaixo(b)
      || (k === 'nome' ? dir * a.nome.localeCompare(b.nome, 'pt-BR') : dir * (val(a) - val(b)))
      || b.rating - a.rating);
  }

  // ===================================================================
  // 6. Prêmios
  // ===================================================================
  /*
   * Cada prêmio tem: chave, ícone, título, ruim (troféu "de zoeira", em vermelho),
   * a regra (texto do regulamento), calc(ctx) e uma lista de piadas.
   * ctx = { ranking, fixos (quem atingiu o mínimo), ps (partidas), minP, usados (ids já premiados por exclusão) }
   * calc devolve { p, valor, m? } ou null quando o prêmio não sai.
   * A piada é sorteada pela semana: sempre a mesma para a mesma semana.
   */
  const PREMIOS = [
    { chave: 'pato', icone: '★', titulo: 'Pateta da Semana', regra: 'Maior Rating Pateta, entre quem atingiu o mínimo de partidas.',
      calc: (c) => (c.fixos.length ? ((p) => ({ p, valor: `Rating ${fDec(p.rating, 2)}` }))(melhor(c.fixos, 'rating')) : null),
      piadas: ['Melhor Rating da semana. A quebrada inteira bate palma.', 'Ganhou o boné de aba reta e a inveja do servidor.', 'Rating tão alto que os outros patetas pediram autógrafo.', 'Hyuck! Carregou o time enquanto o resto se perdia no mid.'] },
    { chave: 'lanterna', icone: '☾', titulo: 'Lanterna de Ouro', ruim: true, regra: 'Menor Rating Pateta entre quem atingiu o mínimo de partidas.',
      calc: (c) => (c.fixos.length >= 2 ? ((p) => ({ p, valor: `Rating ${fDec(p.rating, 2)}` }))(pior(c.fixos, 'rating')) : null),
      piadas: ['Alguém tem que iluminar o fim da tabela.', 'Segurou a lanterna pra galera achar o caminho de volta.', 'Último lugar com dignidade: pelo menos apareceu pra jogar.', 'A tabela também tem chão, e ele está cuidando dele.'] },
    { chave: 'alface', icone: '✋', titulo: 'Mão de Alface', ruim: true, regra: 'Pior precisão (tiros que acertaram alguém) entre quem atingiu o mínimo.',
      calc: (c) => { const l = c.fixos.filter((p) => p.tiros > 0); return l.length >= 2 ? ((p) => ({ p, valor: `${fPct(p.precisao)} de precisão` }))(pior(l, 'precisao')) : null; },
      piadas: ['O resto dos tiros foi decorar a parede.', 'A parede do bomb A pediu medida protetiva.', 'Spray artístico: muita tinta, pouco alvo.', 'Munição não falta. Mira, às vezes.'] },
    { chave: 'ima', icone: '◎', titulo: 'Cabeça de Ímã', regra: 'Maior porcentagem de kills com headshot, entre quem atingiu o mínimo.',
      calc: (c) => { if (!c.fixos.length) return null; const p = melhor(c.fixos, 'hs_pct'); return p.hs_pct > 0 ? { p, valor: `${fPct(p.hs_pct)} das kills de HS` } : null; },
      piadas: ['A mira só conhece um endereço.', 'Se tem cabeça, tem headshot.', 'O capacete do inimigo virou peça de decoração.', 'Cirurgião plástico de testa.'] },
    { chave: 'azarado', icone: '☂', titulo: 'Azarado', regra: 'Mais kills numa partida que o time dele perdeu.',
      calc: (c) => {
        const l = c.ps.filter((m) => m.vence).flatMap((m) => m.js.filter((j) => j.venceu === false));
        if (!l.length) return null;
        const j = topo(l, 'kills'); const p = c.ranking.find((x) => x.id === j.id);
        return { p, valor: `${j.kills} kills na derrota da partida ${j.m.rotulo}`, m: j.m };
      },
      piadas: ['Fez tudo certo e o time fez o resto.', 'Carregou o piano e o piano caiu do mesmo jeito.', 'Kills de campeão, placar de vice.', 'Jogou por cinco e perdeu por quatro.'] },
    { chave: 'sorte', icone: '✦', titulo: 'Sorte de Principiante', regra: `Melhor Rating entre quem jogou menos que o mínimo, se passar de ${fDec(CONFIG.RATING_SORTE, 2)}.`,
      calc: (c) => {
        const l = c.ranking.filter((p) => p.partidas < c.minP && p.rating >= CONFIG.RATING_SORTE);
        if (!l.length) return null; const p = melhor(l, 'rating'); c.usados.add(p.id);
        return { p, valor: `Rating ${fDec(p.rating, 2)} em ${plural(p.partidas, 'partida', 'partidas')}` };
      },
      piadas: ['Uma partida, um show e nenhuma explicação.', 'Chegou, arrebentou e saiu antes da conta.', 'Amostra pequena, confiança gigante.', 'Bateu e correu. Literalmente.'] },
    { chave: 'fominha', icone: '♛', titulo: 'Fominha', regra: 'Mais partidas jogadas (pelo menos 2).',
      calc: (c) => { if (!c.ranking.length) return null; const p = c.ranking.reduce((a, b) => (b.partidas > a.partidas || (b.partidas === a.partidas && b.kills > a.kills) ? b : a)); return p.partidas >= 2 ? { p, valor: plural(p.partidas, 'partida', 'partidas') } : null; },
      piadas: ['Não larga o servidor nem pra almoçar.', 'A cadeira já tem o formato dele.', 'Se abriu vaga, ele já está no time.', 'Morador oficial do lobby.'] },
    { chave: 'pe_quente', icone: '♨', titulo: 'Pé-Quente', regra: 'Mais vitórias (pelo menos 2).',
      calc: (c) => { if (!c.ranking.length) return null; const p = c.ranking.reduce((a, b) => (b.vitorias > a.vitorias || (b.vitorias === a.vitorias && b.rating > a.rating) ? b : a)); return p.vitorias >= 2 ? { p, valor: plural(p.vitorias, 'vitória', 'vitórias') } : null; },
      piadas: ['Time que ele entra sai sorrindo.', 'Amuleto oficial do Bonde.', 'Pé tão quente que derrete a C4.', 'Escala ele que o resto se resolve.'] },
    { chave: 'turista', icone: '✈', titulo: 'Turista', ruim: true, regra: `Jogou só uma partida numa semana com ${CONFIG.MIN_PARTIDAS_TURISTA} ou mais, e sumiu (vale a que foi mais cedo).`,
      calc: (c) => {
        if (c.ps.length < CONFIG.MIN_PARTIDAS_TURISTA) return null;
        const l = c.ranking.filter((p) => p.partidas === 1 && !c.usados.has(p.id));
        if (!l.length) return null;
        const p = l.reduce((a, b) => ((b.primeira ?? Infinity) < (a.primeira ?? Infinity) ? b : a));
        return { p, valor: p.primeira != null ? `1 partida, lá em ${fmtCurto(p.primeira)}` : '1 partida' };
      },
      piadas: ['Jogou uma, tirou foto e voltou pro hotel.', 'Apareceu, deu oi e sumiu igual sinal de wifi.', 'Visita rápida: nem deu tempo de passar o café.', 'Check-in, uma partida e check-out.'] },
    { chave: 'saco', icone: '✚', titulo: 'Saco de Pancada', ruim: true, regra: 'Mais mortes somadas.', total: 'deaths', fmt: (v) => plural(v, 'morte', 'mortes'),
      piadas: ['O respawn já chama pelo nome.', 'Morreu tanto que o kill feed pediu intervalo.', 'Doador oficial de kills do servidor.', 'Tem mais mortes que figurante de filme de ação.'] },
    { chave: 'cegos', icone: '✺', titulo: 'Fábrica de Cegos', regra: 'Mais inimigos cegados com flashbang.', total: 'flash', fmt: (v) => plural(v, 'inimigo cegado', 'inimigos cegados'),
      piadas: ['A ótica do bairro mandou flores.', 'Distribuiu mais óculos escuros que camelô na praia.', 'Inimigo dele só vê branco. E arrependimento.', 'Patrocinado pela associação de oftalmologistas.'] },
    { chave: 'abre', icone: '➤', titulo: 'Abre-Lata', regra: 'Mais duelos de abertura (primeira kill do round) vencidos.', total: 'entry_wins', fmt: (v) => plural(v, 'entry vencido', 'entries vencidos'),
      piadas: ['Entra primeiro e pergunta depois.', 'Abre o bomb como quem abre lata de sardinha.', 'Primeiro a entrar, primeiro a aparecer no replay.', 'Porta fechada pra ele é sugestão.'] },
    { chave: 'garcom', icone: '♣', titulo: 'Garçom do Servidor', regra: 'Mais assistências.', total: 'assists', fmt: (v) => plural(v, 'assistência', 'assistências'),
      piadas: ['Serve a kill e não cobra os 10%.', 'Deixa no 1 de vida e entrega de bandeja.', 'Assistência digna de estrela no guia.', 'Trabalha em silêncio, os outros ficam com a fama.'] },
    { chave: 'gelo', icone: '❄', titulo: 'Sangue de Barata', regra: 'Mais clutches 1 contra 1 vencidos.', total: 'v1_wins', fmt: (v) => plural(v, 'clutch 1v1', 'clutches 1v1'),
      piadas: ['Frieza de geladeira de bar.', '1 contra 1 e o coração nem acelerou.', 'Clutch com a calma de quem está na fila do pão.', 'O adversário tremeu. Ele nem percebeu.'] },
    { chave: 'dupla', icone: '♠', titulo: 'Dois é Pouco', regra: 'Mais clutches 1 contra 2 vencidos.', total: 'v2_wins', fmt: (v) => plural(v, 'clutch 1v2', 'clutches 1v2'),
      piadas: ['Viu dois na frente e achou que era desconto.', 'Sozinho contra dupla e ainda sobrou bala.', 'Os dois adversários ainda estão discutindo de quem foi a culpa.', 'Matemática de quebrada: 1 é maior que 2.'] },
    { chave: 'faca', icone: '†', titulo: 'Açougueiro', regra: 'Mais kills na faca.', total: 'facadas', fmt: (v) => plural(v, 'kill na faca', 'kills na faca'),
      piadas: ['Economia total: pra que arma se tem faca?', 'Corre com a faca e volta com o troféu.', 'O adversário ainda está procurando de onde veio.', 'Açougue aberto 24 horas no servidor.'] },
    { chave: 'zeus', icone: 'ϟ', titulo: 'Eletricista', regra: 'Mais kills de Zeus.', total: 'zeus', fmt: (v) => plural(v, 'kill de Zeus', 'kills de Zeus'),
      piadas: ['Conta de luz do adversário chegou alta.', 'Choque de realidade em 200 volts.', 'Não paga a Enel, paga com Zeus.', 'Gambiarra elétrica que funciona.'] },
    { chave: 'picadinho', icone: '✂', titulo: 'Picadinho', ruim: true, regra: 'Mais vezes morto na faca.', total: 'morreu_faca', fmt: (v) => plural(v, 'morte na faca', 'mortes na faca'),
      piadas: ['Virou carne moída na frente de todo mundo.', 'Morreu pra faca. Nem bala gastaram.', 'O replay dessa vai passar no domingo.', 'Ouviu os passos e achou que era amigo.'] },
    { chave: 'choque', icone: '⌁', titulo: 'Tomou Choque', ruim: true, regra: 'Mais vezes morto de Zeus.', total: 'morreu_zeus', fmt: (v) => plural(v, 'morte de Zeus', 'mortes de Zeus'),
      piadas: ['Botou o dedo na tomada.', 'Cabelo em pé até agora.', 'Fritou que nem pastel de feira.', 'Morreu de Zeus. A família foi avisada.'] },
    { chave: 'amigo', icone: '⚑', titulo: 'Fogo Amigo', ruim: true, regra: 'Mais kills em companheiro de time.', total: 'tks', fmt: (v) => plural(v, 'companheiro abatido', 'companheiros abatidos'),
      piadas: ['Com um amigo desses, quem precisa de inimigo?', 'Confundiu a camisa. De novo.', 'Trabalha infiltrado pro outro time.', 'Ajudou o time adversário sem cobrar nada.'] },
    { chave: 'rolo', icone: '⚙', titulo: 'Rolo Compressor', regra: 'Mais rounds com 3 ou mais kills.', total: 'multikills', fmt: (v) => plural(v, 'round com 3+ kills', 'rounds com 3+ kills'),
      piadas: ['Passa por cima e nem pede desculpa.', 'Multikill no café da manhã.', 'Quando ele aparece, o round acaba.', 'Asfaltou o mapa inteiro.'] },
  ];
  const PREMIO_POR_CHAVE = new Map(PREMIOS.map((d) => [d.chave, d]));

  /** Calcula os prêmios de um conjunto de partidas (uma semana). semente = chave da semana. */
  function calcularPremios(ps, semente, apelidos) {
    const ranking = agregar(ps, apelidos);
    const minP = CONFIG.MIN_PARTIDAS_RECORTE;
    const ctx = { ranking, fixos: ranking.filter((p) => p.partidas >= minP), ps, minP, usados: new Set() };
    const out = [];
    for (const d of PREMIOS) {
      let r = null;
      if (d.total) { if (ranking.length) { const p = melhor(ranking, d.total); if (p[d.total] > 0) r = { p, valor: d.fmt(p[d.total]) }; } }
      else r = d.calc(ctx);
      if (r && r.p) out.push({ chave: d.chave, icone: d.icone, titulo: d.titulo, ruim: !!d.ruim, p: r.p, valor: r.valor, m: r.m || null, piada: escolher(d.piadas, semente + '|' + d.chave) });
    }
    return out;
  }

  // ---- Raio-X da semana: quem está em cima leva o ponto paia; quem está embaixo, o ponto forte.
  // f(p) é "quanto disso" por partida (null = não se aplica a essa pessoa); txt(p) mostra o total real.
  const vezes = (n) => plural(n, 'vez', 'vezes');
  const naoZero = (v) => (v > 0 ? v : null);
  const ITENS_RAIO_X = [
    { tipo: 'paia', chave: 'first_kill', titulo: 'Abre-alas do cemitério', f: (p) => naoZero((p.entry_count - p.entry_wins) / p.partidas),
      txt: (p) => `Entregou a first kill ${vezes(p.entry_count - p.entry_wins)}`,
      piadas: ['Abre a porta e fica deitado no tapete.', 'Primeiro a entrar, primeiro a sair.', 'O time agradece a informação: tem gente ali.'] },
    { tipo: 'paia', chave: 'clutch_po', titulo: 'Clutch que virou pó', f: (p) => naoZero((p.v1_count - p.v1_wins + p.v2_count - p.v2_wins) / p.partidas),
      txt: (p) => `Perdeu ${plural(p.v1_count - p.v1_wins + p.v2_count - p.v2_wins, 'clutch', 'clutches')}`,
      piadas: ['O time já estava comemorando.', 'Sozinho no final, e sozinho continuou.', 'Tremeu na hora H.'] },
    { tipo: 'paia', chave: 'flash_festa', titulo: 'Flash de festa', f: (p) => naoZero((p.flashes - p.flashes_ok) / p.partidas),
      txt: (p) => `${plural(p.flashes - p.flashes_ok, 'flash', 'flashes')} sem cegar ninguém`,
      piadas: ['Iluminou a parede com carinho.', 'Show de luzes para ninguém.', 'O inimigo nem piscou.'] },
    { tipo: 'paia', chave: 'mira', titulo: 'Mira de estagiário', f: (p) => (p.tiros ? -p.precisao : null),
      txt: (p) => `Só ${fPct(p.precisao, 0)} dos tiros acertaram alguém`,
      piadas: ['As paredes pedem indenização.', 'Spray decorativo.', 'Munição não é de graça, viu?'] },
    { tipo: 'paia', chave: 'hs_baixo', titulo: 'Mira no pé', f: (p) => (p.kills >= 5 ? -p.hs_pct : null),
      txt: (p) => `Só ${fPct(p.hs_pct, 0)} das kills foram na cabeça`,
      piadas: ['Mata de canela.', 'Cabeça é só um detalhe.', 'Joga com a mira no chão.'] },
    { tipo: 'paia', chave: 'mortes', titulo: 'Cliente do respawn', f: (p) => naoZero(p.deaths / p.partidas),
      txt: (p) => `Morreu ${vezes(p.deaths)}`,
      piadas: ['O médico do servidor pede férias.', 'Já tem lugar cativo na tela de espectador.', 'Morre, assiste, morre de novo.'] },
    { tipo: 'paia', chave: 'picadinho', titulo: 'Picadinho', f: (p) => naoZero((p.morreu_faca + p.morreu_zeus) / p.partidas),
      txt: (p) => `Morreu ${vezes(p.morreu_faca + p.morreu_zeus)} na faca ou no Zeus`,
      piadas: ['Nem bala gastaram.', 'O replay vai passar no domingo.', 'Ouviu os passos e achou que era amigo.'] },
    { tipo: 'paia', chave: 'fogo_amigo', titulo: 'Fogo amigo', f: (p) => naoZero(p.tks / p.partidas),
      txt: (p) => `Matou ${plural(p.tks, 'companheiro', 'companheiros')} de time`,
      piadas: ['Com amigo assim, quem precisa de inimigo?', 'Confundiu a cor da camisa.', 'O time adversário agradece a ajuda.'] },
    { tipo: 'forte', chave: 'assistencias', titulo: 'Garçom do bonde', f: (p) => p.assists / p.partidas,
      txt: (p) => plural(p.assists, 'assistência', 'assistências'),
      piadas: ['Serve todo mundo e não cobra taxa.', 'Faz o trabalho sujo e deixa a kill pros outros.', 'Sem ele, ninguém fechava a conta.'] },
    { tipo: 'forte', chave: 'cegou', titulo: 'Oftalmologista do caos', f: (p) => p.flash / p.partidas,
      txt: (p) => `Cegou ${plural(p.flash, 'inimigo', 'inimigos')}`,
      piadas: ['A ótica do bairro agradece.', 'Flash na medida certa.', 'O inimigo só viu branco.'] },
    { tipo: 'forte', chave: 'granada', titulo: 'Granadeiro', f: (p) => naoZero(p.dano_granada / p.partidas),
      txt: (p) => `${fInt(p.dano_granada)} de dano de granada`,
      piadas: ['Arremesso de peso olímpico.', 'Cada HE é um presente.', 'Utilitária é com ele mesmo.'] },
    { tipo: 'forte', chave: 'entries', titulo: 'Abre-lata', f: (p) => p.entry_wins / p.partidas,
      txt: (p) => `Venceu ${plural(p.entry_wins, 'abertura', 'aberturas')} de round`,
      piadas: ['Entra na frente e volta com a kill.', 'Abre o bombsite no grito.', 'Primeiro a chegar, primeiro a pontuar.'] },
    { tipo: 'forte', chave: 'clutches', titulo: 'Sangue frio', f: (p) => naoZero((p.v1_wins + p.v2_wins) / p.partidas),
      txt: (p) => `Ganhou ${plural(p.v1_wins + p.v2_wins, 'clutch', 'clutches')}`,
      piadas: ['Sozinho e sem tremer.', 'Quando sobra pra ele, resolve.', 'Coração de geladeira.'] },
    { tipo: 'forte', chave: 'hs', titulo: 'Mira na testa', f: (p) => (p.kills >= 5 ? p.hs_pct : null),
      txt: (p) => `${fPct(p.hs_pct, 0)} das kills na cabeça`,
      piadas: ['Capacete não adianta.', 'Cada bala, uma testa.', 'Mira calibrada de fábrica.'] },
    { tipo: 'forte', chave: 'precisao', titulo: 'Atirador de elite', f: (p) => (p.tiros ? p.precisao : null),
      txt: (p) => `${fPct(p.precisao, 0)} dos tiros no alvo`,
      piadas: ['Economiza munição pro time.', 'Não erra o que mira.', 'Bala perdida não é com ele.'] },
    { tipo: 'forte', chave: 'multikills', titulo: 'Rolo compressor', f: (p) => naoZero(p.multikills / p.partidas),
      txt: (p) => plural(p.multikills, 'round com 3+ kills', 'rounds com 3+ kills'),
      piadas: ['Quando embala, não para.', 'Coleciona kills por round.', 'Passa o rodo no bombsite.'] },
    { tipo: 'forte', chave: 'dano', titulo: 'Moedor de HP', f: (p) => p.dano_partida,
      txt: (p) => `${fInt(p.dano_partida)} de dano por partida`,
      piadas: ['A farmácia fica sem curativo.', 'Ninguém sai inteiro.', 'Dano não falta.'] },
  ];

  /**
   * Raio-X das partidas de uma semana. anterior: Map id -> { paia?, forte? } com o item da semana
   * anterior, para não repetir. Devolve um cartão por jogador: { p, tipo, chave, titulo, valor, piada }.
   */
  function calcularRaioX(ps, semente, apelidos, anterior) {
    const ranking = agregar(ps, apelidos).sort((a, b) => b.rating - a.rating);
    const metade = Math.floor(ranking.length / 2);
    const valores = new Map(ITENS_RAIO_X.map((it) => [it.chave, ranking.map((p) => it.f(p)).filter((v) => v != null)]));
    return ranking.map((p, i) => {
      const tipo = i < metade ? 'paia' : 'forte';
      let cands = ITENS_RAIO_X.filter((it) => it.tipo === tipo && it.f(p) != null).map((it) => {
        const v = it.f(p); const vs = valores.get(it.chave);
        const outros = vs.length - 1;
        return { it, nota: outros > 0 ? vs.filter((x) => x < v).length / outros : 0, sorte: hashStr(`${semente}|${it.chave}|${p.id}`) };
      });
      const ant = anterior && anterior.get(p.id) && anterior.get(p.id)[tipo];
      if (ant && cands.some((c) => c.it.chave !== ant)) cands = cands.filter((c) => c.it.chave !== ant);
      if (!cands.length) return null;
      const c = cands.reduce((a, b) => (b.nota > a.nota || (b.nota === a.nota && b.sorte > a.sorte) ? b : a));
      return { p, tipo, chave: c.it.chave, titulo: c.it.titulo, valor: c.it.txt(p) + (p.partidas > 1 ? ` em ${p.partidas} partidas` : ''), piada: escolher(c.it.piadas, `${semente}|${c.it.chave}|${p.id}`) };
    }).filter(Boolean);
  }

  /** Semana do Raio-X: a atual se teve jogo; senão a mais recente com partidas. Com o Raio-X da anterior para não repetir. */
  function raioXDaSemana(M) {
    if (M._raioX) return M._raioX;
    const chaves = [...M.semanas.keys()].filter((k) => k !== PRE && k <= M.semanaAtual).sort().reverse();
    if (!chaves.length) return (M._raioX = null);
    const k = chaves[0];
    const kAnt = somaDias(k, -7);
    const anterior = new Map();
    if (M.semanas.has(kAnt)) for (const c of calcularRaioX(M.semanas.get(kAnt), kAnt, M.apelidos)) anterior.set(c.p.id, { [c.tipo]: c.chave });
    return (M._raioX = { chave: k, ps: M.semanas.get(k), cartoes: calcularRaioX(M.semanas.get(k), k, M.apelidos, anterior) });
  }

  /** Hall da Fama: semanas encerradas (e a Pré-temporada), da mais recente para a mais antiga. */
  function calcularHall(M) {
    if (M._hall) return M._hall;
    const chaves = [...M.semanas.keys()].filter((k) => k === PRE || k < M.semanaAtual)
      .sort((a, b) => (a === PRE) - (b === PRE) || (a < b ? 1 : -1));
    const semanas = []; const placar = new Map(); const porJogador = new Map();
    for (const k of chaves) {
      const ps = M.semanas.get(k);
      const premios = ps.length >= CONFIG.MIN_PARTIDAS_PARA_PREMIAR ? calcularPremios(ps, k, M.apelidos) : null;
      semanas.push({ chave: k, ps, premios });
      for (const a of premios || []) {
        let reg = placar.get(a.p.id);
        if (!reg) { reg = { id: a.p.id, nome: (M.jogadores.get(a.p.id) || a.p).nome, total: 0, bons: 0, patos: 0, por: new Map() }; placar.set(a.p.id, reg); }
        reg.total++; if (!a.ruim) reg.bons++; if (a.chave === 'pato') reg.patos++;
        const t = reg.por.get(a.chave) || { chave: a.chave, titulo: a.titulo, ruim: a.ruim, n: 0 }; t.n++; reg.por.set(a.chave, t);
        if (!porJogador.has(a.p.id)) porJogador.set(a.p.id, []);
        porJogador.get(a.p.id).push({ semana: k, premio: a });
      }
    }
    const lista = [...placar.values()].sort((a, b) => b.patos - a.patos || b.bons - a.bons || b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
    M._hall = { semanas, placar: lista, porJogador };
    return M._hall;
  }

  /**
   * Semana mostrada em "Prêmios da Semana": a atual, ou, se ela tiver menos de
   * MIN_PARTIDAS_PARA_PREMIAR partidas, o resultado final da semana anterior.
   */
  function semanaEmDestaque(M) {
    const atual = M.semanas.get(M.semanaAtual) || [];
    if (atual.length >= CONFIG.MIN_PARTIDAS_PARA_PREMIAR) return { chave: M.semanaAtual, ps: atual, final: false, premios: calcularPremios(atual, M.semanaAtual, M.apelidos), nAtual: atual.length };
    const ant = somaDias(M.semanaAtual, -7);
    const pa = M.semanas.get(ant) || [];
    if (pa.length >= CONFIG.MIN_PARTIDAS_PARA_PREMIAR) return { chave: ant, ps: pa, final: true, premios: calcularPremios(pa, ant, M.apelidos), nAtual: atual.length };
    return { chave: M.semanaAtual, ps: atual, final: false, premios: null, nAtual: atual.length };
  }

  /** Por mapa: partidas, ranking no mapa e o Rei do mapa. */
  function calcularMapas(M) {
    if (M._mapas) return M._mapas;
    const por = new Map();
    for (const m of M.partidas) if (m.mapa) { if (!por.has(m.mapa)) por.set(m.mapa, []); por.get(m.mapa).push(m); }
    const lista = [...por.entries()].map(([mapa, ps]) => {
      const ranking = agregar(ps, M.apelidos);
      const elegiveis = ranking.filter((p) => p.partidas >= CONFIG.MIN_PARTIDAS_REI_MAPA);
      const decididas = ps.filter((m) => m.vence);
      const comPlacar = decididas.filter((m) => m.temPlacar);
      const media = (f) => (comPlacar.length ? comPlacar.reduce((s, m) => s + f(m), 0) / comPlacar.length : null);
      return {
        mapa, nome: nomeMapa(mapa), ps, ranking,
        rei: elegiveis.length ? melhor(elegiveis, 'rating') : null,
        mediaV: media((m) => Math.max(...m.placar)), mediaP: media((m) => Math.min(...m.placar)),
        pctApertado: decididas.length ? 100 * decididas.filter((m) => m.apertado).length / decididas.length : null,
      };
    }).sort((a, b) => b.ps.length - a.ps.length || a.nome.localeCompare(b.nome, 'pt-BR'));
    M._mapas = lista;
    return lista;
  }
  /** Mapas em que o jogador é o Rei. */
  const reinados = (M, id) => calcularMapas(M).filter((x) => x.rei && x.rei.id === id);

  // ===================================================================
  // 7. Manchetes (ticker)
  // ===================================================================
  /** Manchete principal de uma partida: [destaque, resto]. Sempre baseada nos números. */
  function manchetePartida(m) {
    if (!m.js.length) return null;
    const craque = topo(m.js, 'kills');
    const { v, p, pv, pp } = ladosPorResultado(m);
    const unid = m.temPlacar ? '' : ' em kills';
    const naMapa = m.mapa ? ` na ${nomeMapa(m.mapa)}` : '';
    const ace = m.js.find((j) => j.enemy5ks > 0);
    if (m.vence && craque.venceu === false) return [`URGENTE: ${craque.nome} faz ${craque.kills} kills e mesmo assim perde`, m.temPlacar ? ` por ${pp} x ${pv}${naMapa}` : ` no somatório (${pp} x ${pv})`];
    if (ace) return [`ACE! ${ace.nome} limpa um round inteiro sozinho`, `${naMapa} e ${v.nome} vence por ${pv} x ${pp}${unid}`];
    if (m.vence && m.apertado) return [`Final de unha${naMapa}:`, ` ${v.nome} ${pv} x ${pp} ${p.nome}${unid}`];
    if (m.vence && m.atropelo) return [`Atropelo${naMapa}:`, ` ${v.nome} passa o rodo em ${p.nome} com ${pv} x ${pp}${unid}`];
    if (m.vence) return [`${craque.nome} carrega com ${craque.kills} kills`, ` e ${v.nome} bate ${p.nome} por ${pv} x ${pp}${unid}${naMapa}`];
    return [`Empate técnico${naMapa}:`, ` ${m.placar[0]} x ${m.placar[1]}${unid}, e ninguém sai contente`];
  }

  const PIADAS_FACADA = [
    'O replay vai passar no domingo.',
    'Nem bala gastaram.',
    'Ouviu os passos e achou que era amigo.',
    'A família pede privacidade neste momento difícil.',
    'Morreu olhando pro lado errado, de novo.',
    'Virou churrasco de domingo.',
    'Print já está no grupo.',
  ];
  const PIADAS_PICADINHO = [
    'o açougue já tem até cartão fidelidade com o nome dele',
    'o bonde pede que ele ande de costas pra parede',
    'faca nele é promoção relâmpago',
    'nem o Zé do Caixão apanha tanto de faca',
  ];

  /**
   * Texto do relógio do round no Ao vivo (BondeKills 2.2+). agoraMs já vem corrigido pela
   * diferença entre o relógio de quem vê e o do serviço. Com a C4 plantada não há contagem.
   */
  function textoRelogio(r, agoraMs) {
    if (!r) return '';
    if (r.fase === 'compra') return 'Compra';
    if (r.fase === 'c4') return 'C4 plantada';
    if (r.fase === 'fim') return 'Fim do round';
    if (r.fase !== 'jogando' || !r.inicio || !r.tempo) return '';
    const resta = Math.max(0, Math.ceil(r.tempo - (agoraMs - Date.parse(r.inicio)) / 1000));
    return `${Math.floor(resta / 60)}:${String(resta % 60).padStart(2, '0')}`;
  }

  /** Manchetes do Plantão: partidas recentes + recordes e prêmios. Cada item: { forte, resto, href }. */
  function manchetes(M) {
    const out = [];
    const add = (forte, resto, href) => out.push({ forte, resto, href });
    const destaque = semanaEmDestaque(M);
    const pato = destaque.premios && destaque.premios.find((a) => a.chave === 'pato');
    if (pato) add(`${pato.p.nome} é o Pateta da Semana`, ` (${intervaloSemana(destaque.chave)}) com Rating ${fDec(pato.p.rating, 2)}`, urlJogador(pato.p.id));
    for (const m of M.partidas.slice(0, 6)) { const h = manchetePartida(m); if (h) add(h[0], h[1], urlPartida(m)); }
    for (const m of M.partidas.slice(0, 6)) {
      for (const f of m.facadas) {
        const naMapa = m.mapa ? ` na ${nomeMapa(m.mapa)}` : '';
        add(`URGENTE: ${f.matador.nome} passa a faca em ${f.vitima.nome}`, `${naMapa}, round ${f.round}. ${escolher(PIADAS_FACADA, m.chave + f.round + f.vitima.id)}`, urlPartida(m));
      }
    }
    const r = M.ranking;
    const linhas = M.partidas.flatMap((m) => m.js);
    if (linhas.length) {
      const rec = topo(linhas, 'kills');
      add(`Recorde: ${rec.nome} faz ${rec.kills} kills numa partida só`, ` (${rec.m.rotulo}) e pede música no Fantástico`, urlPartida(rec.m));
      const dr = topo(linhas, 'damage');
      add(`${dr.nome} causa ${fInt(dr.damage)} de dano na partida ${dr.m.rotulo}`, ', e a farmácia do servidor fica sem curativo', urlPartida(dr.m));
    }
    for (const x of calcularMapas(M)) if (x.rei) add(`👑 ${x.rei.nome} reina na ${x.nome}`, ` com Rating ${fDec(x.rei.rating, 2)} em ${plural(x.rei.partidas, 'partida', 'partidas')}`, urlMapa(x.mapa));
    if (r.length) {
      const picado = melhor(r, 'morreu_faca');
      if (picado.morreu_faca) add(`${picado.nome} já virou picadinho ${plural(picado.morreu_faca, 'vez', 'vezes')}`, `: ${escolher(PIADAS_PICADINHO, picado.id + picado.morreu_faca)}`, urlJogador(picado.id));
      const choque = melhor(r, 'morreu_zeus');
      if (choque.morreu_zeus) add(`${choque.nome} já tomou ${plural(choque.morreu_zeus, 'choque', 'choques')} de Zeus`, ' e agora atende pelo nome de Pikachu', urlJogador(choque.id));
      const saco = melhor(r, 'deaths'); if (saco.deaths) add(`${saco.nome} morre ${saco.deaths} vezes`, ' e o médico do servidor pede férias', urlJogador(saco.id));
      const cego = melhor(r, 'flash'); if (cego.flash) add(`${cego.nome} cega ${cego.flash} inimigos`, ' e a ótica do bairro bate recorde de vendas', urlJogador(cego.id));
      const fixos = r.filter((p) => p.partidas >= CONFIG.MIN_PARTIDAS_GERAL && p.tiros > 0);
      if (fixos.length >= 2) { const alf = pior(fixos, 'precisao'); add(`Investigação: só ${fPct(alf.precisao)} dos tiros de ${alf.nome} acertam alguém`, '; paredes pedem indenização', urlJogador(alf.id)); }
    }
    const tiros = r.reduce((s, p) => s + p.tiros, 0), acertos = r.reduce((s, p) => s + p.acertos, 0);
    if (tiros) add(`Servidor já disparou ${fInt(tiros)} tiros`, ` e só ${fPct(100 * acertos / tiros)} acertaram alguém`, 'estatisticas');
    if (!out.length) add('Plantão sem notícia', ': os patetas foram dormir cedo');
    return out;
  }

  // ===================================================================
  // 8. Componentes de interface
  // ===================================================================
  const CORES_AVATAR = ['#F2B11B', '#FF9A5C', '#6FD3C3', '#A991FF', '#FF8FB5', '#8FD16A', '#7FB2FF', '#E6CFA3'];
  function iniciais(nome) {
    const partes = String(nome).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const s = partes.length >= 2 ? partes[0][0] + partes[1][0] : (partes[0] || '?').slice(0, 2);
    return s.toUpperCase();
  }

  /* Fotos: uma única tentativa por jogador. Se fotos/<id>.jpg carregar, todos os
     avatares daquele id na página ganham a foto por cima do pato. Se não existir,
     nada muda (o navegador pode registrar o 404 no console; o layout não quebra). */
  const FOTOS = new Map(); // id -> { estado: 'carregando' | 'ok' | 'falhou', caixas: [] }
  function aplicarFoto(caixa, id) {
    if (caixa.querySelector('.av-foto')) return;
    const img = el('img', 'av-foto'); img.alt = ''; img.decoding = 'async';
    img.src = CONFIG.PASTA_FOTOS + encodeURIComponent(id) + '.jpg';
    caixa.append(img);
  }
  function registrarFoto(id, caixa) {
    let f = FOTOS.get(id);
    if (!f) {
      f = { estado: 'carregando', caixas: [] }; FOTOS.set(id, f);
      const teste = new Image();
      teste.addEventListener('load', () => { f.estado = 'ok'; for (const c of f.caixas) aplicarFoto(c, id); f.caixas = []; });
      teste.addEventListener('error', () => { f.estado = 'falhou'; f.caixas = []; });
      teste.src = CONFIG.PASTA_FOTOS + encodeURIComponent(id) + '.jpg';
    }
    if (f.estado === 'ok') aplicarFoto(caixa, id);
    else if (f.estado === 'carregando') f.caixas.push(caixa);
  }

  /**
   * Avatar de jogador: o mascote do Bonde (imagem) com as iniciais, na cor fixa do id.
   * tam: 'sm' (só iniciais), 'md', 'lg', 'xl' (ocupa a largura da figurinha).
   * semFoto: não tenta fotos/<id>.jpg (usado para times sem "capitão").
   */
  /** Mascote do Bonde (o Pateta de quebrada da camisa), em PNG com fundo transparente. */
  const MASCOTE_IMG = 'assets/mascote.png?v=202612031602';

  function avatar(j, tam = 'sm', semFoto = false) {
    const caixa = el('span', 'av av-' + tam);
    caixa.setAttribute('aria-hidden', 'true');
    caixa.style.setProperty('--cor', CORES_AVATAR[hashStr(j.id || j.nome) % CORES_AVATAR.length]);
    // a figurinha grande (xl) é vertical, 4:5, como as fotos dos jogadores
    const s = svgEl('svg', { viewBox: tam === 'xl' ? '0 0 40 50' : '0 0 40 40', focusable: 'false' });
    if (tam === 'sm') {
      s.append(svgEl('text', { class: 'av-ini', x: 20, y: 27, 'text-anchor': 'middle' }, iniciais(j.nome)));
    } else {
      // mascote do Bonde no canto de baixo, sob as iniciais
      const pos = tam === 'xl' ? { x: 4, y: 14, width: 36, height: 37 } : { x: 14, y: 12, width: 26, height: 29 };
      s.append(svgEl('image', Object.assign({ class: 'av-mascote', href: MASCOTE_IMG, preserveAspectRatio: 'xMidYMax meet' }, pos)));
      s.append(svgEl('text', { class: 'av-ini', x: 3, y: 13 }, iniciais(j.nome)));
    }
    caixa.append(s);
    if (!semFoto && j.id) registrarFoto(j.id, caixa);
    return caixa;
  }

  /** Rotação fixa por id, de -2° a 2°, para as figurinhas não ficarem todas retas. */
  const rotDe = (id) => ((hashStr('rot|' + id) % 9) - 4) * 0.5;
  /** Figurinha: borda branca grossa, sombra chapada e rotação fixa. tag 'a' vira link. */
  function figurinha(tag, cls, id) {
    const f = el(tag, 'fig' + (cls ? ' ' + cls : ''));
    f.style.setProperty('--rot', rotDe(id) + 'deg');
    return f;
  }
  /**
   * Figurinha holográfica: brilho iridescente parado; com ponteiro (e sem
   * "reduzir movimento"), o brilho segue o mouse com um tilt 3D sutil.
   */
  function ativarHolo(f) {
    f.classList.add('holo');
    if (!window.matchMedia || !matchMedia('(prefers-reduced-motion: no-preference) and (hover: hover)').matches) return;
    f.addEventListener('pointermove', (e) => {
      const r = f.getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      f.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
      f.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      f.style.setProperty('--ry', ((x - 0.5) * 14).toFixed(2) + 'deg');
      f.style.setProperty('--rx', ((0.5 - y) * 14).toFixed(2) + 'deg');
      f.classList.add('ativo');
    });
    f.addEventListener('pointerleave', () => {
      f.classList.remove('ativo');
      for (const k of ['--mx', '--my', '--rx', '--ry']) f.style.removeProperty(k);
    });
  }

  /** Link para o perfil: avatar + nome (+ apelido). */
  function linkJogador(j, opts = {}) {
    const a = link(urlJogador(j.id), 'pl');
    const txt = el('span');
    txt.append(el('span', 'nm', j.nome));
    if (opts.apelido && j.apelido) txt.append(el('span', 'ap', j.apelido));
    a.append(avatar(j, opts.tam || 'sm'), txt);
    return a;
  }
  /** Avatar do time: usa o jogador com o mesmo nome do time (o "capitão"), senão o pato genérico. */
  function avatarTime(t, tam = 'sm') {
    const dono = t.js.find((j) => j.nome === t.nome);
    return dono ? avatar(dono, tam) : avatar({ id: 'time:' + t.nome, nome: t.nome }, tam, true);
  }
  const chip = (r) => el('span', 'chip ' + classeRating(r), fDec(r, 2));
  /** Ícone redondo de um prêmio (vermelho nos troféus de zoeira). */
  function medalha(a) { const m = el('span', 'icone' + (a.ruim ? ' ruim' : ''), a.icone); m.setAttribute('aria-hidden', 'true'); return m; }
  function vazio(titulo, texto, extra) { const d = el('div', 'vazio'); d.append(el('b', null, titulo), el('span', null, texto)); if (extra) d.append(extra); return d; }
  let contadorCaixas = 0;
  /**
   * Seção com título e régua fina (sem caixa em volta). Devolve a <section>;
   * o conteúdo vai depois do cabeçalho. opts: { id, cls, hcls }.
   */
  function caixa(titulo, sub, opts = {}) {
    const s = el('section', 'secao' + (opts.cls ? ' ' + opts.cls : ''));
    if (opts.id) s.id = opts.id;
    const h = el('div', 'secao-h' + (opts.hcls ? ' ' + opts.hcls : '')); const h2 = el('h2', null, titulo);
    h2.id = 'cx-' + (++contadorCaixas); s.setAttribute('aria-labelledby', h2.id);
    h.append(h2);
    if (sub) h.append(typeof sub === 'string' ? el('span', 'sub', sub) : sub);
    s.append(h);
    return s;
  }
  /** Placar compacto (linha de partida). Perdedor em cinza. */
  function placarEl(m) {
    const sc = el('span', 'sc' + (m.temPlacar ? '' : ' kills'));
    const cls = (lado) => (m.vence && m.vence !== lado ? 'l' : '');
    sc.append(el('span', cls(1), String(m.placar[0])), el('span', 'x', ':'), el('span', cls(2), String(m.placar[1])));
    return sc;
  }
  /** Barra de rounds: N marcadores azuis (time 1, CT) e N dourados (time 2, TR). Sem placar, null. */
  function pips(m, grande) {
    if (!m.temPlacar) return null;
    const d = el('span', 'pips' + (grande ? ' grande' : ''));
    d.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < m.placar[0]; i++) d.append(el('i', 'p1'));
    d.append(el('i', 'meio'));
    for (let i = 0; i < m.placar[1]; i++) d.append(el('i', 'p2'));
    return d;
  }
  /** Linha de partida (link): time 1 (CT) · placar · time 2 (TR), mapa e data; pips embaixo. */
  function linhaResultado(m, opts = {}) {
    const a = link(urlPartida(m), 'rrow');
    const [t1, t2] = m.times;
    const lado = (t, cls, n) => {
      const w = el('span', 'tm ' + cls + (m.vence && m.vence !== n ? ' perde' : ''));
      const nome = el('span', 't', t.nome); const barra = el('i', 'lado');
      if (cls === 'a') w.append(nome, barra); else w.append(barra, nome);
      return w;
    };
    const mp = el('span', 'mp');
    if (m.mapa) { const l = el('span', 'mapa'); const sw = el('i', 'capa capa-' + m.mapa); l.append(sw, nomeMapa(m.mapa)); mp.append(l); }
    else mp.append(el('span', 'sem', m.temPlacar ? 'Mapa não registrado' : 'Mapa e placar não registrados'));
    mp.append(el('span', 'quando', m.t != null ? (opts.soHora ? fmtHora(m.t) : `${fmtCurto(m.t)}, ${fmtHora(m.t)}`) : 'Sem data'));
    if (!m.temPlacar) mp.append(el('span', 'unid', 'Placar em kills'));
    a.append(lado(t1, 'a', 1), placarEl(m), lado(t2, 'b', 2), mp);
    const p = pips(m); if (p) a.append(p);
    a.setAttribute('aria-label', `Partida ${m.rotulo}: ${t1.nome} ${m.placar[0]} a ${m.placar[1]} ${t2.nome}${m.temPlacar ? '' : ' em kills'}${m.mapa ? ', ' + nomeMapa(m.mapa) : ''}`);
    return a;
  }
  /** Lista de partidas, opcionalmente agrupada por dia. */
  function listaResultados(ps, opts = {}) {
    const lista = el('div', 'rlist');
    let diaAtual;
    for (const m of ps) {
      if (opts.porDia) {
        const d = m.dia || PRE;
        if (d !== diaAtual) {
          diaAtual = d;
          const txt = d === PRE ? 'Sem data (Pré-temporada)' : rotuloDia(d);
          lista.append(el('h3', 'dia-h', txt.charAt(0).toUpperCase() + txt.slice(1)));
        }
      }
      lista.append(linhaResultado(m, { soHora: opts.porDia }));
    }
    return lista;
  }
  /** Corta a lista na página pedida (começa em 1). Página inválida vira 1; acima do fim vira a última. */
  function paginar(lista, pagina, porPagina) {
    const paginas = Math.max(1, Math.ceil(lista.length / porPagina));
    let n = parseInt(pagina, 10);
    if (!(n >= 1)) n = 1;
    if (n > paginas) n = paginas;
    return { itens: lista.slice((n - 1) * porPagina, n * porPagina), pagina: n, paginas, total: lista.length };
  }
  /** Navegação de páginas: "Mais recentes", números e "Mais antigas". Não aparece se só houver uma página. */
  function paginador(pagina, paginas, aoMudar) {
    const nav = el('nav', 'paginador'); nav.setAttribute('aria-label', 'Páginas');
    if (paginas <= 1) { nav.hidden = true; return nav; }
    const botao = (txt, n, extra) => {
      const b = el('button', extra || null, txt); b.type = 'button';
      if (!extra && n === pagina) b.setAttribute('aria-current', 'page');
      else if (n < 1 || n > paginas) b.disabled = true;
      else b.addEventListener('click', () => aoMudar(n));
      return b;
    };
    nav.append(botao('‹ Mais recentes', pagina - 1, 'pg-seta'));
    const mostrar = new Set([1, paginas, pagina - 1, pagina, pagina + 1]);
    let anterior = 0;
    for (let n = 1; n <= paginas; n++) {
      if (!mostrar.has(n)) continue;
      if (n - anterior > 1) nav.append(el('span', 'pg-reticencias', '…'));
      const b = botao(String(n), n); b.setAttribute('aria-label', 'Página ' + n); nav.append(b);
      anterior = n;
    }
    nav.append(botao('Mais antigas ›', pagina + 1, 'pg-seta'));
    return nav;
  }
  /**
   * Pílulas de filtro (um grupo de botões com aria-pressed).
   * opcoes: [[valor, texto]]. Devolve { el, definir(valor) }.
   */
  function pilulas(rotulo, opcoes, valor, aoMudar) {
    const linha = el('div', 'filtro-linha');
    const r = el('span', 'rotulo', rotulo); r.id = 'pl-' + (++contadorCaixas);
    const g = el('div', 'pilulas'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', r.id);
    const marcar = (v) => { for (const b of g.children) b.setAttribute('aria-pressed', String(b.dataset.v === v)); };
    for (const [v, t] of opcoes) {
      const b = el('button', null, t); b.type = 'button'; b.dataset.v = v;
      b.addEventListener('click', () => { marcar(v); aoMudar(v); });
      g.append(b);
    }
    marcar(valor);
    linha.append(r, g);
    return { el: linha, definir: marcar };
  }

  /**
   * Tabela ordenável genérica.
   * colunas: [{ k, rotulo, titulo?, cls?, sort? (padrão true), valor?(p), render?(p) -> texto|Node, classe?(p) }]
   * opts: { linhas, ordem: {k, dir}, abaixo?(p) -> bool (vai para o fim), numerar?, classeLinha?(p), vazio?, cls? (do container), tabCls? (da tabela) }
   */
  function tabela(colunas, opts) {
    const tw = el('div', 'tw' + (opts.cls ? ' ' + opts.cls : '')); const t = el('table', opts.tabCls || ''); const thead = el('thead'); const hr = el('tr');
    const tb = el('tbody');
    let ordem = opts.ordem || null;
    if (opts.numerar) hr.append(el('th', 'l', '#'));
    const ths = [];
    for (const c of colunas) {
      const th = el('th', c.cls || '');
      th.scope = 'col';
      if (opts.ordem && c.sort !== false) {
        const b = el('button', null, c.rotulo); b.type = 'button'; if (c.titulo) b.title = c.titulo;
        b.addEventListener('click', () => {
          ordem = { k: c.k, dir: ordem && ordem.k === c.k ? -ordem.dir : (c.k === 'nome' ? 1 : -1) };
          desenhar();
        });
        th.append(b);
      } else { th.textContent = c.rotulo; if (c.titulo) th.title = c.titulo; }
      ths.push([c, th]); hr.append(th);
    }
    const valor = (c, p) => (c.valor ? c.valor(p) : p[c.k]);
    function desenhar() {
      for (const [c, th] of ths) { if (ordem && c.k === ordem.k) th.setAttribute('aria-sort', ordem.dir === 1 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); }
      const linhas = [...opts.linhas];
      if (ordem) {
        const col = colunas.find((c) => c.k === ordem.k) || { k: ordem.k };
        const ab = (p) => (opts.abaixo && opts.abaixo(p) ? 1 : 0);
        linhas.sort((a, b) => {
          const va = valor(col, a), vb = valor(col, b);
          const cmp = typeof va === 'string' ? va.localeCompare(vb, 'pt-BR') : (va ?? -Infinity) - (vb ?? -Infinity);
          return ab(a) - ab(b) || ordem.dir * cmp || (b.rating || 0) - (a.rating || 0);
        });
      }
      tb.replaceChildren();
      linhas.forEach((p, i) => {
        const cls = [opts.classeLinha ? opts.classeLinha(p) : '', opts.abaixo && i > 0 && opts.abaixo(p) && !opts.abaixo(linhas[i - 1]) ? 'corte' : ''].join(' ').trim();
        const tr = el('tr', cls);
        if (opts.numerar) tr.append(el('td', 'pos l', String(i + 1)));
        for (const c of colunas) {
          const td = el('td', [c.cls || '', c.classe ? c.classe(p) : ''].join(' ').trim());
          const v = c.render ? c.render(p) : valor(c, p);
          if (v instanceof Node) td.append(v); else td.textContent = v == null ? '—' : v;
          tr.append(td);
        }
        tb.append(tr);
      });
      if (!linhas.length) { const tr = el('tr'); const td = el('td', 'l', opts.vazio || 'Nada por aqui.'); td.colSpan = colunas.length + (opts.numerar ? 1 : 0); td.style.color = 'var(--muted)'; tr.append(td); tb.append(tr); }
    }
    thead.append(hr); t.append(thead, tb); tw.append(t);
    desenhar();
    return tw;
  }

  /** Colunas padrão de ranking (estatísticas, mapa). comAdr: mostra ADR (só quando há rounds). */
  function colunasRanking(comAdr) {
    const cols = [
      { k: 'nome', rotulo: 'Jogador', cls: 'l stk', valor: (p) => p.nome, render: (p) => linkJogador(p, { apelido: true }) },
      { k: 'partidas', rotulo: 'P', titulo: 'Partidas jogadas', render: (p) => fInt(p.partidas) },
      { k: 'vitorias', rotulo: 'V-D', titulo: 'Vitórias e derrotas', render: (p) => `${p.vitorias}-${p.derrotas}` },
      { k: 'kills', rotulo: 'K', titulo: 'Kills', render: (p) => fInt(p.kills) },
      { k: 'deaths', rotulo: 'M', titulo: 'Mortes', render: (p) => fInt(p.deaths) },
      { k: 'assists', rotulo: 'A', titulo: 'Assistências', render: (p) => fInt(p.assists) },
      { k: 'saldo', rotulo: '+/-', titulo: 'Kills menos mortes', render: (p) => fSaldo(p.saldo), classe: (p) => (p.saldo >= 0 ? 'good' : 'bad') },
      { k: 'kd', rotulo: 'K/D', render: (p) => fDec(p.kd, 2), classe: (p) => (p.kd >= 1 ? 'good' : 'bad') },
    ];
    if (comAdr) cols.push({ k: 'adr', rotulo: 'ADR', titulo: 'Dano médio por round (só partidas com placar)', render: (p) => (p.adr == null ? '—' : fDec(p.adr, 1)) });
    cols.push(
      { k: 'dano_partida', rotulo: 'Dano/P', titulo: 'Dano por partida', render: (p) => fInt(p.dano_partida) },
      { k: 'hs_pct', rotulo: 'HS %', render: (p) => fDec(p.hs_pct, 1) },
      { k: 'entry_wins', rotulo: 'Entry', titulo: 'Duelos de abertura (primeira kill do round): vencidos/tentados', render: (p) => `${p.entry_wins}/${p.entry_count}` },
      { k: 'entry_pct', rotulo: 'Entry %', titulo: 'Aproveitamento nos duelos de abertura', valor: (p) => (p.entry_pct == null ? -1 : p.entry_pct), render: (p) => (p.entry_pct == null ? '—' : fDec(p.entry_pct, 0)) },
      { k: 'v1_wins', rotulo: '1v1', titulo: 'Clutches 1v1 vencidos', render: (p) => fInt(p.v1_wins) },
      { k: 'v2_wins', rotulo: '1v2', titulo: 'Clutches 1v2 vencidos', render: (p) => fInt(p.v2_wins) },
      { k: 'multikills', rotulo: '3k+', titulo: 'Rounds com 3 ou mais kills', render: (p) => fInt(p.multikills) },
      { k: 'flash', rotulo: 'Flash', titulo: 'Inimigos cegados', render: (p) => fInt(p.flash) },
      { k: 'precisao', rotulo: 'Precisão %', render: (p) => fDec(p.precisao, 1) },
      { k: 'rating', rotulo: 'Rating', render: (p) => chip(p.rating) },
    );
    return cols;
  }

  /** Figurinha de um prêmio (fileira "Troféus da semana"). */
  function figurinhaPremio(a, semente) {
    const f = figurinha('div', 'premio' + (a.ruim ? ' ruim' : '') + (a.chave === 'cegos' ? ' flash' : ''), semente + a.chave);
    const cab = el('div', 'cab'); cab.style.cssText = 'display:flex;align-items:center;gap:8px';
    cab.append(medalha(a), el('span', 'titulo', a.titulo));
    const val = el('div', 'val');
    if (a.m) val.append(link(urlPartida(a.m), null, a.valor)); else val.textContent = a.valor;
    f.append(cab, linkJogador(a.p), val, el('p', 'jk', a.piada));
    if (a.ruim) f.append(el('span', 'carimbo', 'zoeira'));
    return f;
  }

  /** Seção "Troféus da semana" (início e prêmios), com o fallback da semana anterior. */
  function blocoPremiosSemana(M, opts = {}) {
    const d = semanaEmDestaque(M);
    const sub = el('span', 'sub');
    if (d.final) sub.append(el('span', 'rotulo-final', 'Resultado final'), 'semana de ' + intervaloSemana(d.chave));
    else sub.textContent = `${rotuloSemana(d.chave)}, ${plural(d.ps.length, 'partida', 'partidas')} até agora`;
    const box = caixa(opts.titulo || 'Troféus da semana', sub, { id: opts.id });
    if (!d.premios) {
      const txt = d.nAtual
        ? `Só ${plural(d.nAtual, 'partida registrada', 'partidas registradas')} nesta semana. Os troféus saem a partir de ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR}.`
        : `Nenhuma partida com data nesta semana nem na anterior. Os troféus saem quando a semana tiver ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR} partidas.`;
      box.append(vazio('A semana ainda está esquentando', txt, link('premios#hall', null, 'Ver o Hall da Fama')));
    } else {
      const fila = el('div', 'trofeus');
      for (const a of d.premios) fila.append(figurinhaPremio(a, d.chave));
      box.append(fila);
    }
    const nota = [];
    if (d.premios && d.final) nota.push(`Esta semana tem ${plural(d.nAtual, 'partida', 'partidas')} até agora; até ela esquentar, fica o resultado final da semana passada.`);
    if (opts.regra !== false) nota.push(`A semana vai de segunda 00:00 a domingo 23:59, horário de Brasília. Só tem troféu com ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR} ou mais partidas, e os prêmios de média exigem ${CONFIG.MIN_PARTIDAS_RECORTE} partidas na semana.`);
    if (nota.length) box.append(el('p', 'regra', nota.join(' ')));
    return { box, destaque: d };
  }

  /** Um cartão do Raio-X (ponto paia ou ponto forte). */
  function cartaoRaioX(c, M) {
    const d = el('div', 'rx ' + c.tipo);
    const quem = el('div', 'rx-quem');
    quem.append(linkJogador(M.jogadores.get(c.p.id) || c.p, { tam: 'md' }));
    d.append(quem, el('span', 'rx-tipo', c.tipo === 'paia' ? 'Ponto paia' : 'Ponto forte'), el('b', 'rx-titulo', c.titulo), el('span', 'rx-valor', c.valor), el('span', 'rx-piada', c.piada));
    return d;
  }

  /** Seção "Raio-X da semana": um cartão por jogador da semana. */
  function blocoRaioX(M, opts = {}) {
    const r = raioXDaSemana(M);
    const sub = r ? `${r.chave === M.semanaAtual ? rotuloSemana(r.chave) : 'semana de ' + intervaloSemana(r.chave)}, ${plural(r.cartoes.length, 'jogador', 'jogadores')}` : null;
    const box = caixa('Raio-X da semana', sub, { id: opts.id });
    if (!r || !r.cartoes.length) { box.append(vazio('Sem Raio-X por enquanto', 'Quando a semana tiver partida, cada jogador ganha o seu cartão aqui.')); return box; }
    const g = el('div', 'raiox');
    for (const c of r.cartoes) g.append(cartaoRaioX(c, M));
    box.append(g, el('p', 'regra', 'Quem está na metade de cima do Rating da semana leva o ponto paia; quem está na metade de baixo, o ponto forte. Cada um é comparado com todo mundo que jogou na semana, na média por partida. Muda toda semana.'));
    return box;
  }

  // ===================================================================
  // 9. Esqueleto da página
  // ===================================================================
  const MENU = [
    ['inicio', 'Início', './'],
    ['resultados', 'Resultados', 'resultados'],
    ['jogadores', 'Jogadores', 'jogadores'],
    ['estatisticas', 'Estatísticas', 'estatisticas'],
    ['mapas', 'Mapas', 'mapas'],
    ['premios', 'Prêmios', 'premios'],
    ['aovivo', 'Ao vivo', 'ao-vivo'],
  ];
  /* Barra de abas do celular: ícones SVG simples, feitos à mão (traço). */
  const ABAS = [
    ['inicio', 'Início', './', ['M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z']],
    ['resultados', 'Resultados', 'resultados', ['M4 6h16', 'M4 12h16', 'M4 18h11']],
    ['jogadores', 'Jogadores', 'jogadores', ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6 8-6s8 2 8 6']],
    ['estatisticas', 'Ranking', 'estatisticas', ['M6 20V11', 'M12 20V4', 'M18 20v-6']],
    ['premios', 'Prêmios', 'premios', ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 6H5a3 3 0 0 0 3 4', 'M16 6h3a3 3 0 0 1-3 4', 'M12 13v4', 'M8 21h8', 'M10 17h4v4h-4z']],
  ];
  // Logo fixo (texto estático, sem dados): o mascote sobre laranja.
  const LOGO_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="#E8742B"/><image href="assets/mascote.png?v=202612031602" x="3" y="3" width="34" height="38" preserveAspectRatio="xMidYMax meet"/></svg>';

  /** Acende o selo AO VIVO no menu quando tem partida rolando (uma consulta por página). */
  function marcarAoVivo(nav) {
    const a = nav.querySelector('.nav-aovivo');
    if (!a || !CONFIG.API_URL) return;
    fetch(CONFIG.API_URL + '/status', { cache: 'no-store' }).then((r) => r.json()).then((e) => {
      if (e.ao_vivo) { a.classList.add('ligado'); a.setAttribute('title', 'Tem partida rolando agora'); }
    }).catch(() => {});
  }

  /** Quem está logado (uma consulta a /eu por página). Falhou? Trata como deslogado. */
  let sessaoPromessa = null;
  function sessao() {
    if (!sessaoPromessa) {
      sessaoPromessa = fetch(CONFIG.API_URL + '/eu', { credentials: 'include', cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : { logado: false })).catch(() => ({ logado: false }));
    }
    return sessaoPromessa;
  }
  const urlEntrar = () => `${CONFIG.API_URL}/auth/entrar?volta=${encodeURIComponent(location.pathname + location.search)}`;
  function sair() {
    fetch(CONFIG.API_URL + '/auth/sair', { method: 'POST', credentials: 'include' }).finally(() => location.reload());
  }

  /** Canto do menu: "Entrar com a Steam" ou o nome de quem está logado, com Admin e Sair. */
  function areaConta() {
    const c = el('div', 'conta');
    sessao().then((u) => {
      if (!u.logado) { const e = link(urlEntrar(), 'entrar', 'Entrar'); e.append(el('span', 'longo', ' com a Steam')); c.append(e); return; }
      const nome = u.status === 'liberado' && u.codigo ? link(urlJogador(u.codigo), 'eu', u.nome) : el('span', 'eu', u.nome);
      c.append(nome);
      if (u.admin) {
        const adm = link('admin', 'adm', 'Admin');
        c.append(adm);
        fetch(CONFIG.API_URL + '/admin/usuarios', { credentials: 'include' }).then((r) => r.json()).then((d) => {
          const n = (d.usuarios || []).filter((x) => x.status === 'pendente').length;
          if (n) { adm.append(el('span', 'contador', String(n))); adm.title = `${n} aguardando liberação`; }
        }).catch(() => {});
      }
      const b = el('button', 'sair', 'Sair'); b.type = 'button'; b.addEventListener('click', sair);
      c.append(b);
    });
    return c;
  }

  /** "há 12 min", "há 3 h", "em 29/11/2026". */
  function tempoRelativo(t) {
    const min = Math.round((Date.now() - t) / 60000);
    if (min < 1) return 'agora há pouco';
    if (min < 60) return `há ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `há ${h} h`;
    const d = Math.round(h / 24);
    return d === 1 ? 'ontem' : d < 7 ? `há ${d} dias` : 'em ' + fmtData(t);
  }

  /** Monta cabeçalho, faixa de exemplo, killfeed, migalhas, <main>, rodapé e abas do celular. */
  function montarEsqueleto(menuAtual) {
    const body = document.body;
    const pular = link('#conteudo', 'pular', 'Pular para o conteúdo');
    const header = el('header', 'topbar'); const hin = el('div', 'in');
    const brand = link('./', 'brand'); brand.setAttribute('aria-label', 'Bonde dos Patetas, início');
    const logo = el('span', 'logo'); logo.innerHTML = LOGO_SVG; // texto fixo, sem dados
    brand.append(logo, el('span', 'wm', 'Bonde dos Patetas'));
    const nav = el('nav', 'menu'); nav.setAttribute('aria-label', 'Páginas');
    for (const [k, txt, href] of MENU) { const a = link(href, k === 'aovivo' ? 'nav-aovivo' : null, txt); if (k === menuAtual) a.setAttribute('aria-current', 'page'); nav.append(a); }
    marcarAoVivo(nav);
    const mapasMob = link('mapas', 'mapas-mob', 'Mapas');
    if (menuAtual === 'mapas') mapasMob.setAttribute('aria-current', 'page');
    hin.append(brand, nav, mapasMob, areaConta(), botaoTema()); header.append(hin);

    const faixa = el('div', 'faixa-exemplo'); faixa.id = 'faixa-exemplo'; faixa.hidden = true; faixa.setAttribute('role', 'note');
    const fp = el('p', null, 'DADOS DE EXEMPLO: partidas, mapas e placares fictícios, só para visualizar o site');
    fp.append(el('small', null, 'Nada aqui aconteceu de verdade. O site real lê os números do servidor.'));
    faixa.append(fp);

    const kf = el('section', 'killfeed'); kf.setAttribute('aria-label', 'Plantão do Bonde: manchetes geradas a partir dos números');
    const ul = el('ul'); ul.id = 'ticker'; const li = el('li'); li.append(el('span', 'kf', 'Carregando o plantão…')); ul.append(li);
    const rot = el('span', 'rot', 'Plantão');
    const upd = el('small', 'upd', 'atualizado '); upd.append(el('span', 'atualizado', '…')); rot.append(upd);
    kf.append(rot, ul);

    const crumbs = el('nav', 'crumbs'); crumbs.id = 'migalhas'; crumbs.hidden = true; crumbs.setAttribute('aria-label', 'Você está em');
    const main = el('main', 'wrap'); main.id = 'conteudo'; main.tabIndex = -1;

    const footer = el('footer'); const fin = el('div', 'in');
    const fnav = el('nav'); fnav.setAttribute('aria-label', 'Rodapé');
    for (const [, txt, href] of MENU) fnav.append(link(href, null, txt));
    fnav.append(link('estatisticas#glossario', null, 'Glossário'), link('sobre', null, 'Sobre o Bonde'));
    const linhaFonte = el('span', null, 'Servidor de CS2 do Bonde, com dados do MatchZy'); const fonte = el('span'); fonte.id = 'fonte'; linhaFonte.append(fonte, '. Atualizado em ');
    linhaFonte.append(el('span', 'atualizado-full', '…'), '.');
    fin.append(el('span', 'sl', 'Nenhum pateta foi ferido na produção deste site. Só o K/D.'), fnav, linhaFonte,
      el('span', null, 'Site de zoeira entre amigos, sem ligação com nenhum portal, campeonato ou empresa. O Rating Pateta é invenção nossa.'));
    footer.append(fin);

    const abas = el('nav', 'abas'); abas.setAttribute('aria-label', 'Atalhos');
    for (const [k, txt, href, ds] of ABAS) {
      const a = link(href); if (k === menuAtual) a.setAttribute('aria-current', 'page');
      const s = svgEl('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });
      for (const d of ds) s.append(svgEl('path', { d }));
      a.append(s, el('span', null, txt)); abas.append(a);
    }

    body.prepend(pular, header, faixa, kf, crumbs, main);
    body.append(footer, abas);
    return main;
  }

  /** Migalhas: lista de [texto, href?]; o último é a página atual. null esconde. */
  function migalhas(itens) {
    const nav = $('migalhas'); nav.replaceChildren();
    if (!itens || !itens.length) { nav.hidden = true; return; }
    const ol = el('ol');
    itens.forEach(([txt, href], i) => {
      const li = el('li');
      if (href && i < itens.length - 1) li.append(link(href, null, txt));
      else { const s = el('span', null, txt); s.setAttribute('aria-current', 'page'); li.append(s); }
      ol.append(li);
    });
    nav.append(ol); nav.hidden = false;
  }
  const titulo = (t) => { document.title = (t ? t + ' | ' : '') + 'Bonde dos Patetas'; };

  /**
   * Botão de tema. O site abre no escuro; o claro é <html data-tema="claro">,
   * guardado em localStorage("bonde-tema"). Um script no <head> de cada página
   * aplica a escolha antes da página aparecer, para não piscar.
   */
  function botaoTema() {
    const SVG = 'http://www.w3.org/2000/svg';
    const b = el('button', 'tema'); b.type = 'button';
    const icone = (claro) => {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round');
      const add = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.append(n); };
      if (claro) { // está no claro: mostra a lua (ir para o escuro)
        add('path', { d: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z' });
      } else {     // está no escuro: mostra o sol (ir para o claro)
        add('circle', { cx: '12', cy: '12', r: '4' });
        for (const [x1, y1, x2, y2] of [[12, 2, 12, 4], [12, 20, 12, 22], [2, 12, 4, 12], [20, 12, 22, 12], [4.9, 4.9, 6.3, 6.3], [17.7, 17.7, 19.1, 19.1], [4.9, 19.1, 6.3, 17.7], [17.7, 6.3, 19.1, 4.9]])
          add('line', { x1, y1, x2, y2 });
      }
      return svg;
    };
    const atualizar = () => {
      const claro = document.documentElement.dataset.tema === 'claro';
      b.replaceChildren(icone(claro));
      const rotulo = claro ? 'Usar tema escuro' : 'Usar tema claro';
      b.setAttribute('aria-label', rotulo); b.title = rotulo;
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', claro ? '#E8EBEF' : '#141821');
    };
    b.addEventListener('click', () => {
      const claro = document.documentElement.dataset.tema !== 'claro';
      if (claro) document.documentElement.dataset.tema = 'claro'; else delete document.documentElement.dataset.tema;
      try { localStorage.setItem('bonde-tema', claro ? 'claro' : 'escuro'); } catch (e) { /* navegador sem armazenamento: vale só nesta visita */ }
      atualizar();
    });
    atualizar();
    return b;
  }

  /** Preenche o killfeed. itens: [{ forte, resto, href? }]. Rola sozinho (ver rolarTicker). */
  function definirTicker(itens) {
    const ul = $('ticker'); if (!ul) return;
    ul.replaceChildren();
    const montar = (copia) => {
      for (const it of itens) {
        const li = el('li');
        const alvo = it.href ? link(it.href) : el('span', 'kf');
        alvo.append(el('b', null, it.forte), it.resto || '');
        if (copia) { li.setAttribute('aria-hidden', 'true'); li.classList.add('copia'); if (it.href) alvo.tabIndex = -1; }
        li.append(alvo); ul.append(li);
      }
    };
    montar(false);
    montar(true); // segunda volta, escondida de leitores de tela, para o letreiro emendar sem pulo
    rolarTicker(ul);
  }

  /**
   * Letreiro do Plantão: avança scrollLeft ~40px/s e volta ao início ao chegar
   * na cópia. Pausa com mouse em cima, foco de teclado ou toque (retoma 3 s
   * depois de soltar). Com prefers-reduced-motion: reduce, fica parado.
   */
  function rolarTicker(ul) {
    if (ul.dataset.rolando) return;
    ul.dataset.rolando = '1';
    const reduz = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    let pausado = false, ate = 0, ultimo = null, pos = ul.scrollLeft;
    const pausar = () => { pausado = true; };
    const soltar = (atraso) => { pausado = false; ate = performance.now() + (atraso || 0); pos = ul.scrollLeft; };
    ul.addEventListener('mouseenter', pausar);
    ul.addEventListener('mouseleave', () => soltar(0));
    ul.addEventListener('focusin', pausar);
    ul.addEventListener('focusout', () => soltar(0));
    ul.addEventListener('pointerdown', pausar);
    ul.addEventListener('touchstart', pausar, { passive: true });
    ul.addEventListener('touchend', () => soltar(3000), { passive: true });
    ul.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') soltar(3000); });
    const passo = (t) => {
      const dt = ultimo == null ? 0 : Math.min(t - ultimo, 100);
      ultimo = t;
      const copia = ul.querySelector('li.copia');
      const volta = copia ? copia.offsetLeft - ul.firstElementChild.offsetLeft : 0;
      if (!pausado && t >= ate && !(reduz && reduz.matches) && volta > 0 && ul.scrollWidth > ul.clientWidth) {
        pos += dt * 0.04;
        if (pos >= volta) pos -= volta;
        ul.scrollLeft = pos;
      } else {
        pos = ul.scrollLeft;
        if (volta > 0 && pos >= volta) { pos -= volta; ul.scrollLeft = pos; }
      }
      requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  function estadoCarregando(main) {
    const d = el('div', 'estado'); d.setAttribute('role', 'status');
    const spin = el('span', 'spin'); spin.setAttribute('aria-hidden', 'true');
    d.append(spin, el('b', null, 'Carregando os números'), el('span', null, 'Contando kills, mortes e desculpas.'));
    main.replaceChildren(d);
  }
  function estadoErro(main, err) {
    const d = el('div', 'estado erro'); d.setAttribute('role', 'alert');
    d.append(el('b', null, 'Não deu para carregar os números'),
      el('span', null, 'O arquivo de dados não respondeu ou veio quebrado. Recarregue a página daqui a pouco.'),
      el('code', null, String((err && err.message) || err)));
    main.replaceChildren(d);
    for (const s of document.querySelectorAll('.atualizado, .atualizado-full')) s.textContent = 'indisponível';
    const ul = $('ticker'); const li = el('li'); li.append(el('span', 'kf', 'Plantão fora do ar: sem dados, sem fofoca.')); ul.replaceChildren(li);
  }
  /** Lance isto no render quando o ?id= não existir. */
  class NaoEncontrado extends Error {
    constructor(titulo, texto, volta) { super(titulo); this.titulo = titulo; this.texto = texto; this.volta = volta; }
  }
  function estadoNaoEncontrado(main, e) {
    const d = el('div', 'estado'); d.setAttribute('role', 'alert');
    d.append(el('span', 'grande', '404'), el('b', null, e.titulo), el('span', null, e.texto || 'Esse endereço não leva a lugar nenhum. Nem o Pateta achou.'));
    if (e.volta) d.append(link(e.volta[1], null, e.volta[0]));
    main.replaceChildren(d);
    titulo('Não encontrado');
  }

  // ===================================================================
  // 10. Inicialização
  // ===================================================================
  /** Lê o data.json e monta o modelo M usado por todas as páginas. */
  function montarModelo(dados) {
    if (!dados || !Array.isArray(dados.partidas)) throw new Error('formato inesperado do data.json');
    FUSO = dados.fuso || CONFIG.FUSO_PADRAO;
    try { new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO }); } catch (e) { FUSO = CONFIG.FUSO_PADRAO; }
    fmtPartes = null;
    const partidas = dados.partidas.map(prepararPartida).filter((m) => m.js.length).sort(ordemPartidas);
    const ranking0 = agregar(partidas);
    const apelidos = calcularApelidos(ranking0);
    const ranking = agregar(partidas, apelidos);
    const semanas = new Map();
    for (const m of partidas) { if (!semanas.has(m.semana)) semanas.set(m.semana, []); semanas.get(m.semana).push(m); }
    return {
      fonte: dados.fonte || '', exemplo: dados.fonte === 'exemplo', geradoEm: dados.gerado_em ? Date.parse(dados.gerado_em) : null,
      partidas, apelidos, ranking,
      jogadores: new Map(ranking.map((p) => [p.id, p])),
      porChave: new Map(partidas.map((m) => [m.chave, m])),
      semanas, semanaAtual: semanaDe(Date.now()), mesAtual: mesDe(Date.now()),
    };
  }

  /** Recorta partidas por período: 'todos' | 'mes' | 'semana' | 'passada'. */
  const PERIODOS = [['todos', 'Todos os tempos'], ['mes', 'Este mês'], ['semana', 'Esta semana'], ['passada', 'Semana passada']];
  function filtrarPeriodo(M, ps, per) {
    if (per === 'mes') return ps.filter((m) => m.mes === M.mesAtual);
    if (per === 'semana') return ps.filter((m) => m.semana === M.semanaAtual);
    if (per === 'passada') { const k = somaDias(M.semanaAtual, -7); return ps.filter((m) => m.semana === k); }
    return ps;
  }
  function descricaoPeriodo(M, per) {
    if (per === 'mes') return rotuloMes(M.mesAtual);
    if (per === 'semana') return rotuloSemana(M.semanaAtual);
    if (per === 'passada') return rotuloSemana(somaDias(M.semanaAtual, -7));
    return 'desde a primeira partida';
  }

  /**
   * Ponto de entrada das páginas.
   *   Bonde.pagina({ menu: 'jogadores', render(M, main) { ... } })
   * render pode lançar new Bonde.NaoEncontrado(titulo, texto, [textoLink, href]).
   */
  function pagina({ menu, render }) {
    const iniciar = () => {
      const main = montarEsqueleto(menu);
      estadoCarregando(main);
      fetch(CONFIG.ARQUIVO_DADOS, { cache: 'no-store' })
        .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status} ao buscar ${CONFIG.ARQUIVO_DADOS}`); return r.json(); })
        .then((dados) => {
          const M = montarModelo(dados);
          $('faixa-exemplo').hidden = !M.exemplo;
          const completo = M.geradoEm ? fmtDataHora(M.geradoEm) : 'data desconhecida';
          for (const s of document.querySelectorAll('.atualizado')) { s.textContent = M.geradoEm ? tempoRelativo(M.geradoEm) : 'em data desconhecida'; s.parentElement.title = 'Atualizado em ' + completo; }
          for (const s of document.querySelectorAll('.atualizado-full')) s.textContent = completo;
          $('fonte').textContent = M.fonte ? ` (${{ mysql: 'banco do servidor', sqlite: 'banco do servidor', csv: 'arquivos CSV', exemplo: 'exemplo fictício' }[M.fonte] || M.fonte})` : '';
          definirTicker(manchetes(M));
          main.replaceChildren();
          try { render(M, main); } catch (e) { if (e instanceof NaoEncontrado) estadoNaoEncontrado(main, e); else throw e; }
        })
        .catch((err) => { console.error(err); estadoErro(main, err); });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
  }

  // API pública
  window.Bonde = {
    CONFIG, PRE, PREMIOS, PREMIO_POR_CHAVE, PERIODOS,
    // utilidades
    $, el, link, svgEl, num, nomeArma, fInt, fDec, fPct, fSaldo, plural, melhor, pior, topo, hashStr, escolher, params, url, urlJogador, urlPartida, urlMapa,
    // datas
    somaDias, semanaDe, diaDe, mesDe, intervaloSemana, rotuloSemana, rotuloDia, rotuloMes, fmtData, fmtHora, fmtDataHora, fmtCurto, nomeMapa, corCapa,
    // dados
    calcRating, classeRating, agregar, ordenarRanking, ladosPorResultado, filtrarPeriodo, descricaoPeriodo,
    calcularPremios, calcularHall, semanaEmDestaque, calcularMapas, reinados, manchetePartida, manchetes, textoRelogio, calcularRaioX, raioXDaSemana, blocoRaioX, cartaoRaioX,
    // interface
    avatar, avatarTime, linkJogador, chip, medalha, vazio, caixa, placarEl, pips, linhaResultado, listaResultados, paginar, paginador, pilulas, tabela, colunasRanking,
    figurinha, ativarHolo, rotDe, figurinhaPremio, blocoPremiosSemana, tempoRelativo,
    migalhas, titulo, definirTicker, NaoEncontrado, pagina, sessao, urlEntrar,
    // exposto para testes
    _montarModelo: montarModelo,
  };
})();
