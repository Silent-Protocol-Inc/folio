# Implementation Plan: Settings → AI (bring your own model)

## Overview
A self-hosted Folio owner chooses which AI runs Fio: their own Codex (ChatGPT sign-in) or Claude
(Claude subscription) through the host CLIs, any OpenAI-compatible endpoint (Ollama, LM Studio,
vLLM, OpenRouter), or an OpenAI / Anthropic API key. Providers are tried in the owner's order;
the first one that answers wins. Ships to the public repo (PR, on top of the agent work) and to
folio.sansyourways.xyz.

## Architecture decisions
- **Instance-wide, owner-only.** One `folio_ai_settings` row. Members use what the owner set.
  Self-hosting means the owner runs their own subscription for their own instance, which is
  how the Codex and Claude CLIs are meant to be used.
- **Secrets sealed** with AES-256-GCM under `FOLIO_SECRET_KEY` (falls back to `FOLIO_TAX_KEY`).
  Keys are write-only: the API returns `hasKey: true`, never the key.
- **CLI sign-in through the bridge.** The container never holds CLI credentials. The host bridge
  adds `GET /status`, `POST /login/{codex|claude}` (device code / sign-in URL) and
  `POST /login/claude/code` (paste the code back), `POST /logout/{codex|claude}`.
- **OpenAI-compatible calls** go from the server to the owner's URL with
  `response_format: json_schema`. Owner-only setting, so pointing it at localhost is allowed
  (Docker: `host.docker.internal`).
- **Env vars stay as defaults** (`FOLIO_OPENAI_API_KEY`, `FOLIO_ANTHROPIC_API_KEY`,
  `FOLIO_CODEX_SOCKET`), so existing installs keep working with no settings saved.
- Every provider output still goes through `applyOps` + `admissibleWorkspace` + the
  self-correcting retry. A provider changes who answers, never what may be saved.

## Tasks
- [x] 1. Provider registry + `think()` reads the saved order (server/ai-settings.js, agent.js).
      Accept: default order = Codex CLI, Claude CLI, env keys; saved order respected; tests.
- [x] 2. OpenAI-compatible + API-key callers with model fields, sealed keys, migration 0006.
      Accept: Ollama-style mock answers through `think()`; key never in GET response; tests.
- [x] 3. Settings API: GET/PUT `/api/ai-settings`, POST `/api/ai-settings/test`, owner-only.
      Accept: member gets 403; test returns ok/latency/error text; tests.
- [x] 4. Bridge sign-in: status, Codex device auth, Claude sign-in URL + code, sign-out.
      Accept: status reflects host CLIs; login flow verified on this host.
- [ ] 5. Settings → AI page (design-office within Folio's tokens): provider cards, order,
      model, key, URL, Test, sign-in buttons, status. Copy through humanizer.
      Accept: /web-design-guidelines clean, /browser-check 1440/390/light+dark, press gate passes.
- [ ] Checkpoint: npm test, build, press gate, real Codex + Ollama-compatible run.
- [ ] 6. Docs: docs/AI.md (providers, bridge, Ollama in Docker), README, CHANGELOG, .env.example.
- [ ] 8. PUBLIC REPO ONLY (never on folio.sansyourways.xyz): redesign Fio home, side menu and + menu in Folio's own identity (/design-office), on the public branch only: today's
      layout reads as a copy of Dot. Accept: new composition and signature, not Dot's bubbles/pill
      menu/blur header; gates as task 5.
- [ ] 7. Deploy instance (DB backup first); public PR stacked on #23 with the agent commits,
      scanned for private data, user identity only.

## Risks
| Risk | Impact | Mitigation |
|---|---|---|
| Public repo lacks the agent (PR #23 open) | High | PR stacked on #23 carrying agent commits; scan for instance data |
| Claude CLI login flow is interactive | Med | Bridge holds the process, UI posts the pasted code to stdin; fall back to "run on host" instructions |
| Small local models break the JSON schema | Med | Self-correcting retry; settings Test shows the failure |
| Secret key missing on self-host | Med | Refuse to save keys with a clear message; CLI/Ollama-without-key still work |
