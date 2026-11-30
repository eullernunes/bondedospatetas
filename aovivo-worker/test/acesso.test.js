import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codigoJogador, statusInicial, nomeConvidado } from '../src/acesso.js';

test('codigoJogador é igual ao do exportador do site (Python)', async () => {
  const c = await codigoJogador('76561198125498306', 'sal-de-teste');
  assert.equal(c, 'j2e3b5ecf');
  assert.match(c, /^j[0-9a-f]{8}$/);
});

const base = { steamid: '76561198000000001', codigo: 'jaaaaaaaa', codigosQueJogaram: new Set(['jbbbbbbbb']), adminsIniciais: ['76561198000000009'] };

test('statusInicial: admin inicial entra liberado e admin', () => {
  assert.deepEqual(statusInicial({ ...base, steamid: '76561198000000009' }), { status: 'liberado', admin: true });
});
test('statusInicial: quem já jogou entra liberado', () => {
  assert.deepEqual(statusInicial({ ...base, codigo: 'jbbbbbbbb' }), { status: 'liberado', admin: false });
});
test('statusInicial: quem nunca jogou fica pendente', () => {
  assert.deepEqual(statusInicial(base), { status: 'pendente', admin: false });
});
test('nomeConvidado usa os 4 últimos dígitos', () => {
  assert.equal(nomeConvidado('76561198000001234'), 'Convidado 1234');
});
