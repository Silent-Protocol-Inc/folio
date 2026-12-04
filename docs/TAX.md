# SPT Coretax assistant

The `#tax` page prepares the Indonesian annual income tax return (SPT Tahunan PPh Orang Pribadi) in Coretax. You
upload your documents, review the values, then follow a guided walkthrough. Each step has a copy button beside every
Coretax value. Folio never signs, submits or pays anything. Filing stays manual in Coretax.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `FOLIO_TAX_KEY` | yes | 32 random bytes, base64. AES-256-GCM key for tax drafts, revisions and uploaded documents. Without it the tax API answers 503 and stores nothing. |
| Codex settings (`FOLIO_CODEX_*`) | no | When the Codex bridge or CLI is configured, a document can be read with Codex (PDF pages via `pdftoppm`, HEIC via `convert` on the bridge host). Without it, values are entered by hand. |

Generate a key with `openssl rand -base64 32`. Keep it with your backups: a database backup without the key cannot be
decrypted. Rotating the key makes existing tax data unreadable, so export each year first.

## Data model and privacy

- Tax data is stored apart from the workspace JSON (`drizzle/0002_folio_tax.sql`), so it never reaches workspace
  exports or the workspace assistant.
- Drafts, every revision and document bytes are sealed with AES-256-GCM. The account id, year and purpose are bound as
  additional data. Duplicate uploads are detected with an HMAC of the file, not a plain hash.
- Every query is scoped to the signed-in account. Document files are served only to their owner, with a sandbox CSP.
- Coretax passwords, OTPs and signing passphrases are never asked for or stored.
- Reading a document sends its page images to the configured AI processor (OpenAI through Codex). The page discloses
  this and asks for consent once per session. The model output is restricted to a JSON schema; unknown kinds and keys
  are dropped, and every value lands as "extracted" until you confirm it. Only confirmed values can be copied.
- Money is stored as integer sen. A missing value is `null`, never 0, and an incomplete return is never shown as Nihil.

## Annual update procedure (release gate)

Rules and field mappings live in `public/tax-registry.js`:

1. Check the year's SPT form against DJP sources (pajak.go.id, the current PER on the Coretax SPT). Compare every
   label, section and attachment in `RECORDS`, `QUESTIONS` and `buildSteps` with the live Coretax screens.
2. Check rates and PTKP in `RULES`. Add a new rule set when the law changes, and record each source URL with its
   `checkedAt` date. `ruleFor(year)` picks the rule for a tax year.
3. Only after that check, set `REGISTRY.verified = { taxYear, checkedAt, sources }` and bump `REGISTRY.version`. Until
   then the page shows the "Check before you file" banner for that year.
4. Add a synthetic case for any changed arithmetic to `test/tax.test.mjs`, then run `npm test`.

Current state: the mapping follows Coretax screens observed for tax year 2025 and has not been verified against the
2026 form. Brackets come from UU HPP (UU 7/2021) and PTKP from PMK 101/PMK.010/2016.
