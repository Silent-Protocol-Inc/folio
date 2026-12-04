-- Settings → AI: which models answer Fio and in what order. One row per instance; API keys inside are sealed.
CREATE TABLE IF NOT EXISTS folio_ai_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  settings TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
