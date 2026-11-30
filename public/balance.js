/* Pure cash-balance calculations shared by the browser UI and regression tests. */
const round = amount => Math.round(amount * 100) / 100;

export const transactionBase = item => round(item.amount * item.rate);

export const cashBalanceThrough = (transactions, date) => transactions
  .filter(item => item.date <= date)
  .reduce((total, item) => total + (item.type === 'income' ? 1 : -1) * transactionBase(item), 0);

export const unassignedCashThrough = (transactions, date) => round(cashBalanceThrough(transactions, date) - transactions
  .filter(item => item.accountId && item.date <= date)
  .reduce((total, item) => total + (item.type === 'income' ? 1 : -1) * transactionBase(item), 0));

export const balanceDelta = (transactions, date, actual, reportRate) =>
  round(actual - cashBalanceThrough(transactions, date) / reportRate);

export function allocationEntries({ allocationId, date, currency, rate, rateDate, accounts, allocations, reverseOf, makeId }) {
  const byId = new Map(accounts.filter(account => ['bank', 'emoney', 'cash'].includes(account.type)).map(account => [account.id, account]));
  if (!allocationId || !allocations.length) throw new Error('Add at least one allocation.');
  const rows = allocations.map(({ accountId, amount }) => {
    const account = byId.get(accountId);
    if (!account) throw new Error('Choose an existing cash destination.');
    const value = round(Number(amount));
    if (!(value > 0 && value <= 100000000000000)) throw new Error('Enter a positive allocation amount.');
    return { account, amount: value };
  });
  const total = round(rows.reduce((sum, row) => sum + row.amount, 0));
  const marker = role => ({ id: allocationId, role, ...(reverseOf ? { reverseOf } : {}) });
  const common = { currency, rate, rateDate, date, category: 'Balance adjustment', balanceAdjustment: true };
  const sourceType = reverseOf ? 'income' : 'expense';
  const destinationType = reverseOf ? 'expense' : 'income';
  return [{
    ...common, id: makeId(0), title: reverseOf ? 'Cash allocation reversal' : 'Cash allocation', amount: total,
    type: sourceType, account: 'Unassigned cash', note: reverseOf ? `Reversal of ${reverseOf}` : 'Allocated from unassigned cash', cashAllocation: marker('source'),
  }, ...rows.map(({ account, amount }, index) => ({
    ...common, id: makeId(index + 1), title: reverseOf ? `Allocation reversal: ${account.name}` : `Allocated to ${account.name}`, amount,
    type: destinationType, account: account.name, accountId: account.id,
    note: reverseOf ? `Returned to unassigned cash from ${account.name}` : `Allocated from unassigned cash to ${account.name}`,
    cashAllocation: marker('destination'),
  }))];
}

export function validAllocationLedger(transactions, accounts) {
  const cashAccountIds = new Set(accounts.filter(account => ['bank', 'emoney', 'cash'].includes(account.type)).map(account => account.id));
  const groups = new Map();
  for (const row of transactions) {
    const marker = row.cashAllocation;
    if (marker === undefined) continue;
    if (!marker || typeof marker !== 'object' || typeof marker.id !== 'string' || !marker.id || !['source', 'destination'].includes(marker.role) ||
      (marker.reverseOf !== undefined && (typeof marker.reverseOf !== 'string' || !marker.reverseOf)) || row.balanceAdjustment !== true) return false;
    if (!groups.has(marker.id)) groups.set(marker.id, []);
    groups.get(marker.id).push(row);
  }
  const reversed = new Set();
  for (const [allocationId, rows] of groups) {
    const source = rows.filter(row => row.cashAllocation.role === 'source');
    const destinations = rows.filter(row => row.cashAllocation.role === 'destination');
    const reverseOf = rows[0].cashAllocation.reverseOf;
    if (source.length !== 1 || destinations.length < 1 || source[0].accountId || destinations.some(row => !cashAccountIds.has(row.accountId)) ||
      rows.some(row => row.cashAllocation.reverseOf !== reverseOf || row.date !== rows[0].date || row.currency !== rows[0].currency || row.rate !== rows[0].rate) ||
      source[0].type !== (reverseOf ? 'income' : 'expense') || destinations.some(row => row.type !== (reverseOf ? 'expense' : 'income')) ||
      round(rows.reduce((total, row) => total + (row.type === 'income' ? 1 : -1) * transactionBase(row), 0)) !== 0) return false;
    if (reverseOf) {
      if (reverseOf === allocationId || reversed.has(reverseOf) || !groups.has(reverseOf) || groups.get(reverseOf)[0].cashAllocation.reverseOf !== undefined) return false;
      reversed.add(reverseOf);
    }
  }
  const ledger = transactions.filter(row => !row.cashAllocation);
  const ordered = [...groups.values()].sort((left, right) => left[0].date.localeCompare(right[0].date) || transactions.indexOf(left[0]) - transactions.indexOf(right[0]));
  for (const rows of ordered) {
    const source = rows.find(row => row.cashAllocation.role === 'source');
    if (!source.cashAllocation.reverseOf && transactionBase(source) > unassignedCashThrough(ledger, source.date)) return false;
    ledger.push(...rows);
  }
  return true;
}
