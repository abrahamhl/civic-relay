-- Auditoría P1-4: firma de alertas verificable de forma estable por terceros.
-- La clave del servidor deja de ser efímera por arranque: se persiste y se identifica con un
-- `kid` (huella RFC 7638 de la JWK pública). Cada alerta guarda el `kid` con el que se firmó.
CREATE TABLE server_signing_keys (
  kid          TEXT PRIMARY KEY,
  purpose      TEXT NOT NULL CHECK (purpose IN ('ALERT_SIGNING')),
  public_jwk   TEXT NOT NULL,
  private_pem  TEXT,                 -- NULL cuando la clave privada se inyecta por entorno (SENDA_ALERT_SIGNING_KEY_PEM)
  created_at   INTEGER NOT NULL,
  retired_at   INTEGER
);
ALTER TABLE alerts ADD COLUMN signing_kid TEXT REFERENCES server_signing_keys(kid);
