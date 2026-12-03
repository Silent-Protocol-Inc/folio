// Web Push: reminder selection, once-per-due-date sending, quiet hours, dead subscriptions. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dueReminders, reminderText, pushDue } from '../server/push.js';
import { openDatabase } from '../scripts/database.mjs';
import { bind } from '../scripts/sqlite.mjs';

const ws = { subscriptions: [{ id: 's1', title: 'Music', amount: 59990, currency: 'IDR', due: '2026-12-05', status: 'active', lead: 3 }, { id: 's2', title: 'Paused', amount: 1, due: '2026-12-05', status: 'paused', lead: 3 }, { id: 's3', title: 'Later', amount: 1, due: '2026-12-30', status: 'active', lead: 3 }],
 debts: [{ id: 'd1', title: 'Motor', amount: 3000000, currency: 'IDR', due: '2026-12-04', direction: 'owe', payments: [{ amount: 1000000 }] }, { id: 'd2', title: 'Paid', amount: 5, due: '2026-12-04', payments: [{ amount: 5 }] }] };

test('reminders: active and unpaid inside lead time only, nearest first, with readable text', () => {
 const r = dueReminders(ws, '2026-12-04');
 assert.deepEqual(r.map(x => x.id), ['d1', 's1']);
 assert.equal(r[0].amount, 2000000);
 const t = reminderText(r[1]);
 assert.equal(t.title, 'Music is due tomorrow'); assert.match(t.body, /^Rp 59\.990/); assert.equal(t.url, '/#subscriptions');
});

test('pushDue: sends each reminder once, respects quiet hours, drops dead devices', async () => {
 const dir = mkdtempSync(join(tmpdir(), 'folio-push-')), db = bind(openDatabase(join(dir, 'p.sqlite')));
 const prepare = (d, sql, ...v) => d.prepare(sql).bind(...v);
 await prepare(db, "INSERT INTO folio_accounts(id,email,password_hash,workspace,revision) VALUES('a1','p@example.com','x',?,1)", JSON.stringify(ws)).run();
 for (const [ep, i] of [['https://web.push.apple.com/ok', 1], ['https://web.push.apple.com/gone', 2]]) await prepare(db, 'INSERT INTO folio_push(endpoint,account_id,p256dh,auth,created_at) VALUES(?,?,?,?,0)', ep, 'a1', 'k'.repeat(20 + i), 'a'.repeat(20)).run();
 const sent = [];
 const env = { DB: db, FOLIO_VAPID_PUBLIC: 'x', FOLIO_PUSH_SEND: async (sub, payload) => { sent.push([sub.endpoint, JSON.parse(payload)]); return sub.endpoint.endsWith('gone') ? 410 : 201; } };
 const at = h => Date.parse('2026-12-04T00:00:00Z') + (h - 7) * 3600e3; // WIB hour h
 assert.equal(await pushDue(env, prepare, at(6)), 0, 'quiet before 08:00 WIB');
 assert.equal(await pushDue(env, prepare, at(9)), 4, '2 reminders x 2 devices');
 assert.equal(sent[0][1].badge, 2);
 assert.equal(await pushDue(env, prepare, at(10)), 0, 'never twice');
 const left = await prepare(db, 'SELECT endpoint FROM folio_push').all();
 assert.deepEqual((left.results ?? left).map(r => r.endpoint), ['https://web.push.apple.com/ok']);
 rmSync(dir, { recursive: true, force: true });
});
