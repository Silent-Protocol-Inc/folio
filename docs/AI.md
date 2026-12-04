# AI for Fio

Fio, the chat on Folio's home screen, needs a model to answer. An owner picks which ones in
**Settings → AI settings**. Folio asks them in the order shown and uses the first one that
answers. Members use whatever the owner set.

Whatever model answers, every change it proposes still goes through Folio's own checks before
it is saved. If a change fails a check, the model is told exactly what failed and gets two more
tries. A model decides who answers; it never decides what may be saved.

## Providers

| Provider | What you need | Reads photos and PDFs |
|---|---|---|
| Codex | The Codex CLI on the server, signed in with your ChatGPT plan, and the Folio bridge running | Yes |
| Claude | Claude Code on the server, signed in with your Claude plan, and the Folio bridge running | Yes |
| Local model | Any OpenAI-compatible address: Ollama, LM Studio, vLLM, OpenRouter. Key optional | No (the next provider takes those) |
| OpenAI | An OpenAI API key | No |
| Anthropic | An Anthropic API key | No |

With nothing saved, Folio behaves as before: Codex, then Claude, then any API keys set in the
environment (`FOLIO_OPENAI_API_KEY`, `FOLIO_ANTHROPIC_API_KEY`).

Each card has a **Test** button that sends a tiny request and shows how long the answer took, or
why there was none.

## Your own Codex or Claude plan

Self-hosting Folio means you run it for yourself, so signing the server in to your own ChatGPT
or Claude plan is how these CLIs are meant to be used.

1. Install the CLI on the host: `npm i -g @openai/codex` and/or `npm i -g @anthropic-ai/claude-code`.
2. Run the Folio bridge on the host (it gives the container access to the CLIs through a
   private Unix socket, so CLI credentials never enter the container):
   `FOLIO_CODEX_SOCKET=/run/folio/codex.sock node scripts/codex-bridge.mjs` (a systemd unit is
   the usual way), and set `FOLIO_CODEX_SOCKET` for the app to the same path.
3. In Settings → AI settings, press **Sign in** on Codex or Claude.
   - Codex shows a link and a one-time code. Open the link, sign in to ChatGPT, enter the code.
     ChatGPT may also ask for a 6-digit code from your email or authenticator app first.
   - Claude shows a link. Sign in, copy the code the page gives you, paste it into Folio and
     press **Finish sign-in**.

**Signing in replaces the server's current sign-in for that CLI**, and the old one stops
working at once. Anything else on the same server that uses that CLI is signed in to the new
account too. Folio asks you to confirm first.

You can also sign in on the host instead: `codex login --device-auth` or `claude auth login`.

## Ollama and other local models

Use the address of the OpenAI-compatible API, ending in `/v1`:

| Where Ollama runs | Address |
|---|---|
| Same machine, Folio run with `node` | `http://localhost:11434/v1` |
| Same machine, Folio in Docker | `http://host.docker.internal:11434/v1` (add `extra_hosts: ["host.docker.internal:host-gateway"]` on Linux) |
| Another machine | its address, e.g. `http://192.168.1.20:11434/v1` (start Ollama with `OLLAMA_HOST=0.0.0.0`) |

Set the model to one you have pulled (`ollama pull llama3.2`). Small models sometimes return
JSON Folio can't use; the retries help, and Test shows the problem. Models of 8B parameters and
up work noticeably better. Only owners can set this address, because the Folio server makes the
request.

## API keys

Keys are encrypted with AES-256-GCM before they are stored and are never sent back to the
browser (the page only shows "Key saved"). Saving a key needs a server secret:

```sh
# 32 random bytes, base64
FOLIO_SECRET_KEY=$(openssl rand -base64 32)
```

Without `FOLIO_SECRET_KEY` Folio falls back to `FOLIO_TAX_KEY`. If neither is set, Folio refuses
to save keys; sign-ins and keyless local models still work. Changing the secret makes stored
keys unreadable, so add them again after rotating it.

## API

Owner only. `GET /api/ai-settings` returns the order, each provider's settings (`hasKey`, never
the key) and the CLI sign-in status. `PUT /api/ai-settings` saves; a blank `key` keeps the stored
one and `key: null` removes it. `POST /api/ai-settings/test` with `{"provider":"compatible"}`
runs a test. `POST /api/ai-settings/login|finish|logout/{codex|claude}` drive the sign-in
through the bridge.
