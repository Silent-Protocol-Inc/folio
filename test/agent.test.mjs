// Folio agent: operation engine unit checks and /api/agent end to end with a fake Codex CLI. Run `npm run build` first.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOps } from '../server/agent.js';
import { admissibleWorkspace } from '../server/workspace-schema.js';

const base = () => ({ version: 1, demo: false, currency: 'IDR', reportRate: 1, reportDate: '', assetCategories: [], assetGroups: [],
 accounts: [{ id: 'bca', name: 'MyBCA', type: 'bank' }, { id: 'cash', name: 'Cash', type: 'cash' }],
 transactions: [{ id: 't1', date: '2026-12-01', type: 'expense', title: 'Coffee', amount: 30000, currency: 'IDR', rate: 1, account: 'Cash', accountId: 'cash', category: 'Food & drink', note: '' }],
 budgets: [], debts: [], subscriptions: [{ id: 's1', title: 'Music', amount: 60000, currency: 'IDR', rate: 1, cycle: 'monthly', due: '2026-12-05', status: 'active', lead: 3, note: '' }], goals: [], investments: [] });

test('add income resolves the account loosely and fills defaults', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'transactions', record: { type: 'income', title: 'Salary', amount: 10000000, account: 'mybca' } }], '2026-12-04');
 const tx = r.next.transactions.at(-1);
 assert.equal(tx.accountId, 'bca'); assert.equal(tx.account, 'MyBCA'); assert.equal(tx.date, '2026-12-04'); assert.equal(tx.category, 'Salary');
 assert.ok(admissibleWorkspace(r.next)); assert.equal(r.destructive, false);
});
test('pay subscription = expense + due update; delete is flagged destructive; unknown ids rejected', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'transactions', record: { type: 'expense', title: 'Music', amount: 60000, accountId: 'bca', category: 'Subscriptions' } }, { op: 'update', collection: 'subscriptions', id: 's1', set: { due: '2027-01-05', id: 'hijack' } }], '2026-12-04');
 assert.equal(r.next.subscriptions[0].due, '2027-01-05'); assert.equal(r.next.subscriptions[0].id, 's1', 'ids cannot be rewritten');
 assert.ok(admissibleWorkspace(r.next));
 assert.equal(applyOps(base(), [{ op: 'delete', collection: 'transactions', id: 't1' }], '2026-12-04').destructive, true);
 assert.match(applyOps(base(), [{ op: 'delete', collection: 'transactions', id: 'nope' }], '2026-12-04').error, /find/);
 assert.match(applyOps(base(), [{ op: 'add', collection: 'users', record: {} }], '2026-12-04').error, /Unknown section/);
});

const port = 4800 + Math.floor(Math.random() * 90), origin = `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), 'folio-agent-')), fake = join(dir, 'codex');
writeFileSync(fake, `#!/usr/bin/env node
import {writeFileSync} from 'node:fs';
let input='';for await(const c of process.stdin)input+=c;
const out=process.argv[process.argv.indexOf('-o')+1];
const user=input.slice(input.lastIndexOf('User: '));
const reply=o=>writeFileSync(out,JSON.stringify(o));
if(user.includes('salary'))reply({reply:'salary secured, bestie',page:'transactions',opsJson:JSON.stringify([{op:'add',collection:'transactions',record:{type:'income',title:'Salary',amount:10000000,account:'mybca'}}])});
else if(user.includes('delete coffee'))reply({reply:'Delete the coffee?',page:'',opsJson:JSON.stringify([{op:'delete',collection:'transactions',id:'t1'}])});
else if(user.includes('payday'))reply({reply:'noted',page:'',opsJson:JSON.stringify([{op:'remember',text:'Payday is the 25th, salary lands in MyBCA'},{op:'remember',text:'my pin is 123456'}])});
else if(user.includes('password'))reply({reply:'I cannot change passwords.',page:'',opsJson:'[]'});
else process.exit(1);
`); chmodSync(fake, 0o700);
const env = { ...process.env, FOLIO_ORIGIN: origin, PORT: String(port), FOLIO_HOST: '127.0.0.1', FOLIO_DB_PATH: join(dir, 'f.sqlite'), FOLIO_CODEX_PROVIDER: 'cli', FOLIO_CODEX_BIN: fake, FOLIO_ANTHROPIC_API_KEY: '', FOLIO_CLAUDE_BIN: '/bin/false' };
let server, cookie = '', revision = 0;
const call = (path, { method = 'GET', body } = {}) => fetch(origin + path, { method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(method !== 'GET' ? { origin } : {}), cookie }, body: body ? JSON.stringify(body) : undefined });
const keep = res => { const c = res.headers.getSetCookie().find(v => v.startsWith('__Host-folio_session=')); if (c) cookie = c.split(';')[0]; };
before(async () => {
 server = spawn(process.execPath, ['scripts/serve.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] });
 await new Promise((ok, no) => { const t = setTimeout(() => no(Error('no start')), 15000); server.stdout.on('data', d => { if (String(d).includes('Folio listening')) { clearTimeout(t); ok(); } }); });
 const made = spawnSync(process.execPath, ['scripts/account.mjs', 'agent@example.com'], { env, encoding: 'utf8' });
 const temp = made.stdout.match(/Temporary password \(shown once\): (\S+)/)[1];
 keep(await call('/api/login', { method: 'POST', body: { email: 'agent@example.com', password: temp } }));
 keep(await call('/api/password', { method: 'POST', body: { currentPassword: temp, newPassword: 'agent-test-password-1' } }));
 revision = (await (await call('/api/workspace', { method: 'PUT', body: { workspace: base(), revision: 0 } })).json()).revision;
});
after(() => { server?.kill(); rmSync(dir, { recursive: true, force: true }); });

test('api: "add salary to mybca" applies at once and can be undone', async () => {
 const r = await (await call('/api/agent', { method: 'POST', body: { message: 'add income salary rp 10.000.000 to my bank mybca', revision, persona: 'fio' } })).json();
 assert.equal(r.message.meta.status, 'applied'); assert.equal(r.message.meta.provider, 'Codex'); assert.equal(r.message.meta.page, 'transactions');
 assert.equal(r.workspace.transactions.at(-1).accountId, 'bca');
 revision = r.revision;
 const chat = await (await call('/api/agent/chats/' + r.chatId)).json();
 assert.equal(chat.messages.length, 2);
 assert.equal(JSON.stringify(chat).includes('"undo"'), false, 'undo snapshot is never sent to the browser');
 const undone = await (await call('/api/agent/messages/' + r.message.id + '/undo', { method: 'POST', body: {} })).json();
 assert.equal(undone.workspace.transactions.length, 1); revision = undone.revision;
});
test('api: deletes wait for confirm; stale revision refused; other accounts see nothing', async () => {
 const r = await (await call('/api/agent', { method: 'POST', body: { message: 'delete coffee', revision } })).json();
 assert.equal(r.message.meta.status, 'pending'); assert.equal(r.workspace, undefined);
 const ok = await (await call('/api/agent/messages/' + r.message.id + '/confirm', { method: 'POST', body: {} })).json();
 assert.equal(ok.workspace.transactions.length, 0); revision = ok.revision;
 assert.equal((await call('/api/agent', { method: 'POST', body: { message: 'hi', revision: revision - 1 } })).status, 409);
 const saved = cookie; cookie = '';
 assert.equal((await call('/api/agent/chats')).status, 401); cookie = saved;
});
test('api: when Codex fails and no Claude key is set, the chat says so and nothing changes', async () => {
 const r = await (await call('/api/agent', { method: 'POST', body: { message: 'something odd', revision } })).json();
 assert.equal(r.error, true);
 assert.equal((await (await call('/api/workspace')).json()).revision, revision);
});

test('api: memory keeps lasting facts, refuses secrets, and can be deleted', async () => {
 const r = await (await call('/api/agent', { method: 'POST', body: { message: 'my payday is the 25th', revision } })).json();
 assert.equal(r.message.meta.memory.length, 1, 'the PIN is never stored');
 const { memory } = await (await call('/api/agent/memory')).json();
 assert.equal(memory.length, 1);
 assert.equal((await call('/api/agent/memory/' + memory[0].id, { method: 'DELETE', body: {} })).status, 200);
 assert.equal((await (await call('/api/agent/memory')).json()).memory.length, 0);
});

test('api: a retried send with the same clientId is answered from storage, not applied twice', async () => {
 const body = { message: 'add income salary rp 1 to mybca', revision, clientId: 'a1b2c3d4e5f6a7b8c9d0' };
 const first = await (await call('/api/agent', { method: 'POST', body })).json();
 const again = await (await call('/api/agent', { method: 'POST', body })).json();
 assert.equal(again.message.id, first.message.id);
 const ws = (await (await call('/api/workspace')).json()).workspace;
 assert.equal(ws.transactions.filter(t => t.title === 'Salary').length, 1);
 revision = again.revision;
});

test('a transaction on an account that does not exist creates that account', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'transactions', record: { type: 'income', title: 'Salary', amount: 10125938, account: 'BCA' } }, { op: 'add', collection: 'transactions', record: { type: 'expense', title: 'Rokok', amount: 55000, account: 'bca' } }], '2026-12-04');
 assert.ok(admissibleWorkspace(r.next));
 assert.deepEqual(r.next.accounts.map(a => a.name), ['MyBCA', 'Cash'], 'loose match still finds MyBCA');
 const n = applyOps(base(), [{ op: 'add', collection: 'transactions', record: { type: 'expense', title: 'Kopi', amount: 20000, account: 'GoPay' } }], '2026-12-04');
 const gp = n.next.accounts.find(a => a.name === 'GoPay');
 assert.equal(gp.type, 'emoney'); assert.equal(n.next.transactions.at(-1).accountId, gp.id); assert.ok(admissibleWorkspace(n.next));
 assert.equal(n.changes[0].collection, 'accounts');
});

test('common field-name drift is mapped (name -> title, nextDueDate -> due)', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'subscriptions', record: { name: 'Netflix', amount: 65000, nextDueDate: '2027-01-04' } }], '2026-12-04');
 const s = r.next.subscriptions.at(-1);
 assert.equal(s.title, 'Netflix'); assert.equal(s.due, '2027-01-04'); assert.equal(s.name, undefined); assert.ok(admissibleWorkspace(r.next));
});

test('api: with Accept: application/x-ndjson the answer streams status lines then done', async () => {
 const res = await fetch(origin + '/api/agent', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/x-ndjson', origin, cookie }, body: JSON.stringify({ message: 'add income salary rp 2 to mybca', revision }) });
 assert.match(res.headers.get('content-type'), /ndjson/);
 const lines = (await res.text()).trim().split('\n').map(l => JSON.parse(l));
 assert.ok(lines.some(l => l.type === 'status'));
 const done = lines.at(-1); assert.equal(done.type, 'done'); assert.equal(done.message.meta.status, 'applied');
 revision = done.revision;
});

test('skills: messages route to at most two Open Accountant playbooks, adapted to Folio', async () => {
 const { pickSkills, skillPrompt } = await import('../server/skills/index.js');
 assert.deepEqual(pickSkills('cara lunasin hutang paylater sama cicilan motor'), ['debt-payoff']);
 assert.deepEqual(pickSkills('hi'), []);
 assert.ok(pickSkills('budget and subscription and debt and goal').length <= 2);
 const p = skillPrompt(['debt-payoff']);
 assert.match(p, /Workspace JSON below is your only data source/); assert.doesNotMatch(p, /## Wilson Tools Used/);
});

test('debt drift: balance -> amount, lender -> source, interest and minimum kept in the note', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'debts', record: { name: 'Cicilan motor', lender: 'Adira', balance: 18000000, dueDate: '2026-12-25', interestRate: 1.5, interestPeriod: 'monthly', minimumPayment: 1200000 } }], '2026-12-04');
 const d = r.next.debts.at(-1);
 assert.equal(d.amount, 18000000); assert.equal(d.source, 'Adira'); assert.equal(d.due, '2026-12-25');
 assert.match(d.note, /interest % 1\.5/); assert.match(d.note, /minimum 1200000/); assert.equal(d.balance, undefined);
 assert.ok(admissibleWorkspace(r.next));
});

test('api: a photo stays readable for the next message in the same chat', async () => {
 const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
 const first = await (await call('/api/agent', { method: 'POST', body: { message: 'password check with photo', revision, files: [{ name: 'r.png', mime: 'image/png', base64: png }] } })).json();
 assert.ok(first.chatId);
 const rows = spawnSync('sqlite3', [join(dir, 'f.sqlite'), "select count(*) from folio_chat_files where chat_id='" + first.chatId + "'"], { encoding: 'utf8' }).stdout.trim();
 assert.equal(rows, '1');
});

test('transfer op: two linked Transfer rows, balances move, not counted as income or spending', () => {
 const r = applyOps(base(), [{ op: 'transfer', from: 'mybca', to: 'Cash', amount: 500000 }], '2026-12-04');
 assert.ok(admissibleWorkspace(r.next));
 const pair = r.next.transactions.filter(t => t.transfer);
 assert.equal(pair.length, 2); assert.equal(pair[0].transfer, pair[1].transfer);
 assert.deepEqual(pair.map(t => [t.type, t.accountId, t.category]), [['expense', 'bca', 'Transfer'], ['income', 'cash', 'Transfer']]);
 assert.match(applyOps(base(), [{ op: 'transfer', from: 'Cash', to: 'cash', amount: 1 }], '2026-12-04').error, /two different/);
});

test('account matching never falls back to a shorter name: "Blu BCA" is not "BCA"', () => {
 const ws = { ...base(), accounts: [{ id: 'bca', name: 'BCA', type: 'bank' }, { id: 'cash', name: 'Cash', type: 'cash' }] };
 const r = applyOps(ws, [{ op: 'transfer', from: 'BCA', to: 'Blu BCA bank', amount: 9687438 }], '2026-12-04');
 const into = r.next.transactions.find(t => t.transfer && t.type === 'income');
 assert.notEqual(into.accountId, 'bca'); assert.equal(r.next.accounts.length, 3);
 const ws2 = { ...ws, accounts: [...ws.accounts, { id: 'blu', name: 'BLU BY BCA DIGITAL', type: 'bank' }] };
 const r2 = applyOps(ws2, [{ op: 'transfer', from: 'my bca', to: 'Blu BCA', amount: 1 }], '2026-12-04');
 assert.deepEqual(r2.next.transactions.filter(t => t.transfer).map(t => t.accountId), ['bca', 'blu']);
});

test('plan op: writes an admissible monthly plan, maps loose kinds, clear removes it', () => {
 const r = applyOps(base(), [{ op: 'plan', set: { spend: 3000000, items: [{ title: 'SPayLater', amount: 4581746, kind: 'debt' }, { label: 'Netflix', amount: 65000, kind: 'subscription', category: 'Subscriptions' }, { label: 'Tabungan', amount: 500000, kind: 'savings' }], note: 'Hemat rokok' } }], '2026-12-04');
 assert.ok(admissibleWorkspace(r.next));
 assert.equal(r.next.plan.month, '2026-12'); assert.deepEqual(r.next.plan.items.map(i => i.kind), ['debt', 'bill', 'saving']);
 assert.equal(applyOps(r.next, [{ op: 'plan', clear: true }], '2026-12-04').next.plan, undefined);
 assert.equal(admissibleWorkspace({ ...base(), plan: { month: '2026-13', spend: 1, items: [], note: '', updated: '2026-12-04' } }), false);
});

test('budgets: tag + period normalised; expenses naming the tag get it; unknown categories fold to Other', () => {
 const r = applyOps(base(), [{ op: 'add', collection: 'budgets', record: { title: 'Rokok', amount: 55000, period: 'harian', tag: '#Rokok', category: 'Cigarettes' } }], '2026-12-04');
 const b = r.next.budgets.at(-1);
 assert.deepEqual([b.tag, b.period, b.category], ['rokok', 'daily', 'Other']); assert.ok(admissibleWorkspace(r.next));
 const t = applyOps(r.next, [{ op: 'add', collection: 'transactions', record: { type: 'expense', title: 'Rokok 2 pack', amount: 55000, account: 'Cash', category: 'cigarettes' } }], '2026-12-04');
 const tx = t.next.transactions.at(-1);
 assert.deepEqual(tx.tags, ['rokok']); assert.equal(tx.category, 'Other'); assert.ok(admissibleWorkspace(t.next));
});

test('agent: an e-wallet account with a starting balance is accepted and the balance is counted', async () => {
  const { applyOps } = await import('../server/agent.js');
  const ws = { version: 1, demo: false, currency: 'IDR', reportRate: 1, reportDate: '', assetCategories: [], assetGroups: [], accounts: [], transactions: [], budgets: [], debts: [], subscriptions: [], goals: [], investments: [] };
  const zero = applyOps(ws, [{ op: 'add', collection: 'accounts', record: { name: 'DANA', type: 'ewallet', balance: 0 } }], '2026-12-04');
  assert.equal(zero.error, undefined);
  assert.equal(zero.next.accounts[0].type, 'emoney');
  assert.equal(zero.next.transactions.length, 0);
  const some = applyOps(ws, [{ op: 'add', collection: 'accounts', record: { name: 'MANDIRI', type: 'bank', balance: 42230 } }], '2026-12-04');
  assert.equal(some.next.accounts[0].balance, undefined);
  assert.deepEqual(some.next.transactions.map(t => [t.amount, t.balanceAdjustment, t.accountId]), [[42230, true, some.next.accounts[0].id]]);
  const { admissibleWorkspace } = await import('../server/workspace-schema.js');
  assert.ok(admissibleWorkspace(zero.next)); assert.ok(admissibleWorkspace(some.next));
});

test('agent: a rejected change is explained by section and rows, so the model can correct itself', async () => {
  const { whyRejected } = await import('../server/agent.js');
  const ws = { version: 1, demo: false, currency: 'IDR', reportRate: 1, reportDate: '', assetCategories: [], assetGroups: [], accounts: [], transactions: [], budgets: [], debts: [], subscriptions: [], goals: [], investments: [] };
  const why = whyRejected(ws, { ...ws, accounts: [{ id: 'a1', name: 'DANA', type: 'wallet-ish' }] });
  assert.match(why, /accounts section/); assert.match(why, /emoney/); assert.match(why, /wallet-ish/);
});
