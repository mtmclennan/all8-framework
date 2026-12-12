-- Durable lead capture. A lead is acknowledged to the visitor only after this
-- insert succeeds; every notification/CRM delivery is a separate outbox row
-- retried by the scheduled handler until it succeeds or is marked failed.
CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,               -- client submission UUID (idempotency key)
  site_id TEXT NOT NULL,
  form_type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  payload TEXT NOT NULL,             -- NormalizedLead JSON (contains personal data)
  ip_hash TEXT,                      -- salted SHA-256, for abuse review only
  purge_after TEXT NOT NULL          -- retention: rows past this date are deleted
);
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id TEXT NOT NULL REFERENCES leads(id),
  destination TEXT NOT NULL,         -- adapter name, e.g. "email:internal", "webhook"
  status TEXT NOT NULL DEFAULT 'pending', -- pending | delivered | failed
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  delivered_at TEXT,
  UNIQUE (lead_id, destination)
);
CREATE INDEX IF NOT EXISTS outbox_due ON outbox (status, next_attempt_at);
CREATE INDEX IF NOT EXISTS leads_purge ON leads (purge_after);
