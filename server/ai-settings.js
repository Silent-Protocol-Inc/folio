/*
 * Settings → AI: which models answer Fio, in which order. One instance-wide row, managed by an owner.
 *
 * Providers
 *   codex      Codex CLI on the host, signed in with the owner's ChatGPT plan (through the bridge)
 *   claude     Claude Code CLI on the host, signed in with the owner's Claude plan (through the bridge)
 *   compatible Any OpenAI-compatible endpoint: Ollama, LM Studio, vLLM, OpenRouter (optional key)
 *   openai     OpenAI API key
 *   anthropic  Anthropic API key
 *
 * API keys are sealed with AES-256-GCM under FOLIO_SECRET_KEY (or FOLIO_TAX_KEY) and never leave the server.
 * With nothing saved, Folio keeps its old behaviour: Codex CLI, Claude CLI, then the env API keys.
 */
export const PROVIDERS = ['codex', 'claude', 'compatible', 'openai', 'anthropic'];
export const LABEL = { codex: 'Codex', claude: 'Claude', compatible: 'Local model', openai: 'OpenAI', anthropic: 'Anthropic' };
const DEFAULT_MODEL = { codex: 'gpt-5.6-luna', claude: 'claude-haiku-5-5', compatible: 'llama3.2', openai: 'gpt-5.6-luna', anthropic: 'claude-haiku-5-5' };
const MODEL = /^[\w.:/@-]{1,80}$/;

export function defaults() {
  return { order: [...PROVIDERS], providers: Object.fromEntries(PROVIDERS.map(p => [p, { enabled: p === 'codex' || p === 'claude', model: '' }])) };
}

// ---- sealed keys -------------------------------------------------------------------------------
let cache;
async function keyOf(env) {
  const raw64 = env.FOLIO_SECRET_KEY || env.FOLIO_TAX_KEY || '';
  if (cache?.raw === raw64) return cache.key;
  let raw;
  try { raw = Uint8Array.from(atob(String(raw64).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); } catch { raw = new Uint8Array(); }
  const key = raw.length === 32 ? await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']) : null;
  cache = { raw: raw64, key };
  return key;
}
const b64 = bytes => btoa(String.fromCharCode(...bytes));
const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
export async function sealSecret(env, provider, text) {
  const key = await keyOf(env);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode('folio-ai:' + provider) }, key, new TextEncoder().encode(text)));
  return b64(iv) + '.' + b64(out);
}
async function openSecret(env, provider, sealed) {
  const key = await keyOf(env);
  if (!key || typeof sealed !== 'string' || !sealed.includes('.')) return '';
  const [iv, data] = sealed.split('.');
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: new TextEncoder().encode('folio-ai:' + provider) }, key, unb64(data))); } catch { return ''; }
}

// ---- storage -----------------------------------------------------------------------------------
export async function loadSettings(db, prepare) {
  const row = await prepare(db, 'SELECT settings FROM folio_ai_settings WHERE id=1').first().catch(() => null);
  const saved = row?.settings ? JSON.parse(row.settings) : null;
  const base = defaults();
  if (!saved) return base;
  const order = [...(saved.order ?? []).filter(p => PROVIDERS.includes(p)), ...PROVIDERS.filter(p => !(saved.order ?? []).includes(p))];
  return { order, providers: Object.fromEntries(PROVIDERS.map(p => [p, { ...base.providers[p], ...(saved.providers?.[p] ?? {}) }])) };
}

/** What the browser sees: never a key, only whether one is stored. */
export function publicSettings(s, env) {
  return {
    order: s.order,
    secretsReady: Boolean(env.FOLIO_SECRET_KEY || env.FOLIO_TAX_KEY),
    providers: Object.fromEntries(PROVIDERS.map(p => {
      const { key, ...rest } = s.providers[p];
      return [p, { ...rest, label: LABEL[p], defaultModel: DEFAULT_MODEL[p], hasKey: Boolean(key) || (p === 'openai' && !!env.FOLIO_OPENAI_API_KEY) || (p === 'anthropic' && !!env.FOLIO_ANTHROPIC_API_KEY) }];
    })),
  };
}

/** Merges a PUT body into the saved settings. Returns {settings} or {error}. A blank key keeps the old one; key:null removes it. */
export async function mergeSettings(env, current, body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid settings.' };
  const next = structuredClone(current);
  if (Array.isArray(body.order)) {
    const order = body.order.filter(p => PROVIDERS.includes(p));
    if (new Set(order).size !== order.length) return { error: 'Each provider can appear once.' };
    next.order = [...order, ...PROVIDERS.filter(p => !order.includes(p))];
  }
  for (const p of PROVIDERS) {
    const b = body.providers?.[p];
    if (!b || typeof b !== 'object') continue;
    const cur = next.providers[p];
    if (b.enabled !== undefined) cur.enabled = b.enabled === true;
    if (b.model !== undefined) {
      const m = String(b.model).trim();
      if (m && !MODEL.test(m)) return { error: LABEL[p] + ': model names use letters, numbers and . : / @ - _ only.' };
      cur.model = m;
    }
    if (p === 'compatible' && b.url !== undefined) {
      const u = String(b.url).trim();
      if (u) { let url; try { url = new URL(u); } catch { return { error: 'Local model: enter a full address, for example http://localhost:11434/v1' }; }
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return { error: 'Local model: the address must start with http:// or https:// and hold no password.' }; }
      cur.url = u.replace(/\/+$/, '');
    }
    if (['compatible', 'openai', 'anthropic'].includes(p) && b.key !== undefined) {
      if (b.key === null) delete cur.key;
      else if (String(b.key).trim()) {
        const sealed = await sealSecret(env, p, String(b.key).trim());
        if (!sealed) return { error: 'API keys need FOLIO_SECRET_KEY set on the server (32 random bytes, base64). See docs/AI.md.' };
        cur.key = sealed;
      }
    }
  }
  if (next.providers.compatible.enabled && !next.providers.compatible.url) return { error: 'Local model: add its address first.' };
  return { settings: next };
}

export async function saveSettings(db, prepare, settings) {
  await prepare(db, 'INSERT INTO folio_ai_settings(id,settings,updated_at) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET settings=excluded.settings,updated_at=excluded.updated_at', JSON.stringify(settings), Math.floor(Date.now() / 1000)).run();
}

// ---- calling a provider ------------------------------------------------------------------------
const text = r => r;
async function post(url, headers, body, ms = 120000) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!res.ok) { const detail = (await res.text().catch(() => '')).slice(0, 200); throw Error(res.status + (detail ? ' ' + detail : '')); }
  return res.json();
}

/**
 * The ordered list of callers to try. Each is {id, label, call(prompt, files)} returning raw JSON text or null
 * when that provider can't take the request (not set up, or attachments it can't read).
 */
export async function providerChain(env, settings, schema) {
  const chain = [];
  for (const p of settings.order) {
    const cfg = settings.providers[p];
    if (!cfg?.enabled) continue;
    const model = cfg.model || '';
    if (p === 'codex' || p === 'claude') {
      if (typeof env.FOLIO_CODEX_RUN !== 'function' || (p === 'claude' && env.FOLIO_CLAUDE_CLI === 'off')) continue;
      chain.push({ id: p, label: LABEL[p], call: (prompt, files) => env.FOLIO_CODEX_RUN(prompt, p === 'claude' ? 'claude-agent' : 'agent', files, model || undefined) });
    } else if (p === 'compatible') {
      if (!cfg.url) continue;
      const key = await openSecret(env, p, cfg.key);
      chain.push({ id: p, label: LABEL[p] + (model ? ' (' + model + ')' : ''), call: async (prompt, files) => {
        if (files?.length) return null; // most local models can't read photos or PDFs; the next provider takes it
        const body = await post(cfg.url + '/chat/completions', key ? { Authorization: 'Bearer ' + key } : {}, {
          model: model || DEFAULT_MODEL.compatible, stream: false,
          messages: [{ role: 'system', content: 'You are the Folio agent. Answer with one JSON object that matches the schema, nothing else.' }, { role: 'user', content: prompt }],
          response_format: { type: 'json_schema', json_schema: { name: 'folio_agent', strict: true, schema } } }, 180000);
        return text(body.choices?.[0]?.message?.content ?? '');
      } });
    } else if (p === 'openai') {
      const key = (await openSecret(env, p, cfg.key)) || env.FOLIO_OPENAI_API_KEY;
      if (!key) continue;
      chain.push({ id: p, label: LABEL[p], call: async (prompt, files) => {
        if (files?.length) return null;
        const body = await post('https://api.openai.com/v1/responses', { Authorization: 'Bearer ' + key }, { model: model || env.FOLIO_CODEX_MODEL || DEFAULT_MODEL.openai, store: false, input: prompt,
          text: { format: { type: 'json_schema', name: 'folio_agent', strict: true, schema } } });
        return body.output_text ?? body.output?.flatMap(i => i.content ?? []).map(i => i.text ?? '').join('');
      } });
    } else if (p === 'anthropic') {
      const key = (await openSecret(env, p, cfg.key)) || env.FOLIO_ANTHROPIC_API_KEY;
      if (!key) continue;
      chain.push({ id: p, label: LABEL[p], call: async (prompt, files) => {
        if (files?.length) return null;
        const body = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
          { model: model || env.FOLIO_CLAUDE_MODEL || DEFAULT_MODEL.anthropic, max_tokens: 2000, messages: [{ role: 'user', content: prompt + '\nReturn only the JSON object.' }] });
        return body.content?.map(i => i.text ?? '').join('');
      } });
    }
  }
  return chain;
}

// ---- HTTP: GET/PUT /api/ai-settings, POST /api/ai-settings/test, owner only ---------------------
// Host CLI sign-in (status, start, finish, sign out) goes to the bridge through env.FOLIO_AI_CONTROL.
export async function aiSettingsApi(request, path, c) {
  const { db, session, env, json, fault, input, prepare } = c;
  if (session.role !== 'owner') return fault('Only an owner can change which AI Folio uses.', 403);
  const method = request.method;
  if (method === 'GET' && path === '/api/ai-settings') {
    const s = await loadSettings(db, prepare);
    let cli = null;
    if (typeof env.FOLIO_AI_CONTROL === 'function') { try { cli = await env.FOLIO_AI_CONTROL('status'); } catch { cli = { error: true }; } }
    return json({ ...publicSettings(s, env), cli, bridge: typeof env.FOLIO_CODEX_RUN === 'function' });
  }
  if (method === 'PUT' && path === '/api/ai-settings') {
    const merged = await mergeSettings(env, await loadSettings(db, prepare), await input(request, 32768));
    if (merged.error) return fault(merged.error);
    await saveSettings(db, prepare, merged.settings);
    return json(publicSettings(merged.settings, env));
  }
  if (method === 'POST' && path === '/api/ai-settings/test') {
    const { provider } = await input(request, 2048);
    if (!PROVIDERS.includes(provider)) return fault('Unknown provider.');
    const s = await loadSettings(db, prepare);
    const one = { order: [provider], providers: { ...s.providers, [provider]: { ...s.providers[provider], enabled: true } } };
    const [p] = await providerChain(env, one, TEST_SCHEMA);
    if (!p) return json({ ok: false, message: 'Not set up yet: ' + (provider === 'compatible' ? 'add the address.' : provider === 'openai' || provider === 'anthropic' ? 'add an API key.' : 'the Folio bridge is not running on this server.') });
    const started = Date.now();
    try {
      const raw = await p.call('Reply with {"reply":"ok"} as JSON.');
      const ok = typeof raw === 'string' && /"reply"\s*:/.test(raw);
      return json({ ok, ms: Date.now() - started, message: ok ? 'Answered in ' + ((Date.now() - started) / 1000).toFixed(1) + ' s.' : 'It answered, but not in the JSON Folio needs. Try a larger model.' });
    } catch (error) {
      return json({ ok: false, ms: Date.now() - started, message: 'No answer: ' + String(error?.message || error).slice(0, 200) });
    }
  }
  const login = path.match(/^\/api\/ai-settings\/(login|finish|logout)\/(codex|claude)$/);
  if (method === 'POST' && login) {
    if (typeof env.FOLIO_AI_CONTROL !== 'function') return fault('Sign-in needs the Folio bridge running on this server. See docs/AI.md.', 503);
    const body = login[1] === 'finish' ? await input(request, 4096) : {};
    if (login[1] === 'finish' && !(typeof body.code === 'string' && /^[\w#.-]{4,400}$/.test(body.code.trim()))) return fault('Paste the code from the sign-in page.');
    try { return json(await env.FOLIO_AI_CONTROL(login[1], login[2], body.code?.trim())); }
    catch (error) { return fault(String(error?.message || 'The sign-in could not start.').slice(0, 200), 502); }
  }
  return fault('Not found.', 404);
}
const TEST_SCHEMA = { type: 'object', properties: { reply: { type: 'string' } }, required: ['reply'], additionalProperties: false };
