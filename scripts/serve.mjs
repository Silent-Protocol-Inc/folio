/*
 * Entry point: `node --env-file=.env scripts/serve.mjs` (npm start).
 * Validates FOLIO_ORIGIN and PORT, opens the database, adapts Node HTTP requests to the fetch-style handler
 * in dist/server/index.js, and listens on FOLIO_HOST (127.0.0.1 unless set). The client IP comes only from
 * the X-Folio-Client-IP header set by the reverse proxy.
 */
import { createServer, request as httpRequest } from 'node:http';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { openDatabase } from './database.mjs';
import { bind } from './sqlite.mjs';
import { cliControl, runClaude, runCodex } from './codex-provider.mjs';
import { sendNotification } from 'web-push';
import worker from '../dist/server/index.js';

process.umask(0o077);
const site = new URL(process.env.FOLIO_ORIGIN || '');
const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname);
if (site.origin !== process.env.FOLIO_ORIGIN || !(site.protocol === 'https:' || (loopback && site.protocol === 'http:')) || site.username || site.password) {
 throw Error('FOLIO_ORIGIN must be the exact HTTPS origin, with no trailing slash. HTTP is available for local loopback testing.');
}
const port = Number(process.env.PORT || '4173');
// Loopback by default. The Docker image sets 0.0.0.0 inside the container and publishes the port on the host's 127.0.0.1 only.
const host = process.env.FOLIO_HOST || '127.0.0.1';
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be between 1 and 65535.');
const codexCli = process.env.FOLIO_CODEX_PROVIDER === 'cli';
const codexSocket = process.env.FOLIO_CODEX_SOCKET;
function runCodexBridge(prompt,mode='advice',files,model) {
 return new Promise((resolve,reject)=>{
  const body=JSON.stringify({prompt,mode,...(files?{files}:{}),...(model?{model}:{})});
  const request=httpRequest({socketPath:codexSocket,path:'/advice',method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)}},response=>{
   let result='';response.setEncoding('utf8');response.on('data',chunk=>{result+=chunk;if(result.length>1_000_000)request.destroy(Error('Codex bridge response is too large.'));});
   response.on('end',()=>response.statusCode===200?resolve(result):reject(Error('Codex bridge failed.')));
  });
  request.setTimeout(mode==='tax'?245000:125000,()=>request.destroy(Error('Codex bridge timed out.')));request.once('error',reject);request.end(body);
 });
}
function controlBridge(action,kind,code) {
 return new Promise((resolve,reject)=>{
  const body=JSON.stringify({action,kind,code});
  const request=httpRequest({socketPath:codexSocket,path:'/control',method:'POST',headers:{'content-type':'application/json','content-length':Buffer.byteLength(body)}},response=>{
   let result='';response.setEncoding('utf8');response.on('data',c=>{result+=c;});
   response.on('end',()=>{try{const j=JSON.parse(result);response.statusCode===200?resolve(j):reject(Error(j.error||'Bridge failed.'));}catch{reject(Error('The Folio bridge is older than this app; restart it.'));}});
  });
  request.setTimeout(40000,()=>request.destroy(Error('Bridge timed out.')));request.once('error',reject);request.end(body);
 });
}
const db = openDatabase();
const env = { DB: bind(db), FOLIO_ORIGIN: site.origin,
 FOLIO_CODEX_RUN: codexCli?((prompt,mode,files,model)=>mode==='claude-agent'?runClaude(prompt,files,model):runCodex(prompt,mode,files,model)):(codexSocket?runCodexBridge:undefined),
 FOLIO_AI_CONTROL: codexCli?cliControl:(codexSocket?controlBridge:undefined),
 FOLIO_OPENAI_API_KEY: process.env.FOLIO_OPENAI_API_KEY,
 FOLIO_CODEX_MODEL: process.env.FOLIO_CODEX_MODEL,
 FOLIO_ANTHROPIC_API_KEY: process.env.FOLIO_ANTHROPIC_API_KEY,
 FOLIO_CLAUDE_MODEL: process.env.FOLIO_CLAUDE_MODEL,
 FOLIO_TAX_KEY: process.env.FOLIO_TAX_KEY,
 FOLIO_SECRET_KEY: process.env.FOLIO_SECRET_KEY,
 FOLIO_VAPID_PUBLIC: process.env.FOLIO_VAPID_PUBLIC,
 // Web Push lives here (Node crypto); the app only hands over a subscription and a payload. Returns the push service status.
 FOLIO_PUSH_SEND: process.env.FOLIO_VAPID_PUBLIC && process.env.FOLIO_VAPID_PRIVATE ? (sub, payload) => sendNotification(sub, payload, {
  vapidDetails: { subject: process.env.FOLIO_VAPID_SUBJECT || site.origin, publicKey: process.env.FOLIO_VAPID_PUBLIC, privateKey: process.env.FOLIO_VAPID_PRIVATE }, TTL: 6 * 3600, urgency: 'normal' })
  .then(r => r.statusCode, e => e.statusCode || 0) : undefined };
const server = createServer(async (req, res) => {
 try {
  if (!req.url?.startsWith('/') || req.url.startsWith('//')) {
   res.writeHead(400).end();
   return;
  }
  const method = req.method || 'GET';
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
   if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  const fromProxy = headers.get('x-folio-client-ip');
  headers.set('cf-connecting-ip', fromProxy && isIP(fromProxy) ? fromProxy : req.socket.remoteAddress || 'loopback');
  headers.delete('x-folio-client-ip');
  const browserRequest = new Request(site.origin + req.url, {
   method, headers, ...(['GET','HEAD'].includes(method) ? {} : {body: Readable.toWeb(req), duplex:'half'})
  });
  const response = await worker.fetch(browserRequest, env);
  const responseHeaders = Object.fromEntries(response.headers);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) responseHeaders['set-cookie'] = cookies;
  if ((response.headers.get('content-type') || '').startsWith('application/x-ndjson') && response.body) {
   // Streamed agent answers: pass chunks through as they come, never buffered.
   res.writeHead(response.status, responseHeaders); res.flushHeaders();
   Readable.fromWeb(response.body).on('error', () => res.end()).pipe(res);
   return;
  }
  const body = Buffer.from(await response.arrayBuffer());
  // A known length (not chunked): iOS's home-screen icon fetch is picky.
  if (method !== 'HEAD') responseHeaders['content-length'] = String(body.length);
  res.writeHead(response.status, responseHeaders);
  res.end(body);
 } catch (error) {
  console.error('Folio HTTP request failed:', error.name);
  if (!res.headersSent) res.writeHead(500);
  res.end();
 }
});
server.listen(port, host, () => console.log('Folio listening on ' + host + ':' + port));
if (worker.scheduled && env.FOLIO_PUSH_SEND) { const tick = () => worker.scheduled(env).catch(() => {}); setTimeout(tick, 30e3).unref(); setInterval(tick, 15 * 60e3).unref(); }
for (const signal of ['SIGINT','SIGTERM']) {
 process.once(signal, () => {
  server.close(() => db.close());
 });
}
