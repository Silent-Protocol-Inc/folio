import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { defaults, mergeSettings, publicSettings, providerChain } from '../server/ai-settings.js';

const key = Buffer.alloc(32, 7).toString('base64');
const schema = { type: 'object', properties: {}, additionalProperties: true };

test('ai settings: with nothing saved, Codex then Claude through the host CLIs', async () => {
  const calls = [];
  const env = { FOLIO_CODEX_RUN: async (prompt, mode, files, model) => { calls.push([mode, model]); return '{}'; } };
  const chain = await providerChain(env, defaults(), schema);
  assert.deepEqual(chain.map(c => c.id), ['codex', 'claude']);
  await chain[1].call('hi');
  assert.deepEqual(calls, [['claude-agent', undefined]]);
});

test('ai settings: owner order and model are respected; keys are sealed and never shown', async () => {
  const env = { FOLIO_SECRET_KEY: key, FOLIO_CODEX_RUN: async () => '{}' };
  const { settings, error } = await mergeSettings(env, defaults(), {
    order: ['anthropic', 'claude', 'codex'],
    providers: { anthropic: { enabled: true, key: 'sk-ant-secret', model: 'claude-sonnet-5-5' }, codex: { enabled: false } },
  });
  assert.equal(error, undefined);
  assert.notEqual(settings.providers.anthropic.key, 'sk-ant-secret');
  const shown = publicSettings(settings, env);
  assert.equal(shown.providers.anthropic.hasKey, true);
  assert.equal(JSON.stringify(shown).includes('sk-ant'), false);
  assert.equal(JSON.stringify(shown).includes(settings.providers.anthropic.key), false);
  assert.deepEqual((await providerChain(env, settings, schema)).map(c => c.id), ['anthropic', 'claude']);
  // A blank key on a later save keeps the stored one.
  const again = await mergeSettings(env, settings, { providers: { anthropic: { key: '' } } });
  assert.equal(again.settings.providers.anthropic.key, settings.providers.anthropic.key);
});

test('ai settings: an API key is refused without a server secret; a bad URL or model is refused', async () => {
  assert.match((await mergeSettings({}, defaults(), { providers: { openai: { key: 'sk-x' } } })).error, /FOLIO_SECRET_KEY/);
  assert.match((await mergeSettings({}, defaults(), { providers: { compatible: { url: 'ftp://x' } } })).error, /http/);
  assert.match((await mergeSettings({}, defaults(), { providers: { compatible: { url: 'http://u:p@host/v1' } } })).error, /password/);
  assert.match((await mergeSettings({}, defaults(), { providers: { codex: { model: 'a b' } } })).error, /model/);
  assert.match((await mergeSettings({}, defaults(), { providers: { compatible: { enabled: true } } })).error, /address/);
});

test('ai settings: an OpenAI-compatible endpoint (Ollama) answers with the schema; photos go to the next provider', async () => {
  let seen;
  const server = createServer((req, res) => {
    let body = ''; req.on('data', c => { body += c; }); req.on('end', () => {
      seen = { path: req.url, auth: req.headers.authorization, body: JSON.parse(body) };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '{"reply":"hi","opsJson":"[]","page":""}' } }] }));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + server.address().port + '/v1';
  const env = { FOLIO_SECRET_KEY: key };
  const { settings } = await mergeSettings(env, defaults(), { order: ['compatible'], providers: { compatible: { enabled: true, url, model: 'llama3.2', key: 'ollama-key' }, codex: { enabled: false }, claude: { enabled: false } } });
  const [local] = await providerChain(env, settings, schema);
  assert.equal(await local.call('hello'), '{"reply":"hi","opsJson":"[]","page":""}');
  assert.equal(seen.path, '/v1/chat/completions');
  assert.equal(seen.auth, 'Bearer ollama-key');
  assert.equal(seen.body.model, 'llama3.2');
  assert.equal(seen.body.response_format.type, 'json_schema');
  assert.equal(await local.call('hello', [{ mime: 'image/png', base64: 'AA==' }]), null);
  server.close();
});
