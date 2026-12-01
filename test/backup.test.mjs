import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyConfiguration,
  createConfigurationBackup,
  createFullBackup,
  unpackBackup,
} from '../public/backup.js';

const workspace = {
  version: 1,
  demo: false,
  currency: 'IDR',
  reportRate: 1,
  reportDate: '',
  assetCategories: [{ id: 'bank', name: 'Bank', type: 'bank' }],
  assetGroups: [],
  accounts: [{ id: 'bca', name: 'BCA', type: 'bank', categoryId: 'bank' }],
  unassignedCashAssignment: { categoryId: 'bank' },
  transactions: [{ id: 'tx-1' }],
  debts: [{ id: 'debt-1' }],
  subscriptions: [],
  goals: [],
  budgets: [],
  investments: [],
};

test('full backup wraps every workspace field in a versioned portable envelope', () => {
  const backup = createFullBackup(workspace, '2026-12-01T00:00:00.000Z');
  assert.deepEqual(backup, {
    format: 'folio-backup',
    formatVersion: 1,
    exportedAt: '2026-12-01T00:00:00.000Z',
    workspace,
  });
  assert.deepEqual(unpackBackup(backup), { kind: 'full', workspace });
  assert.deepEqual(unpackBackup(workspace), { kind: 'full', workspace });
});

test('configuration backup excludes financial records and authentication data', () => {
  const backup = createConfigurationBackup(workspace, '2026-12-01T00:00:00.000Z');
  assert.equal(backup.format, 'folio-configuration');
  assert.deepEqual(backup.configuration.accounts, workspace.accounts);
  assert.equal('transactions' in backup.configuration, false);
  assert.equal('debts' in backup.configuration, false);
  assert.equal(JSON.stringify(backup).includes('password'), false);
});

test('configuration import merges structures while preserving existing records and references', () => {
  const configured = applyConfiguration(workspace, {
    currency: 'USD',
    reportRate: 16000,
    reportDate: '2026-12-01',
    assetCategories: [{ id: 'wallet', name: 'E-wallet', type: 'emoney' }],
    assetGroups: [],
    accounts: [{ id: 'dana', name: 'DANA', type: 'emoney', categoryId: 'wallet' }],
    unassignedCashAssignment: { categoryId: 'wallet' },
  });
  assert.equal(configured.currency, 'USD');
  assert.deepEqual(configured.transactions, workspace.transactions);
  assert.deepEqual(configured.debts, workspace.debts);
  assert.deepEqual(configured.assetCategories.map(row => row.id), ['bank', 'wallet']);
  assert.deepEqual(configured.accounts.map(row => row.id), ['bca', 'dana']);
  assert.notEqual(configured, workspace);
});

test('backup parser rejects unknown or newer formats', () => {
  assert.equal(unpackBackup({ format: 'other', formatVersion: 1 }), null);
  assert.equal(unpackBackup({ format: 'folio-backup', formatVersion: 2, workspace }), null);
  assert.equal(unpackBackup(null), null);
});
