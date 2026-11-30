import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('produção só confia no site de verdade (ORIGENS do wrangler.jsonc)', () => {
  const texto = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const cfg = JSON.parse(texto);
  assert.equal(cfg.vars.ORIGENS, 'https://bondedospatetas.com.br');
  assert.equal(cfg.vars.DEV, undefined);
  assert.equal(cfg.vars.STEAM_FAKE, undefined);
});
