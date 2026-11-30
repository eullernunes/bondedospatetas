import { test } from 'node:test';
import assert from 'node:assert/strict';
import { novoIdSessao, hashSessao, cookieSessao, cookieApagar, lerCookie } from '../src/sessao.js';

test('novoIdSessao gera ids longos e diferentes', () => {
  const a = novoIdSessao(), b = novoIdSessao();
  assert.notEqual(a, b);
  assert.ok(a.length >= 43);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
});

test('hashSessao é SHA-256 em hex, estável', async () => {
  assert.equal(await hashSessao('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('cookieSessao tem os atributos de segurança e 30 dias', () => {
  const c = cookieSessao('x');
  assert.match(c, /^bonde_sessao=x;/);
  for (const parte of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=2592000']) assert.ok(c.includes(parte), parte);
});

test('cookieApagar zera o cookie', () => {
  assert.match(cookieApagar(), /^bonde_sessao=;.*Max-Age=0/);
});

test('lerCookie acha o cookie da sessão entre outros', () => {
  assert.equal(lerCookie('a=1; bonde_sessao=abc'), 'abc');
  assert.equal(lerCookie('a=1'), null);
  assert.equal(lerCookie(null), null);
});
