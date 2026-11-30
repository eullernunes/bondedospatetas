-- Banco de acesso do site (D1). Aplicar: npx wrangler d1 execute bonde --file schema.sql [--remote]
CREATE TABLE IF NOT EXISTS usuarios (
  steamid      TEXT PRIMARY KEY,
  codigo       TEXT NOT NULL,
  nome         TEXT NOT NULL,
  status       TEXT NOT NULL CHECK (status IN ('liberado','pendente','recusado','bloqueado')),
  admin        INTEGER NOT NULL DEFAULT 0,
  criado_em    TEXT NOT NULL,
  decidido_por TEXT,
  decidido_em  TEXT
);
CREATE TABLE IF NOT EXISTS sessoes (
  hash      TEXT PRIMARY KEY,
  steamid   TEXT NOT NULL REFERENCES usuarios(steamid),
  criada_em TEXT NOT NULL,
  expira_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_steamid ON sessoes(steamid);
CREATE TABLE IF NOT EXISTS nonces (
  nonce   TEXT PRIMARY KEY,
  visto_em TEXT NOT NULL
);
