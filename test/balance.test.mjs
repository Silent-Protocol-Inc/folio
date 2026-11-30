import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocationEntries, balanceDelta, cashBalanceThrough, unassignedCashThrough, validAllocationLedger } from '../public/balance.js';

const transaction = (date, type, amount, extra = {}) => ({ date, type, amount, rate: 1, ...extra });

test('opening balance creates the full correction for an empty ledger', () => {
  assert.equal(balanceDelta([], '2026-11-20', 2_500_000, 1), 2_500_000);
});

test('later balance corrections use the tracked balance on the effective date', () => {
  const rows = [
    transaction('2026-11-01', 'income', 1_000),
    transaction('2026-11-05', 'expense', 250),
    transaction('2026-11-08', 'income', 100, { balanceAdjustment: true }),
    transaction('2026-11-25', 'expense', 500),
  ];
  assert.equal(cashBalanceThrough(rows, '2026-11-20'), 850);
  assert.equal(balanceDelta(rows, '2026-11-20', 700, 1), -150);
});

test('reporting-currency input is converted against the saved report rate', () => {
  const rows = [transaction('2026-11-01', 'income', 1_600_000)];
  assert.equal(balanceDelta(rows, '2026-11-20', 90, 16_000), -10);
});

test('split allocation moves cash to multiple sources without changing the total', () => {
  const accounts = [{ id: 'bca', name: 'BCA', type: 'bank' }, { id: 'dana', name: 'DANA', type: 'emoney' }];
  const rows = [transaction('2026-11-01', 'income', 5_000_000)];
  const entries = allocationEntries({
    allocationId: 'allocation-1', date: '2026-11-20', currency: 'IDR', rate: 1, rateDate: '', accounts,
    allocations: [{ accountId: 'bca', amount: 3_000_000 }, { accountId: 'dana', amount: 1_000_000 }],
    makeId: (index) => `entry-${index}`,
  });

  assert.equal(entries.length, 3);
  assert.equal(cashBalanceThrough([...rows, ...entries], '2026-11-20'), 5_000_000);
  assert.equal(unassignedCashThrough([...rows, ...entries], '2026-11-20'), 1_000_000);
  assert.equal(cashBalanceThrough(entries.filter((row) => row.accountId === 'bca'), '2026-11-20'), 3_000_000);
  assert.equal(cashBalanceThrough(entries.filter((row) => row.accountId === 'dana'), '2026-11-20'), 1_000_000);
  assert.ok(entries.every((row) => row.balanceAdjustment === true));
});

test('full allocation and reversal preserve the tracked total', () => {
  const accounts = [{ id: 'wallet', name: 'Wallet', type: 'cash' }];
  const rows = [transaction('2026-11-01', 'income', 500)];
  const allocated = allocationEntries({
    allocationId: 'allocation-1', date: '2026-11-20', currency: 'IDR', rate: 1, rateDate: '', accounts,
    allocations: [{ accountId: 'wallet', amount: 500 }], makeId: (index) => `entry-${index}`,
  });
  const reversed = allocationEntries({
    allocationId: 'allocation-2', date: '2026-11-21', currency: 'IDR', rate: 1, rateDate: '', accounts,
    allocations: [{ accountId: 'wallet', amount: 500 }], reverseOf: 'allocation-1', makeId: (index) => `reverse-${index}`,
  });

  assert.equal(unassignedCashThrough([...rows, ...allocated], '2026-11-20'), 0);
  assert.equal(unassignedCashThrough([...rows, ...allocated, ...reversed], '2026-11-21'), 500);
  assert.equal(cashBalanceThrough([...rows, ...allocated, ...reversed], '2026-11-21'), 500);
});

test('allocation rejects invalid destinations and amounts', () => {
  const base = { allocationId: 'allocation-1', date: '2026-11-20', currency: 'IDR', rate: 1, rateDate: '', accounts: [], makeId: String };
  assert.throws(() => allocationEntries({ ...base, allocations: [{ accountId: 'missing', amount: 1 }] }), /destination/);
  assert.throws(() => allocationEntries({ ...base, accounts: [{ id: 'bank', name: 'Bank', type: 'bank' }], allocations: [{ accountId: 'bank', amount: 0 }] }), /positive/);
});

test('allocation ledger validation rejects unbalanced, invalid, and duplicate reversals', () => {
  const accounts = [{ id: 'bank', name: 'Bank', type: 'bank' }];
  const opening = transaction('2026-11-01', 'income', 500);
  const original = allocationEntries({
    allocationId: 'allocation-1', date: '2026-11-20', currency: 'IDR', rate: 1, rateDate: '', accounts,
    allocations: [{ accountId: 'bank', amount: 500 }], makeId: (index) => `entry-${index}`,
  });
  const reverse = allocationEntries({
    allocationId: 'allocation-2', date: '2026-11-21', currency: 'IDR', rate: 1, rateDate: '', accounts,
    allocations: [{ accountId: 'bank', amount: 500 }], reverseOf: 'allocation-1', makeId: (index) => `reverse-${index}`,
  });
  assert.equal(validAllocationLedger([opening, ...original, ...reverse], accounts), true);
  assert.equal(validAllocationLedger([opening, ...original.map((row, index) => index ? { ...row, amount: 499 } : row)], accounts), false);
  assert.equal(validAllocationLedger([opening, ...original], [{ id: 'bank', name: 'Bank', type: 'other' }]), false);
  assert.equal(validAllocationLedger([opening, ...original, ...reverse, ...reverse.map((row) => ({ ...row, id: `again-${row.id}`, cashAllocation: { ...row.cashAllocation, id: 'allocation-3' } }))], accounts), false);
  assert.equal(validAllocationLedger([opening, ...original.map((row) => ({ ...row, amount: 501 }))], accounts), false);
});
