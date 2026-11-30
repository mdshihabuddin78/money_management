import test from 'node:test';
import assert from 'node:assert/strict';
import {
  balanceBeforeMonth, monthTotals, monthlyReport, yearTotals,
} from '../assets/js/calculations.js';
import {
  createEmptyData, getStorageKey, loadData, saveData, validateBackup,
} from '../assets/js/storage.js';

class MemoryStorage {
  values = new Map();
  failWrites = false;

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    if (this.failWrites) throw new Error('Storage quota exceeded');
    this.values.set(key, value);
  }
}

globalThis.localStorage = new MemoryStorage();

const salary = {
  id: 'salary-1', type: 'income', categoryId: 'income-salary', amount: 50000,
  date: '2026-01-05', description: 'January salary', paymentMethod: '—', createdAt: '2026-01-05T12:00:00.000Z',
};
const lunch = {
  id: 'food-1', type: 'expense', categoryId: 'expense-food', amount: 1200,
  date: '2026-01-06', description: 'Groceries', paymentMethod: 'Cash', createdAt: '2026-01-06T12:00:00.000Z',
};
const laterIncome = {
  id: 'salary-2', type: 'income', categoryId: 'income-salary', amount: 20000,
  date: '2026-02-01', description: 'February income', paymentMethod: '—', createdAt: '2026-02-01T12:00:00.000Z',
};
const rent = {
  id: 'rent-1', type: 'expense', categoryId: 'expense-house-rent', amount: 15000,
  date: '2026-02-02', description: 'Rent', paymentMethod: 'Bank transfer', createdAt: '2026-02-02T12:00:00.000Z',
};
const sampleTransactions = [salary, lunch, laterIncome, rent];

test('monthly totals and closing balances carry forward previous months', () => {
  assert.deepEqual(monthTotals(sampleTransactions, '2026-01'), {
    income: 50000, expenses: 1200, savings: 48800, transactions: [salary, lunch],
  });
  assert.equal(balanceBeforeMonth(sampleTransactions, '2026-02'), 48800);
  const february = monthlyReport(sampleTransactions, '2026-02');
  assert.equal(february.opening, 48800);
  assert.equal(february.savings, 5000);
  assert.equal(february.closing, 53800);
  assert.equal(february.highest.id, rent.id);
  assert.equal(february.lowest.id, rent.id);
  assert.equal(february.previous.savings, 48800);
});

test('year totals keep savings separate from income transactions', () => {
  assert.deepEqual(yearTotals(sampleTransactions, 2026), {
    income: 70000, expenses: 16200, savings: 53800, balance: 53800, count: 4,
  });
  assert.equal(monthTotals([], '2026-03').savings, 0);
});

test('valid backups round-trip and reject duplicate IDs, invalid dates, and incomplete JSON', () => {
  const backup = { ...createEmptyData(), transactions: sampleTransactions };
  assert.equal(validateBackup(backup).transactions.length, 4);
  assert.throws(() => validateBackup({ ...backup, transactions: [...sampleTransactions, salary] }), /Transaction IDs must be unique/);
  assert.throws(() => validateBackup({
    ...backup,
    transactions: [{ ...salary, id: 'invalid-date', date: '2026-02-31' }],
  }), /transaction in this backup is invalid/);
  assert.throws(() => validateBackup({ transactions: [] }), /complete, supported Moneywise backup/);
});

test('storage safely loads empty data, retains existing records, and reports write failures', () => {
  const storage = globalThis.localStorage;
  storage.values.clear();
  assert.deepEqual(loadData().transactions, []);
  const data = { ...createEmptyData(), transactions: sampleTransactions };
  saveData(data);
  assert.equal(loadData().transactions.length, 4);
  const before = storage.getItem(getStorageKey());
  storage.failWrites = true;
  assert.throws(() => saveData({ ...data, transactions: [salary] }), /could not save this change/);
  storage.failWrites = false;
  assert.equal(storage.getItem(getStorageKey()), before);
  assert.equal(loadData().transactions.length, 4);
});
