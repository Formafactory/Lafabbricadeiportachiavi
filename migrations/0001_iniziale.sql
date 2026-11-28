-- Database D1 "fabbrica": ordini e richieste di progetto.
-- Importi in centesimi di euro. Date in UTC (ISO 8601).

CREATE TABLE IF NOT EXISTS ordini (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  codice              TEXT NOT NULL UNIQUE,                       -- es. FP-7K3QX9 (mostrato al cliente)
  creato_il           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  stato               TEXT NOT NULL DEFAULT 'nuovo'
                      CHECK (stato IN ('nuovo', 'bozza_inviata', 'in_produzione', 'spedito')),
  modello             TEXT NOT NULL,
  quantita            INTEGER NOT NULL,
  prezzo_unitario_cent INTEGER NOT NULL,
  merce_cent          INTEGER NOT NULL,
  spedizione_cent     INTEGER NOT NULL,
  totale_cent         INTEGER NOT NULL,                           -- ricalcolato dal server dalla configurazione
  colori              TEXT NOT NULL DEFAULT '',
  ragione_sociale     TEXT NOT NULL,
  partita_iva         TEXT NOT NULL,
  sdi_pec             TEXT NOT NULL,
  indirizzo           TEXT NOT NULL,
  email               TEXT NOT NULL,
  telefono            TEXT NOT NULL,
  note                TEXT NOT NULL DEFAULT '',
  logo_chiave         TEXT NOT NULL,                              -- chiave nello spazio file R2
  logo_nome           TEXT NOT NULL,
  logo_tipo           TEXT NOT NULL,
  logo_dimensione     INTEGER NOT NULL,
  privacy_il          TEXT NOT NULL,                              -- quando il cliente ha dato il consenso
  email_notifica_ok   INTEGER NOT NULL DEFAULT 0,                 -- 1 = email a noi inviata
  email_cliente_ok    INTEGER NOT NULL DEFAULT 0,                 -- 1 = conferma al cliente inviata
  -- Riservati alla seconda fase (Stripe Checkout): oggi sempre vuoti.
  pagamento_stato     TEXT,
  stripe_sessione     TEXT
);
CREATE INDEX IF NOT EXISTS idx_ordini_creato ON ordini (creato_il DESC);
CREATE INDEX IF NOT EXISTS idx_ordini_stato ON ordini (stato);

CREATE TABLE IF NOT EXISTS richieste (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  codice              TEXT NOT NULL UNIQUE,                       -- es. PR-4M8WZ2
  creato_il           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  stato               TEXT NOT NULL DEFAULT 'nuovo'
                      CHECK (stato IN ('nuovo', 'contattato', 'chiuso')),
  nome                TEXT NOT NULL,
  azienda             TEXT NOT NULL,
  email               TEXT NOT NULL,
  telefono            TEXT NOT NULL,
  descrizione         TEXT NOT NULL,
  quantita            INTEGER NOT NULL,
  privacy_il          TEXT NOT NULL,
  email_notifica_ok   INTEGER NOT NULL DEFAULT 0,
  email_cliente_ok    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_richieste_creato ON richieste (creato_il DESC);

CREATE TABLE IF NOT EXISTS allegati (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  richiesta_id        INTEGER NOT NULL REFERENCES richieste (id) ON DELETE CASCADE,
  chiave              TEXT NOT NULL,
  nome                TEXT NOT NULL,
  tipo                TEXT NOT NULL,
  dimensione          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_allegati_richiesta ON allegati (richiesta_id);
