CREATE TABLE folio_chats (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
 title TEXT NOT NULL,
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX folio_chats_owner ON folio_chats(account_id, updated_at);
--> statement-breakpoint
CREATE TABLE folio_chat_messages (
 id TEXT PRIMARY KEY,
 chat_id TEXT NOT NULL REFERENCES folio_chats(id) ON DELETE CASCADE,
 role TEXT NOT NULL,
 text TEXT NOT NULL,
 meta TEXT,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX folio_chat_messages_chat ON folio_chat_messages(chat_id, created_at);
--> statement-breakpoint
CREATE TABLE folio_agent_memory (
 id TEXT PRIMARY KEY,
 account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
 text TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX folio_agent_memory_owner ON folio_agent_memory(account_id, created_at);
