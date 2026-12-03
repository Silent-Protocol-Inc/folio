# Folio agent (home chat)

The home page (`#home`) is a chat with Folio. Tell it what happened ("add salary Rp 10.000.000 to MyBCA",
"paid Spotify with GoPay", "set a food budget of Rp 2.000.000") and it changes the workspace for you.

## How it works

- `POST /api/agent` sends the message, the workspace revision, the persona and the browser time zone.
- The server builds a compact view of the workspace (every record, the latest 80 transactions), the last 8 chat
  messages and the saved memory, and asks Codex (`FOLIO_CODEX_MODEL`, default `gpt-5.6-luna`, low reasoning).
  If Codex is not configured, fails or returns unusable JSON, it asks Claude (`FOLIO_CLAUDE_MODEL`, default
  `claude-haiku-5-5`): first the Claude Code CLI signed in on the bridge host (`FOLIO_CLAUDE_BIN`, no API key,
  no tools, no session kept; the bridge unit needs write access to `~/.claude` and `~/.claude.json`), then
  `FOLIO_ANTHROPIC_API_KEY` if set.
- The model returns a reply and a list of operations (`add`, `update`, `append`, `delete`, `settings`,
  `remember`, `forget`). `server/agent.js` applies them to a copy, fills defaults, resolves account names and
  checks the result with `admissibleWorkspace()` before saving with the revision check.
- Adds and updates apply at once and can be undone from the chat while nothing else has changed since.
  Deletes are held until you tap Delete.
- Accounts, passwords, passkeys and sessions live outside the workspace, so the agent cannot reach them.

## Personas

Fio (signature), The Boss, Late Night, Millennial and The Butler. Each is an original character; the persona
changes only the tone. The choice is stored in the browser.

## Memory

The agent saves short lasting facts (payday, which account salary lands in, goals) in `folio_agent_memory`,
per account, and reads them on every request. Text that looks like a password, PIN, OTP or card number is
never stored. See and delete them from the drawer (bookmark icon) or say "forget …".

## Data

Chats and messages are stored per account in `folio_chats` and `folio_chat_messages`
(`drizzle/0003_folio_chats.sql`). An undo snapshot of the previous workspace is kept in the message row and
is never sent to the browser. Deleting the account deletes its chats and memory.

## Proactive by default, web search, attachments (2026-12-04)

- A transaction on an account that does not exist creates that account (type guessed: cash, e-money or bank) and the
  change list shows it. The same rule, in the prompt, covers subscriptions, debts, goals, budgets and investments:
  create what the user refers to, then act on it, and name every assumption in the reply.
- Common field-name drift from the model (`name`, `nextDueDate`, `label`, `total`) is mapped before records are saved.
- Turns without attachments may search the web (Codex `web_search="live"`, Claude `WebSearch`/`WebFetch`).
- Up to 3 photos or PDFs per message (8 MB each; photos are downscaled to 2000 px JPEG in the browser). Only file names
  are stored. A turn with attachments never browses, so text inside a document cannot leak data through a search.
- The Claude CLI runs isolated from the host owner's Claude Code setup: `--setting-sources ''`,
  `--disable-slash-commands`, `--strict-mcp-config`, its own `--system-prompt`, cwd in a temp directory.
- Not offered on purpose: shell, host files, connectors (mail, drive) and image generation.

## Finance playbooks (Open Accountant skills)

19 MIT-licensed skills from github.com/openaccountant/skills are vendored in `server/skills/openaccountant/`
(LICENSE + NOTICE with the commit). `scripts/vendor-skills.mjs` turns them into `server/skills/openaccountant.js`.
`pickSkills(message)` routes each message by English/Indonesian keywords to at most two playbooks; `skillPrompt()`
adds their Overview/Workflow/Notes to the prompt, with Wilson tools replaced by the workspace JSON, IDR money and
no US tax rules. US-only skills (tax prep, 1099, state tax, mileage, sales tax) were left out. The reply's footer
names the skills used.

Debt field drift is mapped: `balance` -> `amount`, `lender`/`creditor` -> `source`; interest rate and minimum
payment go into the debt's note so payoff plans can read them.

## Chat memory and earlier files

Each turn sends the chat's last 40 messages (each cut to 2,000 characters, newest kept first within ~24k characters).
A chat's latest attachments are kept in `folio_chat_files` for 24 hours (replaced by the next attachment, deleted
with the chat) and re-sent on follow-up turns, so "the amount on the screenshot" works without resending.
