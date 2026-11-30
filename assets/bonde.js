/* =====================================================================
   bonde.js · núcleo compartilhado do site Bonde dos Patetas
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
  const urlJogador = (id) => url('jogador.html', { id });
  const urlPartida = (m) => url('partida.html', { id: m.chave });
  const urlMapa = (mapa) => url('mapa.html', { m: mapa });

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
  const CAMPOS = ['kills', 'deaths', 'assists', 'damage', 'head_shot_kills', 'entry_wins', 'entry_count', 'v1_wins', 'v1_count', 'enemy3ks', 'enemy4ks', 'enemy5ks', 'enemies_flashed', 'shots_fired_total', 'shots_on_target_total'];

  /** Recebe um item de data.json.partidas (um mapa jogado) e devolve a partida pronta. */
  function prepararPartida(p) {
    const temPlacar = p.placar1 != null && p.placar2 != null;
    const rounds = temPlacar ? num(p.placar1) + num(p.placar2) : null;
    const js = (p.jogadores || []).filter((j) => j.time !== 'Spectator').map((j) => {
      const r = { id: String(j.id), nome: String(j.nome), time: String(j.time || ''), lado: j.lado };
      for (const c of CAMPOS) r[c] = num(j[c]);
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
      js, times, temPlacar, placar, rounds, vence,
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
            v1_wins: 0, v1_count: 0, multikills: 0, aces: 0, flash: 0, tiros: 0, acertos: 0, vitorias: 0, derrotas: 0, rounds: 0, dano_r: 0, primeira: null, ultima: null };
          porJogador.set(r.id, p);
        }
        if (ordem > p._ordem) { p._ordem = ordem; p.nome = r.nome; }
        p.partidas++; p.kills += r.kills; p.deaths += r.deaths; p.assists += r.assists; p.dano += r.damage; p.hs += r.head_shot_kills;
        p.entry_wins += r.entry_wins; p.entry_count += r.entry_count; p.v1_wins += r.v1_wins; p.v1_count += r.v1_count;
        p.multikills += r.multikills; p.aces += r.enemy5ks; p.flash += r.enemies_flashed; p.tiros += r.shots_fired_total; p.acertos += r.shots_on_target_total;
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
    { chave: 'pato', icone: '★', titulo: 'Pato da Semana', regra: 'Maior Rating Pateta, entre quem atingiu o mínimo de partidas.',
      calc: (c) => (c.fixos.length ? ((p) => ({ p, valor: `Rating ${fDec(p.rating, 2)}` }))(melhor(c.fixos, 'rating')) : null),
      piadas: ['Melhor Rating da semana. O lago inteiro bate palma.', 'Ganhou um pão velho no lago do parque e a inveja do servidor.', 'Rating tão alto que os outros patos pediram autógrafo.', 'Nadou de braçada enquanto o resto se afogava no mid.'] },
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

  /** Manchetes do Plantão: partidas recentes + recordes e prêmios. Cada item: { forte, resto, href }. */
  function manchetes(M) {
    const out = [];
    const add = (forte, resto, href) => out.push({ forte, resto, href });
    const destaque = semanaEmDestaque(M);
    const pato = destaque.premios && destaque.premios.find((a) => a.chave === 'pato');
    if (pato) add(`${pato.p.nome} é o Pato da Semana`, ` (${intervaloSemana(destaque.chave)}) com Rating ${fDec(pato.p.rating, 2)}`, urlJogador(pato.p.id));
    for (const m of M.partidas.slice(0, 6)) { const h = manchetePartida(m); if (h) add(h[0], h[1], urlPartida(m)); }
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
      const saco = melhor(r, 'deaths'); if (saco.deaths) add(`${saco.nome} morre ${saco.deaths} vezes`, ' e o médico do servidor pede férias', urlJogador(saco.id));
      const cego = melhor(r, 'flash'); if (cego.flash) add(`${cego.nome} cega ${cego.flash} inimigos`, ' e a ótica do bairro bate recorde de vendas', urlJogador(cego.id));
      const fixos = r.filter((p) => p.partidas >= CONFIG.MIN_PARTIDAS_GERAL && p.tiros > 0);
      if (fixos.length >= 2) { const alf = pior(fixos, 'precisao'); add(`Investigação: só ${fPct(alf.precisao)} dos tiros de ${alf.nome} acertam alguém`, '; paredes pedem indenização', urlJogador(alf.id)); }
    }
    const tiros = r.reduce((s, p) => s + p.tiros, 0), acertos = r.reduce((s, p) => s + p.acertos, 0);
    if (tiros) add(`Servidor já disparou ${fInt(tiros)} tiros`, ` e só ${fPct(100 * acertos / tiros)} acertaram alguém`, 'estatisticas.html');
    if (!out.length) add('Plantão sem notícia', ': os patos foram dormir cedo');
    return out;
  }

  // ===================================================================
  // 8. Componentes de interface
  // ===================================================================
  const CORES_AVATAR = ['#ffc53d', '#ff8f4d', '#6fd3c3', '#a991ff', '#ff7fa8', '#8fd16a', '#6fb2ff', '#e0c9a0'];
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
   * Avatar de jogador: um pato estilizado com as iniciais, na cor fixa do id.
   * tam: 'sm' (só iniciais e bico), 'md', 'lg', 'xl'. semFoto: não tenta fotos/<id>.jpg (usado para times).
   */
  function avatar(j, tam = 'sm', semFoto = false) {
    const caixa = el('span', 'av av-' + tam);
    caixa.setAttribute('aria-hidden', 'true');
    caixa.style.setProperty('--cor', CORES_AVATAR[hashStr(j.id || j.nome) % CORES_AVATAR.length]);
    const s = svgEl('svg', { viewBox: '0 0 40 40', focusable: 'false' });
    if (tam === 'sm') {
      s.append(svgEl('path', { class: 'av-bico', d: 'M35 22l6-1.6v5.2z' }));
      s.append(svgEl('text', { class: 'av-ini', x: 19, y: 27, 'text-anchor': 'middle' }, iniciais(j.nome)));
    } else {
      // silhueta do pato (cabeça + peito), bico laranja e olho
      s.append(svgEl('path', { class: 'av-pato', d: 'M14 40c0-7 3-11 8-12.5-3-2-4.5-5-4-8.5.8-5 5.6-8 10.4-7 5 1 7.6 5.6 6.8 10.4-.4 2.4-1.8 4.2-3.6 5.4 4.4 1.6 7.4 6 7.4 12.2z' }));
      s.append(svgEl('path', { class: 'av-bico', d: 'M34.6 18.2l5.4 1.2v3.2l-6 .6z' }));
      s.append(svgEl('circle', { class: 'av-olho', cx: 30.2, cy: 17, r: 1.5 }));
      s.append(svgEl('text', { class: 'av-ini', x: 3, y: 15 }, iniciais(j.nome)));
    }
    caixa.append(s);
    if (!semFoto && j.id) registrarFoto(j.id, caixa);
    return caixa;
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
  function medalha(a, sm) { const m = el('span', 'medal' + (a.ruim ? ' ruim' : '') + (sm ? ' sm' : ''), a.icone); m.setAttribute('aria-hidden', 'true'); return m; }
  function vazio(titulo, texto, extra) { const d = el('div', 'vazio'); d.append(el('b', null, titulo), el('span', null, texto)); if (extra) d.append(extra); return d; }
  let contadorCaixas = 0;
  /** Caixa com cabeçalho. Devolve a <section>; o conteúdo vai depois do cabeçalho. */
  function caixa(titulo, sub, opts = {}) {
    const s = el('section', 'box' + (opts.cls ? ' ' + opts.cls : ''));
    if (opts.id) s.id = opts.id;
    const h = el('div', 'box-h'); const h2 = el('h2', null, titulo);
    h2.id = 'cx-' + (++contadorCaixas); s.setAttribute('aria-labelledby', h2.id);
    h.append(h2);
    if (sub) h.append(typeof sub === 'string' ? el('span', 'sub', sub) : sub);
    s.append(h);
    return s;
  }
  function placarEl(m) {
    const sc = el('span', 'sc' + (m.temPlacar ? '' : ' kills'));
    const cls = (lado) => (m.vence === 0 ? 'e' : m.vence === lado ? 'w' : '');
    sc.append(el('span', cls(1), String(m.placar[0])), el('span', 'x', ':'), el('span', cls(2), String(m.placar[1])));
    sc.title = m.temPlacar ? 'Placar em rounds' : 'Soma das kills de cada time (placar de rounds não registrado)';
    return sc;
  }
  /** Linha de resultado (link para a partida): quando · time A · placar · time B · mapa. */
  function linhaResultado(m, opts = {}) {
    const a = link(urlPartida(m), 'rrow');
    const [t1, t2] = m.times;
    const q = el('span', 'quando'); q.append(el('b', null, 'Partida ' + m.rotulo));
    q.append(el('span', null, m.t != null ? (opts.soHora ? fmtHora(m.t) : `${fmtCurto(m.t)} · ${fmtHora(m.t)}`) : 'sem data'));
    const lado = (t, cls, n) => {
      const w = el('span', 'tm ' + cls + (m.vence && m.vence !== n ? ' perde' : ''));
      const nome = el('span', 't', t.nome); const av = avatarTime(t);
      if (cls === 'a') w.append(nome, av); else w.append(av, nome);
      return w;
    };
    const mp = el('span', 'mp' + (m.mapa ? '' : ' sem'), m.mapa ? nomeMapa(m.mapa) : (m.temPlacar ? 'mapa não registrado' : 'mapa/placar não registrados'));
    a.append(q, lado(t1, 'a', 1), placarEl(m), lado(t2, 'b', 2), mp);
    a.setAttribute('aria-label', `Partida ${m.rotulo}: ${t1.nome} ${m.placar[0]} a ${m.placar[1]} ${t2.nome}${m.temPlacar ? '' : ' em kills'}${m.mapa ? ', ' + nomeMapa(m.mapa) : ''}`);
    return a;
  }
  /** Lista de resultados, opcionalmente agrupada por dia. */
  function listaResultados(ps, opts = {}) {
    const lista = el('div', 'rlist');
    let diaAtual;
    for (const m of ps) {
      if (opts.porDia) {
        const d = m.dia || PRE;
        if (d !== diaAtual) { diaAtual = d; lista.append(el('div', 'dia-h', d === PRE ? 'Sem data · Pré-temporada' : rotuloDia(d))); }
      }
      lista.append(linhaResultado(m, { soHora: opts.porDia }));
    }
    return lista;
  }

  /**
   * Tabela ordenável genérica.
   * colunas: [{ k, rotulo, titulo?, cls?, sort? (padrão true), valor?(p), render?(p) -> texto|Node, classe?(p) }]
   * opts: { linhas, ordem: {k, dir}, abaixo?(p) -> bool (vai para o fim), numerar?, classeLinha?(p), vazio? }
   */
  function tabela(colunas, opts) {
    const tw = el('div', 'tw'); const t = el('table'); const thead = el('thead'); const hr = el('tr');
    const tb = el('tbody');
    let ordem = opts.ordem || null;
    if (opts.numerar) hr.append(el('th', 'l', '#'));
    const ths = [];
    for (const c of colunas) {
      const th = el('th', c.cls || '');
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
      let linhas = [...opts.linhas];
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
      { k: 'kills', rotulo: 'K', render: (p) => fInt(p.kills) },
      { k: 'deaths', rotulo: 'M', titulo: 'Mortes', render: (p) => fInt(p.deaths) },
      { k: 'assists', rotulo: 'A', titulo: 'Assistências', render: (p) => fInt(p.assists) },
      { k: 'saldo', rotulo: '+/-', titulo: 'Kills menos mortes', render: (p) => fSaldo(p.saldo), classe: (p) => (p.saldo >= 0 ? 'good' : 'bad') },
      { k: 'kd', rotulo: 'K/D', render: (p) => fDec(p.kd, 2), classe: (p) => (p.kd >= 1 ? 'good' : 'bad') },
    ];
    if (comAdr) cols.push({ k: 'adr', rotulo: 'ADR', titulo: 'Dano médio por round (só partidas com placar)', render: (p) => (p.adr == null ? '—' : fDec(p.adr, 1)) });
    cols.push(
      { k: 'dano_partida', rotulo: 'Dano/P', titulo: 'Dano por partida', render: (p) => fInt(p.dano_partida) },
      { k: 'hs_pct', rotulo: 'HS %', render: (p) => fDec(p.hs_pct, 1) },
      { k: 'entry_wins', rotulo: 'Entry', titulo: 'Duelos de abertura vencidos', render: (p) => fInt(p.entry_wins) },
      { k: 'v1_wins', rotulo: '1v1', titulo: 'Clutches 1v1 vencidos', render: (p) => fInt(p.v1_wins) },
      { k: 'multikills', rotulo: '3k+', titulo: 'Rounds com 3 ou mais kills', render: (p) => fInt(p.multikills) },
      { k: 'flash', rotulo: 'Flash', titulo: 'Inimigos cegados', render: (p) => fInt(p.flash) },
      { k: 'precisao', rotulo: 'Precisão %', render: (p) => fDec(p.precisao, 1) },
      { k: 'rating', rotulo: 'Rating', render: (p) => chip(p.rating) },
    );
    return cols;
  }

  /** Bloco "Prêmios da Semana" (início e prêmios), com o fallback da semana anterior. */
  function blocoPremiosSemana(M, opts = {}) {
    const d = semanaEmDestaque(M);
    const sub = el('span', 'sub');
    if (d.final) { sub.append(el('span', 'rotulo-final', 'Resultado final'), ' da semana de ' + intervaloSemana(d.chave)); }
    else sub.textContent = `${rotuloSemana(d.chave)} · ${plural(d.ps.length, 'partida', 'partidas')} até agora`;
    const box = caixa(opts.titulo || 'Prêmios da Semana', sub, { id: opts.id });
    if (!d.premios) {
      const txt = d.nAtual
        ? `Só ${plural(d.nAtual, 'partida registrada', 'partidas registradas')} nesta semana. Os troféus saem a partir de ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR}. Bora pro servidor!`
        : `Nenhuma partida com data nesta semana (nem na anterior). Os troféus saem a partir de ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR} partidas na semana.`;
      box.append(vazio('A semana ainda está esquentando', txt, link('premios.html#hall', null, 'Ver o Hall da Fama')));
    } else {
      if (d.final) box.append(el('p', 'regra', `Esta semana tem ${plural(d.nAtual, 'partida', 'partidas')} até agora, então fica o resultado final da semana passada até a nova esquentar.`));
      const grid = el('div', 'wk-grid');
      for (const a of d.premios) {
        const c = el('div', 'wk' + (a.chave === 'pato' ? ' pato' : ''));
        const body = el('div'); body.style.minWidth = '0';
        body.append(el('div', 'pn' + (a.ruim ? ' ruim' : ''), a.titulo));
        const who = linkJogador(a.p); who.querySelector('.nm').className = 'nm who';
        body.append(who);
        const val = el('div', 'val');
        if (a.m) val.append(link(urlPartida(a.m), null, a.valor)); else val.textContent = a.valor;
        body.append(val);
        c.append(medalha(a), body, el('p', 'jk', a.piada));
        grid.append(c);
      }
      box.append(grid);
    }
    if (opts.regra !== false) box.append(el('p', 'regra', `Semana de segunda 00:00 a domingo 23:59 (horário de Brasília), pela hora de início. Prêmios só com ${CONFIG.MIN_PARTIDAS_PARA_PREMIAR}+ partidas na semana; os de média valem para quem jogou ${CONFIG.MIN_PARTIDAS_RECORTE}+. Regulamento completo em Prêmios.`));
    return { box, destaque: d };
  }

  // ===================================================================
  // 9. Esqueleto da página
  // ===================================================================
  const MENU = [
    ['inicio', 'Início', 'index.html'],
    ['resultados', 'Resultados', 'resultados.html'],
    ['jogadores', 'Jogadores', 'jogadores.html'],
    ['estatisticas', 'Estatísticas', 'estatisticas.html'],
    ['mapas', 'Mapas', 'mapas.html'],
    ['premios', 'Prêmios', 'premios.html'],
  ];
  // Logo fixo (texto estático, sem dados): pato com olho de mira.
  const LOGO_SVG = '<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="7" fill="#1d1a23" stroke="#ffc53d" stroke-width="2"/><path d="M9 30c0-5 3-8 7-9-3-2-4-5-3-8 1-4 5-6 9-5 4 1 6 5 5 9l7 2c1 0 1 1 0 2l-6 3c0 4-3 7-8 7H9z" fill="#ffc53d"/><path d="M26 17l8 2.2c.8.2.8 1 .1 1.4L27 23z" fill="#ff7a1f"/><circle cx="21" cy="13.5" r="3.4" fill="none" stroke="#120f16" stroke-width="1.4"/><path d="M21 8.6v2.4M21 16v2.4M16.1 13.5h2.4M23.5 13.5h2.4" stroke="#120f16" stroke-width="1.4" stroke-linecap="round"/><circle cx="21" cy="13.5" r=".9" fill="#ff7a1f"/></svg>';

  /** Monta cabeçalho, faixa de exemplo, ticker, migalhas, <main> e rodapé. */
  function montarEsqueleto(menuAtual) {
    const body = document.body;
    const pular = link('#conteudo', 'pular', 'Pular para o conteúdo');
    const header = el('header', 'topbar'); const hin = el('div', 'in');
    const brand = link('index.html', 'brand'); brand.setAttribute('aria-label', 'Bonde dos Patetas, início');
    brand.innerHTML = LOGO_SVG; // texto fixo, sem dados
    const wm = el('span', 'wm', 'Bonde dos '); wm.append(el('b', null, 'Patetas'), el('small', null, 'Estatísticas sérias de gente nada séria'));
    brand.append(wm);
    const nav = el('nav', 'menu'); nav.setAttribute('aria-label', 'Páginas');
    for (const [k, txt, href] of MENU) { const a = link(href, null, txt); if (k === menuAtual) a.setAttribute('aria-current', 'page'); nav.append(a); }
    const upd = el('span', 'upd', 'Atualizado em '); upd.append(el('span', 'atualizado', '…'));
    hin.append(brand, nav, upd); header.append(hin);

    const faixa = el('div', 'faixa-exemplo'); faixa.id = 'faixa-exemplo'; faixa.hidden = true; faixa.setAttribute('role', 'note');
    faixa.append('Dados de exemplo — partidas, mapas e placares fictícios, só para visualizar o site');
    faixa.append(el('small', null, 'Nada aqui aconteceu de verdade. O site real lê os números do servidor.'));

    const ticker = el('div', 'ticker'); ticker.setAttribute('role', 'region'); ticker.setAttribute('aria-label', 'Plantão do Bonde: manchetes geradas a partir dos números');
    const track = el('div', 'track'); track.tabIndex = 0;
    const run = el('div', 'run parado'); run.id = 'ticker';
    const ul = el('ul'); ul.append(el('li', null, 'Carregando as fofocas do servidor…')); run.append(ul);
    track.append(run); ticker.append(el('span', 'tag', 'Plantão'), track);

    const crumbs = el('nav', 'crumbs'); crumbs.id = 'migalhas'; crumbs.hidden = true; crumbs.setAttribute('aria-label', 'Você está em');

    const main = el('main', 'wrap'); main.id = 'conteudo'; main.tabIndex = -1;

    const footer = el('footer'); const fin = el('div', 'in');
    const fnav = el('nav'); fnav.setAttribute('aria-label', 'Rodapé');
    for (const [, txt, href] of MENU) fnav.append(link(href, null, txt));
    fnav.append(link('estatisticas.html#glossario', null, 'Glossário'));
    const linhaFonte = el('span', null, 'Bonde dos Patetas · Servidor de CS2 · Dados do MatchZy');
    const fonte = el('span'); fonte.id = 'fonte'; linhaFonte.append(fonte, ' · Atualizado em ');
    linhaFonte.append(el('span', 'atualizado', '…'), '.');
    fin.append(el('span', 'sl', 'Nenhum pato foi ferido na produção deste site. Só o K/D.'), fnav, linhaFonte,
      el('span', null, 'Site de zoeira entre amigos, sem ligação com nenhum portal, campeonato ou empresa. Rating Pateta é invenção nossa.'));
    footer.append(fin);

    body.prepend(pular, header, faixa, ticker, crumbs, main);
    body.append(footer);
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
  const titulo = (t) => { document.title = (t ? t + ' · ' : '') + 'Bonde dos Patetas'; };

  /** Preenche o ticker. itens: [{ forte, resto, href? }] */
  function definirTicker(itens) {
    const run = $('ticker'); if (!run) return;
    const lista = (oculta) => {
      const ul = el('ul'); if (oculta) ul.setAttribute('aria-hidden', 'true');
      for (const it of itens) {
        const li = el('li');
        const alvo = it.href ? link(it.href) : li;
        if (it.href && oculta) alvo.tabIndex = -1;
        alvo.append(el('b', null, it.forte), it.resto || '');
        if (it.href) li.append(alvo);
        ul.append(li);
      }
      return ul;
    };
    run.classList.remove('parado');
    run.style.animationDuration = Math.max(30, itens.length * 8) + 's';
    run.replaceChildren(lista(false), lista(true));
  }

  function estadoCarregando(main) {
    const d = el('div', 'estado'); d.setAttribute('role', 'status');
    const spin = el('span', 'spin'); spin.setAttribute('aria-hidden', 'true');
    d.append(spin, el('b', null, 'Carregando os números do Bonde…'), el('span', null, 'Contando kills, mortes e desculpas.'));
    main.replaceChildren(d);
  }
  function estadoErro(main, err) {
    const d = el('div', 'estado erro'); d.setAttribute('role', 'alert');
    d.append(el('b', null, 'Não deu para carregar os números'),
      el('span', null, 'O arquivo de dados (data.json) não respondeu ou veio quebrado. Tente recarregar a página daqui a pouco.'),
      el('code', null, String((err && err.message) || err)));
    main.replaceChildren(d);
    for (const s of document.querySelectorAll('.atualizado')) s.textContent = 'indisponível';
    const run = $('ticker'); const ul = el('ul'); ul.append(el('li', null, 'Plantão fora do ar: sem dados, sem fofoca.'));
    run.classList.add('parado'); run.replaceChildren(ul);
  }
  /** Lance isto no render quando o ?id= não existir. */
  class NaoEncontrado extends Error {
    constructor(titulo, texto, volta) { super(titulo); this.titulo = titulo; this.texto = texto; this.volta = volta; }
  }
  function estadoNaoEncontrado(main, e) {
    const d = el('div', 'estado'); d.setAttribute('role', 'alert');
    d.append(el('span', 'grande', '404'), el('b', null, e.titulo), el('span', null, e.texto || 'Esse endereço não leva a lugar nenhum. Nem o pato achou.'));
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
          const atual = M.geradoEm ? fmtDataHora(M.geradoEm) : 'data desconhecida';
          for (const s of document.querySelectorAll('.atualizado')) s.textContent = atual;
          $('fonte').textContent = M.fonte ? ` (${{ mysql: 'banco do servidor', csv: 'arquivos CSV', exemplo: 'exemplo fictício' }[M.fonte] || M.fonte})` : '';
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
    $, el, link, svgEl, num, fInt, fDec, fPct, fSaldo, plural, melhor, pior, topo, hashStr, escolher, params, url, urlJogador, urlPartida, urlMapa,
    // datas
    somaDias, semanaDe, diaDe, mesDe, intervaloSemana, rotuloSemana, rotuloDia, rotuloMes, fmtData, fmtHora, fmtDataHora, fmtCurto, nomeMapa, corCapa,
    // dados
    calcRating, classeRating, agregar, ordenarRanking, ladosPorResultado, filtrarPeriodo, descricaoPeriodo,
    calcularPremios, calcularHall, semanaEmDestaque, calcularMapas, reinados, manchetePartida, manchetes,
    // interface
    avatar, avatarTime, linkJogador, chip, medalha, vazio, caixa, placarEl, linhaResultado, listaResultados, tabela, colunasRanking, blocoPremiosSemana,
    migalhas, titulo, definirTicker, NaoEncontrado, pagina,
    // exposto para testes
    _montarModelo: montarModelo,
  };
})();
