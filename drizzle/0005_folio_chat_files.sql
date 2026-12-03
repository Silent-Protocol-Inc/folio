-- The latest photos or PDFs of a chat, kept 24 hours so follow-up messages can still look at them.
CREATE TABLE IF NOT EXISTS folio_chat_files (
  id TEXT PRIMARY KEY NOT NULL,
  chat_id TEXT NOT NULL REFERENCES folio_chats(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS folio_chat_files_chat ON folio_chat_files(chat_id);
