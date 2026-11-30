import { test } from 'node:test';
import assert from 'node:assert/strict';
import { urlEntrarSteam, verificarRetornoSteam, voltaSegura } from '../src/steam.js';

const RETORNO = 'https://api.bondedospatetas.com.br/auth/retorno';
const SEL = 'http://specs.openid.net/auth/2.0/identifier_select';

test('urlEntrarSteam monta o pedido checkid_setup para a Steam', () => {
  const u = new URL(urlEntrarSteam(RETORNO, 'https://api.bondedospatetas.com.br'));
  assert.equal(u.origin + u.pathname, 'https://steamcommunity.com/openid/login');
  assert.equal(u.searchParams.get('openid.mode'), 'checkid_setup');
  assert.equal(u.searchParams.get('openid.ns'), 'http://specs.openid.net/auth/2.0');
  assert.equal(u.searchParams.get('openid.return_to'), RETORNO);
  assert.equal(u.searchParams.get('openid.realm'), 'https://api.bondedospatetas.com.br');
  assert.equal(u.searchParams.get('openid.identity'), SEL);
  assert.equal(u.searchParams.get('openid.claimed_id'), SEL);
});

function resposta(extra = {}) {
  return new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'id_res',
    'openid.op_endpoint': 'https://steamcommunity.com/openid/login',
    'openid.claimed_id': 'https://steamcommunity.com/openid/id/76561198000000001',
    'openid.identity': 'https://steamcommunity.com/openid/id/76561198000000001',
    'openid.return_to': RETORNO,
    'openid.response_nonce': '2026-11-30T20:00:00Zabc',
    'openid.assoc_handle': '1234567890',
    'openid.signed': 'signed,op_endpoint,claimed_id,identity,return_to,response_nonce,assoc_handle',
    'openid.sig': 'assinatura',
    ...extra,
  });
}
function steamFalsa(valido) {
  const chamadas = [];
  const fn = async (url, init) => { chamadas.push({ url, init }); return new Response(`ns:http://specs.openid.net/auth/2.0\nis_valid:${valido}\n`); };
  return { fn, chamadas };
}

test('verificarRetornoSteam aceita a resposta que a Steam confirma', async () => {
  const s = steamFalsa(true);
  assert.equal(await verificarRetornoSteam(resposta(), RETORNO, s.fn), '76561198000000001');
  assert.equal(s.chamadas.length, 1);
  assert.equal(s.chamadas[0].url, 'https://steamcommunity.com/openid/login');
  assert.equal(s.chamadas[0].init.method, 'POST');
  const corpo = new URLSearchParams(String(s.chamadas[0].init.body));
  assert.equal(corpo.get('openid.mode'), 'check_authentication');
  assert.equal(corpo.get('openid.sig'), 'assinatura');
});

test('verificarRetornoSteam recusa quando a Steam diz is_valid:false', async () => {
  assert.equal(await verificarRetornoSteam(resposta(), RETORNO, steamFalsa(false).fn), null);
});

test('verificarRetornoSteam recusa claimed_id de outro domínio sem chamar a Steam', async () => {
  const s = steamFalsa(true);
  const p = resposta({ 'openid.claimed_id': 'https://evil.com/openid/id/76561198000000001' });
  assert.equal(await verificarRetornoSteam(p, RETORNO, s.fn), null);
  assert.equal(s.chamadas.length, 0);
});

test('verificarRetornoSteam recusa return_to trocado', async () => {
  const p = resposta({ 'openid.return_to': 'https://evil.com/retorno' });
  assert.equal(await verificarRetornoSteam(p, RETORNO, steamFalsa(true).fn), null);
});

test('verificarRetornoSteam recusa op_endpoint diferente', async () => {
  const p = resposta({ 'openid.op_endpoint': 'https://evil.com/openid/login' });
  assert.equal(await verificarRetornoSteam(p, RETORNO, steamFalsa(true).fn), null);
});

test('verificarRetornoSteam recusa login cancelado', async () => {
  const p = resposta({ 'openid.mode': 'cancel' });
  assert.equal(await verificarRetornoSteam(p, RETORNO, steamFalsa(true).fn), null);
});

test('voltaSegura só aceita caminho do próprio site', () => {
  assert.equal(voltaSegura('/ao-vivo'), '/ao-vivo');
  assert.equal(voltaSegura('//evil.com'), '/');
  assert.equal(voltaSegura('https://evil.com'), '/');
  assert.equal(voltaSegura(null), '/');
});

import { nonceRecente } from '../src/steam.js';
test('nonceRecente aceita nonce dos últimos minutos e recusa velho, futuro ou sem data', () => {
  const agora = Date.parse('2026-11-30T20:10:00Z');
  assert.equal(nonceRecente('2026-11-30T20:08:00Zabc', agora), true);
  assert.equal(nonceRecente('2026-11-30T19:50:00Zabc', agora), false); // 20 min atrás
  assert.equal(nonceRecente('2026-11-30T20:15:00Zabc', agora), false); // 5 min no futuro
  assert.equal(nonceRecente('semdata', agora), false);
  assert.equal(nonceRecente(null, agora), false);
});
