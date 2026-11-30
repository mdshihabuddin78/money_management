export function monthKey(date) {
  return date.slice(0, 7);
}

export function transactionsForMonth(transactions, month) {
  return transactions.filter((transaction) => monthKey(transaction.date) === month);
}

export function sumByType(transactions, type) {
  return transactions.reduce((total, transaction) => total + (transaction.type === type ? transaction.amount : 0), 0);
}

export function monthTotals(transactions, month) {
  const list = transactionsForMonth(transactions, month);
  const income = sumByType(list, 'income');
  const expenses = sumByType(list, 'expense');
  return { income, expenses, savings: income - expenses, transactions: list };
}

export function balanceBeforeMonth(transactions, month) {
  return transactions.reduce((balance, transaction) => transaction.date.slice(0, 7) < month
    ? balance + (transaction.type === 'income' ? transaction.amount : -transaction.amount)
    : balance, 0);
}

export function monthlyReport(transactions, month) {
  const current = monthTotals(transactions, month);
  const [year, monthNumber] = month.split('-').map(Number);
  const previousDate = new Date(year, monthNumber - 2, 1);
  const previousMonth = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, '0')}`;
  const expenses = current.transactions.filter((transaction) => transaction.type === 'expense');
  const previous = monthTotals(transactions, previousMonth);
  const opening = balanceBeforeMonth(transactions, month);
  return {
    ...current, opening, closing: opening + current.savings,
    highest: expenses.length ? expenses.reduce((a, b) => a.amount > b.amount ? a : b) : null,
    lowest: expenses.length ? expenses.reduce((a, b) => a.amount < b.amount ? a : b) : null,
    previousMonth, previous,
  };
}

export function yearTotals(transactions, year) {
  const records = transactions.filter((transaction) => transaction.date.slice(0, 4) === String(year));
  const income = sumByType(records, 'income');
  const expenses = sumByType(records, 'expense');
  return { income, expenses, savings: income - expenses, balance: balanceBeforeMonth(transactions, `${year + 1}-01`), count: records.length };
}
