import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decisaoAdmin } from '../src/admin.js';

const admin = { steamid: '76561198000000009', status: 'liberado', admin: true };
const pendente = { steamid: '76561198000000002', status: 'pendente', admin: false };
const membro = { steamid: '76561198000000003', status: 'liberado', admin: false };

test('admin não pode tirar o próprio admin', () => {
  assert.equal(decisaoAdmin(admin, admin, 'tirar_admin').ok, false);
});
test('admin não pode se bloquear nem se recusar', () => {
  assert.equal(decisaoAdmin(admin, admin, 'bloquear').ok, false);
  assert.equal(decisaoAdmin(admin, admin, 'recusar').ok, false);
});
test('liberar um pendente deixa liberado e registra quem decidiu', () => {
  const r = decisaoAdmin(admin, pendente, 'liberar');
  assert.equal(r.ok, true);
  assert.equal(r.campos.status, 'liberado');
  assert.equal(r.campos.decidido_por, admin.steamid);
  assert.ok(r.campos.decidido_em);
});
test('quem não é admin não decide nada', () => {
  assert.equal(decisaoAdmin(membro, pendente, 'liberar').ok, false);
});
test('tornar admin só vale para quem está liberado', () => {
  assert.equal(decisaoAdmin(admin, pendente, 'tornar_admin').ok, false);
  assert.deepEqual(decisaoAdmin(admin, membro, 'tornar_admin').campos.admin, true);
});
test('bloquear tira o admin junto', () => {
  const outroAdmin = { ...membro, admin: true };
  const r = decisaoAdmin(admin, outroAdmin, 'bloquear');
  assert.equal(r.campos.status, 'bloqueado');
  assert.equal(r.campos.admin, false);
});
test('ação desconhecida é recusada', () => {
  assert.equal(decisaoAdmin(admin, membro, 'apagar_tudo').ok, false);
});
