-- Milestone 2 hardening.
-- * payload_hash: a resubmitted UUID with different content is rejected (409), not silently merged.
-- * Outbox leases: rows are claimed atomically (status 'delivering' + lease_until + claim_token)
--   so two concurrent runners can never deliver the same row at the same time, and a runner
--   that dies mid-delivery releases the row automatically when its lease expires.
-- * ack_log: per-recipient throttle for customer acknowledgment emails (stores a salted hash only).
ALTER TABLE leads ADD COLUMN payload_hash TEXT;
ALTER TABLE outbox ADD COLUMN lease_until TEXT;
ALTER TABLE outbox ADD COLUMN claim_token TEXT;
CREATE INDEX IF NOT EXISTS outbox_lease ON outbox (status, lease_until);
CREATE TABLE IF NOT EXISTS ack_log (
  lead_id TEXT PRIMARY KEY,          -- a retried delivery for the same lead reuses its reservation
  recipient_hash TEXT NOT NULL,
  sent_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ack_log_recipient ON ack_log (recipient_hash, sent_at);
