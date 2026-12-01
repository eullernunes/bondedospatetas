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
