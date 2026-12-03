CREATE TABLE folio_tax_drafts (
 account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
 tax_year INTEGER NOT NULL,
 sealed BLOB NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY (account_id, tax_year)
);
--> statement-breakpoint
CREATE TABLE folio_tax_revisions (
 account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
 tax_year INTEGER NOT NULL,
 revision INTEGER NOT NULL,
 sealed BLOB NOT NULL,
 created_at INTEGER NOT NULL,
 PRIMARY KEY (account_id, tax_year, revision)
);
--> statement-breakpoint
CREATE TABLE folio_tax_documents (
 id TEXT PRIMARY KEY NOT NULL,
 account_id TEXT NOT NULL REFERENCES folio_accounts(id) ON DELETE CASCADE,
 tax_year INTEGER NOT NULL,
 digest TEXT NOT NULL,
 meta BLOB NOT NULL,
 bytes BLOB NOT NULL,
 extraction BLOB,
 created_at INTEGER NOT NULL,
 UNIQUE (account_id, tax_year, digest)
);
--> statement-breakpoint
CREATE INDEX folio_tax_documents_owner ON folio_tax_documents(account_id, tax_year);
