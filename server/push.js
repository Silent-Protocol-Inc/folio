/*
 * Web Push for the home-screen app (iOS 16.4+, Android, desktop). Devices subscribe with the VAPID public key; the
 * Node runner signs and encrypts (env.FOLIO_PUSH_SEND). scheduled() runs every 15 minutes and sends each bill or debt
 * reminder once per due date, 08:00-21:00 WIB, with the app badge set to the number of items due.
 * Routes: GET /api/push/key, POST /api/push, DELETE /api/push, POST /api/push/test.
 */
// Only real push services: the server never posts to an address a client made up.
const PUSH_HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const b64url = /^[A-Za-z0-9_-]{16,200}$/;
const idr = (n, cur = 'IDR') => cur === 'IDR' ? 'Rp ' + Math.round(n).toLocaleString('id-ID') : n.toLocaleString('en-US', { style: 'currency', currency: cur });
const wibDay = (t = Date.now()) => new Date(t + 7 * 3600e3).toISOString().slice(0, 10);
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);

/** Reminders due for a workspace on a WIB day: active subscriptions and unpaid debts inside their lead time (up to 3 days late). */
export function dueReminders(ws, day = wibDay()) {
  const out = [];
  const left = d => Math.max(0, (d.amount || 0) - (d.payments || []).reduce((s, p) => s + (p.amount || 0), 0));
  for (const s of ws?.subscriptions || []) if (s.due && s.status === 'active') out.push({ kind: 'subscription', id: s.id, title: s.title || 'Subscription', amount: s.amount, currency: s.currency, due: s.due, lead: s.lead ?? 3 });
  for (const d of ws?.debts || []) if (d.due && (d.direction ?? 'owe') === 'owe' && left(d) > 0) out.push({ kind: 'debt', id: d.id, title: d.title || 'Debt', amount: left(d), currency: d.currency, due: d.due, lead: d.lead ?? 3 });
  return out.map(r => ({ ...r, in: days(r.due, day) })).filter(r => r.in <= r.lead && r.in >= -3).sort((a, b) => a.in - b.in);
}
export function reminderText(r) {
  const when = r.in < 0 ? (r.in === -1 ? 'was due yesterday' : `is ${-r.in} days late`) : r.in === 0 ? 'is due today' : r.in === 1 ? 'is due tomorrow' : `is due in ${r.in} days`;
  return { title: `${r.title} ${when}`, body: `${idr(r.amount || 0, r.currency || 'IDR')} · tap to log it in Folio`, url: '/#' + (r.kind === 'debt' ? 'debts' : 'subscriptions'), tag: `${r.kind}-${r.id}` };
}

export async function pushApi(request, path, c) {
  const { db, session, env, json, fault, input, prepare } = c;
  if (request.method === 'GET' && path === '/api/push/key') return env.FOLIO_VAPID_PUBLIC ? json({ key: env.FOLIO_VAPID_PUBLIC }) : fault('Notifications are not set up on this server.', 503);
  if (request.method === 'POST' && path === '/api/push') {
    const { endpoint, keys } = await input(request, 4096);
    if (typeof endpoint !== 'string' || endpoint.length > 1000 || !PUSH_HOSTS.test(endpoint) || !b64url.test(keys?.p256dh || '') || !b64url.test(keys?.auth || '')) return fault('This device cannot receive notifications.');
    await prepare(db, 'INSERT INTO folio_push(endpoint,account_id,p256dh,auth,created_at) VALUES(?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET account_id=excluded.account_id,p256dh=excluded.p256dh,auth=excluded.auth', endpoint, session.id, keys.p256dh, keys.auth, Math.floor(Date.now() / 1000)).run();
    return json({ ok: true });
  }
  if (request.method === 'DELETE' && path === '/api/push') {
    const { endpoint } = await input(request, 4096);
    await prepare(db, 'DELETE FROM folio_push WHERE endpoint=? AND account_id=?', String(endpoint || ''), session.id).run();
    return json({ ok: true });
  }
  if (request.method === 'POST' && path === '/api/push/test') {
    const rows = await prepare(db, 'SELECT endpoint,p256dh,auth FROM folio_push WHERE account_id=?', session.id).all();
    const list = rows.results ?? rows;
    if (!list.length || !env.FOLIO_PUSH_SEND) return fault('Turn on notifications on this device first.');
    for (const r of list) await deliver(c, r, { title: 'Folio notifications are on', body: 'Fio will ping you before bills are due.', url: '/#home', tag: 'test' });
    return json({ ok: true, devices: list.length });
  }
  return fault('Page not found.', 404);
}

async function deliver({ db, env, prepare }, row, payload) {
  const status = await env.FOLIO_PUSH_SEND({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, JSON.stringify(payload)).catch(() => 0);
  if (status === 404 || status === 410) await prepare(db, 'DELETE FROM folio_push WHERE endpoint=?', row.endpoint).run();
  return status;
}

/** Every 15 minutes from the runner: send new reminders, once each. */
export async function pushDue(env, prepare, now = Date.now()) {
  if (!env.FOLIO_PUSH_SEND || !env.FOLIO_VAPID_PUBLIC) return 0;
  const hour = new Date(now + 7 * 3600e3).getUTCHours();
  if (hour < 8 || hour >= 21) return 0;
  const db = env.DB, day = wibDay(now);
  const accounts = await prepare(db, 'SELECT DISTINCT a.id,a.workspace FROM folio_accounts a JOIN folio_push p ON p.account_id=a.id').all();
  let sent = 0;
  for (const a of accounts.results ?? accounts) {
    const due = dueReminders(a.workspace ? JSON.parse(a.workspace) : null, day);
    const devices = (r => r.results ?? r)(await prepare(db, 'SELECT endpoint,p256dh,auth FROM folio_push WHERE account_id=?', a.id).all());
    for (const r of due) {
      const key = `${r.kind}:${r.id}:${r.due}:${r.in <= 0 ? 'due' : 'soon'}`;
      const fresh = await prepare(db, 'INSERT OR IGNORE INTO folio_push_sent(account_id,key,sent_at) VALUES(?,?,?) RETURNING key', a.id, key, Math.floor(now / 1000)).first();
      if (!fresh) continue;
      for (const d of devices) { await deliver({ db, env, prepare }, d, { ...reminderText(r), badge: due.length }); sent++; }
    }
  }
  await prepare(db, 'DELETE FROM folio_push_sent WHERE sent_at<?', Math.floor(now / 1000) - 120 * 86400).run();
  return sent;
}
