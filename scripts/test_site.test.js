// Testes do bonde.js sem navegador. Rodar: node --test scripts/test_site.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function carregarBonde() {
  const ctx = { window: {}, location: { hostname: 'bondedospatetas.com.br', search: '' }, console, Intl, Date, Math, URLSearchParams };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'assets', 'bonde.js'), 'utf8'), ctx);
  return ctx.window.Bonde;
}

const jog = (id, nome, lado, extra = {}) => ({ id, nome, time: lado === 1 ? 'A' : 'B', lado, kills: 10, deaths: 10, damage: 1000, ...extra });
function partida(matchid, lista, extra = {}) {
  return {
    matchid, mapnumber: 0, mapa: 'de_dust2', inicio: '2026-12-01T00:00:00Z', fim: '2026-12-01T00:40:00Z',
    time1: 'A', time2: 'B', placar1: 13, placar2: 7, vencedor: 'A', com_armas: true,
    jogadores: [jog('j1', 'RARE', 1, { facadas: 2 }), jog('j2', 'nagai', 2, { morreu_faca: 2 }), jog('j3', 'Onagro', 2)],
    facadas_lista: lista, ...extra,
  };
}

test('facadas_lista vira lista de jogadores da partida', () => {
  const B = carregarBonde();
  const M = B._montarModelo({ fuso: 'America/Sao_Paulo', partidas: [partida(9, [{ matador: 'j1', vitima: 'j2', round: 7 }, { matador: 'j1', vitima: 'jx', round: 8 }])] });
  const m = M.partidas[0];
  assert.strictEqual(m.facadas.length, 1);
  assert.strictEqual(m.facadas[0].matador.nome, 'RARE');
  assert.strictEqual(m.facadas[0].vitima.nome, 'nagai');
  assert.strictEqual(m.facadas[0].round, 7);
});

test('partida sem facadas_lista tem facadas vazia', () => {
  const B = carregarBonde();
  const p = partida(9, null); delete p.facadas_lista; p.com_armas = false;
  const M = B._montarModelo({ fuso: 'America/Sao_Paulo', partidas: [p] });
  assert.deepStrictEqual([...M.partidas[0].facadas], []);
});

test('manchetes falam de cada facada recente e do campeão de morrer na faca', () => {
  const B = carregarBonde();
  const M = B._montarModelo({ fuso: 'America/Sao_Paulo', partidas: [partida(9, [{ matador: 'j1', vitima: 'j2', round: 7 }, { matador: 'j1', vitima: 'j2', round: 9 }])] });
  const textos = B.manchetes(M).map((h) => h.forte + h.resto);
  assert.strictEqual(textos.filter((t) => t.includes('RARE passa a faca em nagai')).length, 2);
  assert.ok(textos.some((t) => t.includes('nagai') && t.includes('picadinho')), textos.join('\n'));
});

test('textoRelogio: compra, contagem, C4 sem contagem e fim', () => {
  const B = carregarBonde();
  const ini = Date.parse('2026-12-01T22:00:00.000Z');
  assert.strictEqual(B.textoRelogio({ fase: 'compra' }, ini), 'Compra');
  assert.strictEqual(B.textoRelogio({ fase: 'jogando', inicio: '2026-12-01T22:00:00.000Z', tempo: 115 }, ini + 30500), '1:25');
  assert.strictEqual(B.textoRelogio({ fase: 'jogando', inicio: '2026-12-01T22:00:00.000Z', tempo: 115 }, ini + 200000), '0:00');
  assert.strictEqual(B.textoRelogio({ fase: 'c4', inicio: null, tempo: null }, ini), 'C4 plantada');
  assert.strictEqual(B.textoRelogio({ fase: 'fim' }, ini), 'Fim do round');
  assert.strictEqual(B.textoRelogio(null, ini), '');
  assert.strictEqual(B.textoRelogio({ fase: 'jogando', inicio: null, tempo: 115 }, ini), '');
});

test('ranking soma entries de todas as partidas e calcula o aproveitamento', () => {
  const B = carregarBonde();
  const p1 = partida(8, []); p1.jogadores[1].entry_wins = 7; p1.jogadores[1].entry_count = 12;
  const p2 = partida(9, []); p2.jogadores[1].entry_wins = 3; p2.jogadores[1].entry_count = 5;
  p1.jogadores[0].entry_wins = 0; p1.jogadores[0].entry_count = 0; p2.jogadores[0].entry_count = 0;
  const M = B._montarModelo({ fuso: 'America/Sao_Paulo', partidas: [p1, p2] });
  const nagai = M.jogadores.get('j2');
  assert.strictEqual(nagai.entry_wins, 10);
  assert.strictEqual(nagai.entry_count, 17);
  assert.ok(Math.abs(nagai.entry_pct - 100 * 10 / 17) < 1e-9);
  assert.strictEqual(M.jogadores.get('j1').entry_pct, null);
});

// ---------------------------------------------------------------- Raio-X da semana
const base = { assists: 2, head_shot_kills: 5, shots_fired_total: 100, shots_on_target_total: 25, enemies_flashed: 2, flash_count: 2, flash_successes: 2, utility_damage: 0 };
const jr = (id, nome, lado, k, d, dano, extra = {}) => ({ id, nome, time: lado === 1 ? 'A' : 'B', lado, kills: k, deaths: d, damage: dano, ...base, head_shot_kills: Math.round(k / 2), ...extra });
function semana(jogadores) {
  return [{ matchid: 1, mapnumber: 0, mapa: 'de_dust2', inicio: '2026-12-01T00:00:00Z', fim: '2026-12-01T00:40:00Z', time1: 'A', time2: 'B', placar1: 13, placar2: 7, vencedor: 'A', com_armas: true, jogadores }];
}
const QUATRO = [
  jr('jA', 'Ás', 1, 25, 10, 3000, { entry_count: 12, entry_wins: 5 }),
  jr('jB', 'Bom', 1, 20, 12, 2500, { entry_count: 6, entry_wins: 5 }),
  jr('jC', 'Calmo', 2, 10, 18, 1200, { entry_count: 2, entry_wins: 1, assists: 10 }),
  jr('jD', 'Duro', 2, 8, 20, 1000, { entry_count: 3, entry_wins: 1 }),
];
function raioX(jogadores, anterior) {
  const B = carregarBonde();
  const M = B._montarModelo({ fuso: 'America/Sao_Paulo', partidas: semana(jogadores) });
  return B.calcularRaioX(M.partidas, '2026-11-30', M.apelidos, anterior);
}
const de = (cs, id) => cs.find((c) => c.p.id === id);

test('Raio-X: metade de cima do Rating leva paia, a de baixo leva forte', () => {
  const cs = raioX(QUATRO);
  assert.strictEqual(cs.length, 4);
  assert.deepStrictEqual(['jA', 'jB', 'jC', 'jD'].map((id) => de(cs, id).tipo), ['paia', 'paia', 'forte', 'forte']);
  assert.deepStrictEqual([...raioX(QUATRO.slice(0, 3)).map((c) => c.tipo)].sort(), ['forte', 'forte', 'paia']);
  assert.strictEqual(raioX(QUATRO.slice(0, 1))[0].tipo, 'forte');
});

test('Raio-X: quem mais entrega a first kill leva esse paia, com o total real', () => {
  const a = de(raioX(QUATRO), 'jA');
  assert.strictEqual(a.chave, 'first_kill');
  assert.match(a.valor, /\b7\b/);
  assert.ok(a.piada.length > 0);
});

test('Raio-X: o forte é o ponto em que a pessoa mais se destaca', () => {
  assert.strictEqual(de(raioX(QUATRO), 'jC').chave, 'assistencias');
});

test('Raio-X: itens que dependem de ter acontecido não aparecem do nada', () => {
  for (const c of raioX(QUATRO)) assert.ok(!['fogo_amigo', 'picadinho', 'flash_festa', 'clutch_po', 'granada', 'clutches', 'multikills'].includes(c.chave), c.chave);
});

test('Raio-X: não repete o item da semana anterior quando há alternativa', () => {
  const ant = new Map([['jA', { paia: 'first_kill' }], ['jC', { forte: 'assistencias' }]]);
  const cs = raioX(QUATRO, ant);
  assert.notStrictEqual(de(cs, 'jA').chave, 'first_kill');
  assert.notStrictEqual(de(cs, 'jC').chave, 'assistencias');
});

test('paginar corta a lista em páginas e limita a página pedida', () => {
  const B = carregarBonde();
  const l = Array.from({ length: 23 }, (_, i) => i);
  const p1 = B.paginar(l, 1, 10);
  assert.deepStrictEqual([...p1.itens], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.strictEqual(p1.pagina, 1); assert.strictEqual(p1.paginas, 3);
  assert.deepStrictEqual([...B.paginar(l, 3, 10).itens], [20, 21, 22]);
  assert.strictEqual(B.paginar(l, 99, 10).pagina, 3);
  assert.strictEqual(B.paginar(l, 'x', 10).pagina, 1);
  assert.strictEqual(B.paginar(l, -2, 10).pagina, 1);
  const vazio = B.paginar([], 2, 10);
  assert.strictEqual(vazio.paginas, 1); assert.strictEqual(vazio.pagina, 1); assert.strictEqual(vazio.itens.length, 0);
});
