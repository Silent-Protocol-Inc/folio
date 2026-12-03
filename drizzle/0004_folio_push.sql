-- Web Push: one row per device subscription, and a log so each reminder goes out once.
CREATE TABLE IF NOT EXISTS folio_push (
  endpoint TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS folio_push_account ON folio_push(account_id);
CREATE TABLE IF NOT EXISTS folio_push_sent (
  account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, key)
);
