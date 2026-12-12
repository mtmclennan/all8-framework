-- Milestone 3: observable delivery.
-- * idempotency_key: a UUID per outbox row, reused on every retry of that row
--   (Brevo deduplicates repeats of the same key for 30 minutes).
-- * provider_ref / provider_status: what the provider said (accepted message id,
--   later reconciled to delivered/bounced/blocked). Acceptance is not delivery.
-- * outbox_attempts: one row per attempt for audit and troubleshooting.
ALTER TABLE outbox ADD COLUMN idempotency_key TEXT;
ALTER TABLE outbox ADD COLUMN last_attempt_at TEXT;
ALTER TABLE outbox ADD COLUMN provider_ref TEXT;
ALTER TABLE outbox ADD COLUMN provider_status TEXT;
UPDATE outbox SET idempotency_key = lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-4' || substr(hex(randomblob(2)), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))) WHERE idempotency_key IS NULL;
CREATE TABLE IF NOT EXISTS outbox_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  outbox_id INTEGER NOT NULL,
  lead_id TEXT NOT NULL,
  destination TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  at TEXT NOT NULL,
  outcome TEXT NOT NULL,             -- delivered | retry | failed | lease_lost | manual_replay
  error TEXT,
  provider_ref TEXT
);
CREATE INDEX IF NOT EXISTS outbox_attempts_lead ON outbox_attempts (lead_id);
CREATE INDEX IF NOT EXISTS outbox_pending_age ON outbox (status, next_attempt_at);
