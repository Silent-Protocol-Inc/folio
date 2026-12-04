#!/usr/bin/env node
/*
 * Press budget gate helper (scripts/press-gate.sh): signs in the throwaway account on the local
 * Folio, sets a permanent password, loads a small synthetic workspace (two accounts and a few
 * transactions) and saves the signed-in Playwright storage state.
 *
 *   node scripts/press-login.mjs <base-url> <email> <temporary-password> <state-file>
 *
 * Synthetic data only: never point it at a real Folio.
 */
const [, , base, email, temporary, out] = process.argv;
if (!base || !email || !temporary || !out) { console.error('usage: press-login.mjs <base> <email> <temporary-password> <state-file>'); process.exit(2); }
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(base)) { console.error('press-login: refusing a non-local Folio'); process.exit(2); }

let chromium;
for (const m of ['playwright', '@playwright/test']) { try { ({ chromium } = await import(m)); break; } catch {} }
if (!chromium) { console.error('press-login: install playwright'); process.exit(2); }
const browser = await chromium.launch(process.env.PRESS_CHROMIUM_PATH ? { executablePath: process.env.PRESS_CHROMIUM_PATH } : {});
const ctx = await browser.newContext();
const page = await ctx.newPage();
await page.goto(base);
const status = await page.evaluate(async ({ email, temporary }) => {
  const post = (path, body, method = 'POST') => fetch('/api/' + path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const password = 'press-gate-password-' + Math.random().toString(36).slice(2);
  await post('login', { email, password: temporary });
  await post('password', { currentPassword: temporary, newPassword: password });
  const day = new Date().toISOString().slice(0, 10);
  const tx = (id, type, title, amount, accountId, account, category, extra = {}) => ({ id, date: day, type, title, amount, currency: 'IDR', rate: 1, account, accountId, category, note: '', ...extra });
  const workspace = {
    version: 1, demo: false, currency: 'IDR', reportRate: 1, reportDate: '', assetCategories: [], assetGroups: [],
    accounts: [{ id: 'bank', name: 'Bank A', type: 'bank' }, { id: 'wallet', name: 'Wallet B', type: 'bank' }],
    transactions: [tx('t1', 'income', 'Salary', 10000000, 'bank', 'Bank A', 'Salary'), tx('t2', 'expense', 'Coffee', 35000, 'wallet', 'Wallet B', 'Food & drink', { tags: ['coffee'] })],
    budgets: [], debts: [], subscriptions: [], goals: [], investments: [],
  };
  return (await post('workspace', { workspace, revision: 0 }, 'PUT')).status;
}, { email, temporary });
if (status !== 200) { console.error('press-login: workspace not saved (' + status + ')'); process.exit(1); }
await ctx.storageState({ path: out });
console.log('press-login: signed in');
await browser.close();
