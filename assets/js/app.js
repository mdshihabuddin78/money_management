function monthKey(date) {
  return date.slice(0, 7);
}

function transactionsForMonth(transactions, month) {
  return transactions.filter((transaction) => monthKey(transaction.date) === month);
}

function sumByType(transactions, type) {
  return transactions.reduce((total, transaction) => total + (transaction.type === type ? transaction.amount : 0), 0);
}

function monthTotals(transactions, month) {
  const list = transactionsForMonth(transactions, month);
  const income = sumByType(list, 'income');
  const expenses = sumByType(list, 'expense');
  return { income, expenses, savings: income - expenses, transactions: list };
}

function balanceBeforeMonth(transactions, month) {
  return transactions.reduce((balance, transaction) => transaction.date.slice(0, 7) < month
    ? balance + (transaction.type === 'income' ? transaction.amount : -transaction.amount)
    : balance, 0);
}

function monthlyReport(transactions, month) {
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

function yearTotals(transactions, year) {
  const records = transactions.filter((transaction) => transaction.date.slice(0, 4) === String(year));
  const income = sumByType(records, 'income');
  const expenses = sumByType(records, 'expense');
  return { income, expenses, savings: income - expenses, balance: balanceBeforeMonth(transactions, `${year + 1}-01`), count: records.length };
}

const STORAGE_KEY = 'moneywise.data.v1';

const DEFAULT_CATEGORIES = [
  { id: 'income-salary', name: 'Monthly Salary', type: 'income', builtIn: true },
  { id: 'income-freelancing', name: 'Freelancing', type: 'income', builtIn: true },
  { id: 'income-business', name: 'Business', type: 'income', builtIn: true },
  { id: 'income-bonus', name: 'Bonus', type: 'income', builtIn: true },
  { id: 'income-other', name: 'Other Income', type: 'income', builtIn: true },
  ...['Food', 'Transport', 'Shopping', 'Family', 'Medical', 'Education', 'House Rent', 'Electricity Bill', 'Internet Bill', 'Entertainment', 'Others']
    .map((name) => ({ id: `expense-${name.toLowerCase().replaceAll(' ', '-')}`, name, type: 'expense', builtIn: true })),
];

function createEmptyData() {
  return {
    version: 1,
    transactions: [],
    categories: DEFAULT_CATEGORIES.map((category) => ({ ...category })),
    savingsTargets: {},
    monthlySavings: {},
    monthlySavingsGoals: {},
    goals: [],
    theme: 'light',
  };
}

function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function normalizeData(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The backup must contain a JSON object.');
  if (value.version !== 1 || !Array.isArray(value.transactions) || !Array.isArray(value.categories) ||
    !value.savingsTargets || typeof value.savingsTargets !== 'object' || Array.isArray(value.savingsTargets) ||
    !Array.isArray(value.goals) || !['light', 'dark'].includes(value.theme)) {
    throw new Error('This file is not a complete, supported Moneywise backup.');
  }
  const data = createEmptyData();

  {
    const categories = value.categories.map((category) => {
      if (!category || typeof category.id !== 'string' || !category.id || typeof category.name !== 'string' || !['income', 'expense'].includes(category.type) || !category.name.trim()) {
        throw new Error('A category in this backup is invalid.');
      }
      return { id: category.id, name: category.name.trim(), type: category.type, builtIn: category.builtIn === true };
    });
    if (new Set(categories.map((category) => category.id)).size !== categories.length) throw new Error('Category IDs must be unique.');
    if (new Set(categories.map((category) => `${category.type}:${category.name.toLocaleLowerCase()}`)).size !== categories.length) {
      throw new Error('Category names must be unique within each type.');
    }
    data.categories = categories;
  }

  {
    const transactions = value.transactions.map((transaction) => {
      if (!transaction || typeof transaction.id !== 'string' || !transaction.id || !['income', 'expense'].includes(transaction.type) ||
        typeof transaction.categoryId !== 'string' || !isValidDate(transaction.date) ||
        typeof transaction.amount !== 'number' || !Number.isFinite(transaction.amount) || transaction.amount <= 0 ||
        typeof transaction.description !== 'string' || typeof transaction.paymentMethod !== 'string') {
        throw new Error('A transaction in this backup is invalid.');
      }
      if (!data.categories.some((category) => category.id === transaction.categoryId && category.type === transaction.type)) {
        throw new Error('A transaction refers to a missing or mismatched category.');
      }
      return {
        id: transaction.id, type: transaction.type, categoryId: transaction.categoryId, date: transaction.date,
        amount: transaction.amount, description: transaction.description.slice(0, 120), paymentMethod: transaction.paymentMethod.slice(0, 40),
        createdAt: typeof transaction.createdAt === 'string' ? transaction.createdAt : new Date(`${transaction.date}T12:00:00`).toISOString(),
      };
    });
    if (new Set(transactions.map((transaction) => transaction.id)).size !== transactions.length) throw new Error('Transaction IDs must be unique.');
    data.transactions = transactions;
  }

  {
    for (const [month, target] of Object.entries(value.savingsTargets)) {
      if (!/^\d{4}-\d{2}$/.test(month) || typeof target !== 'number' || !Number.isFinite(target) || target < 0) throw new Error('A monthly savings target in this backup is invalid.');
      data.savingsTargets[month] = target;
    }
  }

  {
    for (const [month, amount] of Object.entries(value.monthlySavings ?? {})) {
      if (!/^\d{4}-\d{2}$/.test(month) || typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw new Error('A monthly savings amount in this backup is invalid.');
      data.monthlySavings[month] = amount;
    }
  }

  {
    data.goals = value.goals.map((goal) => {
      if (!goal || typeof goal.id !== 'string' || !goal.id || typeof goal.name !== 'string' || !goal.name.trim() ||
        typeof goal.target !== 'number' || !Number.isFinite(goal.target) || goal.target <= 0 ||
        typeof goal.saved !== 'number' || !Number.isFinite(goal.saved) || goal.saved < 0) throw new Error('A savings goal in this backup is invalid.');
      return { id: goal.id, name: goal.name.trim().slice(0, 60), target: goal.target, saved: goal.saved };
    });
    if (new Set(data.goals.map((goal) => goal.id)).size !== data.goals.length) throw new Error('Savings goal IDs must be unique.');
  }
  {
    for (const [month, goalId] of Object.entries(value.monthlySavingsGoals ?? {})) {
      if (!/^\d{4}-\d{2}$/.test(month) || !data.monthlySavings[month] || typeof goalId !== 'string' || !data.goals.some((goal) => goal.id === goalId)) {
        throw new Error('A monthly savings goal link in this backup is invalid.');
      }
      data.monthlySavingsGoals[month] = goalId;
    }
  }
  data.theme = value.theme;
  return data;
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return createEmptyData();
    return normalizeData(JSON.parse(raw));
  } catch (error) {
    console.error('Unable to load Moneywise data:', error);
    throw new Error('Saved data could not be loaded. Your browser storage was not changed. Export or inspect your browser storage before continuing.');
  }
}

function saveData(data) {
  const normalized = normalizeData(data);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    console.error('Unable to save Moneywise data:', error);
    throw new Error('Your browser could not save this change. Check available storage space and try again.');
  }
  return normalized;
}

function validateBackup(value) {
  return normalizeData(value);
}

function getStorageKey() {
  return STORAGE_KEY;
}


const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const amountFormatter = new Intl.NumberFormat('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = { format: (amount) => `৳${amountFormatter.format(amount)}` };
const monthFormat = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' });
const dateFormat = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
const chartColors = ['#635bda', '#25a77b', '#eda94e', '#e46d78', '#52a5d5', '#9c70cf', '#60b4a0', '#ed8957', '#6982db', '#b28e56', '#8392a4'];
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const currentMonth = () => today().slice(0, 7);
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `mw-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);
const monthDate = (month) => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(year, monthNumber - 1, 1);
};
const monthLabel = (month) => monthFormat.format(monthDate(month));
const categoryById = (id) => state.categories.find((category) => category.id === id);
const notify = (title, text = '', icon = 'success') => globalThis.Swal
  ? Swal.fire({ title, text, icon, confirmButtonColor: '#635bda' })
  : window.alert(text ? `${title}\n${text}` : title);
const confirmAction = async (title, text, confirmText = 'Confirm') => {
  if (!globalThis.Swal) return window.confirm(`${title}\n${text}`);
  const result = await Swal.fire({
    title, text, icon: 'warning', showCancelButton: true, confirmButtonText: confirmText,
    confirmButtonColor: '#d96674', cancelButtonColor: '#929cab',
  });
  return result.isConfirmed;
};

let state;
let incomeChart;
let categoryChart;
let currentPage = 1;
const pageSize = 8;
const modalInstances = new Map();
const showModal = (id) => {
  const element = document.getElementById(id);
  if (globalThis.bootstrap?.Modal) {
    let modal = modalInstances.get(id);
    if (!modal) {
      modal = new bootstrap.Modal(element);
      modalInstances.set(id, modal);
    }
    modal.show();
  } else {
    element.classList.add('show', 'modal-fallback');
    element.style.display = 'block';
    element.setAttribute('aria-modal', 'true');
    element.removeAttribute('aria-hidden');
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop fade show modal-fallback-backdrop';
    backdrop.dataset.modal = id;
    document.body.append(backdrop);
    document.body.classList.add('modal-open');
  }
};
const hideModal = (id) => {
  const element = document.getElementById(id);
  if (modalInstances.has(id)) {
    modalInstances.get(id).hide();
    return;
  }
  element.classList.remove('show', 'modal-fallback');
  element.style.display = '';
  element.setAttribute('aria-hidden', 'true');
  document.querySelectorAll(`.modal-fallback-backdrop[data-modal="${id}"]`).forEach((backdrop) => backdrop.remove());
  if (!$('.modal-fallback.show')) document.body.classList.remove('modal-open');
};

function persist(nextState = state) {
  state = saveData(nextState);
}

function setTheme() {
  document.body.classList.toggle('dark', state.theme === 'dark');
  const button = $('#themeToggle');
  button.querySelector('i').className = state.theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon-stars';
  button.querySelector('span').textContent = state.theme === 'dark' ? 'Light appearance' : 'Dark appearance';
}

function activeView() {
  const requested = location.hash.slice(1);
  return document.getElementById(`view-${requested}`) ? requested : 'dashboard';
}

function dashboardGreeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

function navigate(view) {
  const views = ['dashboard', 'transactions', 'reports', 'savings', 'categories', 'backup'];
  const selected = views.includes(view) ? view : 'dashboard';
  $$('.view-panel').forEach((panel) => panel.classList.toggle('active', panel.id === `view-${selected}`));
  $$('.side-nav [data-view]').forEach((link) => link.classList.toggle('active', link.dataset.view === selected));
  const titles = {
    dashboard: `${dashboardGreeting()} <span class="wave">✦</span>`,
    transactions: 'Transactions', reports: 'Monthly reports', savings: 'Savings goals',
    categories: 'Categories', backup: 'Backup &amp; data',
  };
  $('#pageTitle').innerHTML = titles[selected];
  $('#sidebar').classList.remove('open');
  if (selected === 'transactions') renderTransactions();
  if (selected === 'reports') renderReport();
  if (selected === 'savings') renderSavings();
  if (selected === 'categories') renderCategories();
}

function transactionIcon(transaction) {
  if (transaction.type === 'income') return 'bi-arrow-down-left';
  const name = categoryById(transaction.categoryId)?.name.toLowerCase() ?? '';
  if (name.includes('food')) return 'bi-cup-hot';
  if (name.includes('transport')) return 'bi-bus-front';
  if (name.includes('medical')) return 'bi-heart-pulse';
  if (name.includes('shopping')) return 'bi-bag';
  if (name.includes('rent') || name.includes('house')) return 'bi-house';
  return 'bi-arrow-up-right';
}

function sortedTransactions(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

function renderDashboard() {
  const month = $('#dashboardMonth').value || currentMonth();
  const summary = monthTotals(state.transactions, month);
  const totalBalance = state.transactions.reduce((total, transaction) => total + (transaction.type === 'income' ? transaction.amount : -transaction.amount), 0);
  $('#balanceValue').textContent = money.format(totalBalance);
  $('#incomeValue').textContent = money.format(summary.income);
  $('#expenseValue').textContent = money.format(summary.expenses);
  $('#remainingValue').textContent = money.format(summary.savings);
  const savedAmount = state.monthlySavings[month] ?? 0;
  $('#savingsValue').textContent = money.format(savedAmount);
  $('#incomeFoot').textContent = monthLabel(month);
  $('#expenseFoot').textContent = monthLabel(month);
  const linkedGoal = state.goals.find((goal) => goal.id === state.monthlySavingsGoals[month]);
  $('#savingsFoot').textContent = linkedGoal ? `Added to ${linkedGoal.name}` : state.monthlySavings[month] !== undefined ? 'Your entered savings amount' : 'Add this month’s savings';
  renderCharts(month);
  renderRecent();
  renderDaily();
  renderYearOverview();
}

function renderCharts(selectedMonth) {
  if (!globalThis.Chart) return;
  const start = monthDate(selectedMonth);
  const labels = [];
  const incomes = [];
  const expenses = [];
  for (let offset = 5; offset >= 0; offset -= 1) {
    const date = new Date(start.getFullYear(), start.getMonth() - offset, 1);
    const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const totals = monthTotals(state.transactions, month);
    labels.push(date.toLocaleDateString('en', { month: 'short' }));
    incomes.push(totals.income);
    expenses.push(totals.expenses);
  }
  const chartText = getComputedStyle(document.body).getPropertyValue('--muted').trim() || '#8792a3';
  const gridColor = getComputedStyle(document.body).getPropertyValue('--line').trim() || '#edf0f5';
  const context = $('#incomeExpenseChart');
  if (incomeChart) incomeChart.destroy();
  incomeChart = new Chart(context, {
    type: 'bar',
    data: { labels, datasets: [
      { label: 'Income', data: incomes, backgroundColor: '#635bda', borderRadius: 4, maxBarThickness: 20 },
      { label: 'Expenses', data: expenses, backgroundColor: '#a5ddcb', borderRadius: 4, maxBarThickness: 20 },
    ] },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: (contextItem) => `${contextItem.dataset.label}: ${money.format(contextItem.raw)}` } } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: chartText, font: { size: 9 } } },
        y: { beginAtZero: true, grid: { color: gridColor }, border: { display: false }, ticks: { color: chartText, font: { size: 9 }, maxTicksLimit: 5, callback: (value) => Number(value) >= 1000 ? `${Number(value) / 1000}k` : value } },
      },
    },
  });

  const categoryTotals = new Map();
  for (const transaction of monthTotals(state.transactions, selectedMonth).transactions) {
    if (transaction.type === 'expense') categoryTotals.set(transaction.categoryId, (categoryTotals.get(transaction.categoryId) ?? 0) + transaction.amount);
  }
  const entries = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1]);
  const displayEntries = entries.slice(0, 5);
  const otherAmount = entries.slice(5).reduce((total, entry) => total + entry[1], 0);
  if (otherAmount > 0) displayEntries.push(['__other__', otherAmount]);
  const colors = displayEntries.map((_, index) => chartColors[index % chartColors.length]);
  $('#donutTotal').textContent = money.format(sumByType(monthTotals(state.transactions, selectedMonth).transactions, 'expense'));
  $('#categoryLegend').innerHTML = displayEntries.length
    ? displayEntries.slice(0, 6).map(([id, amount], index) => {
      const name = id === '__other__' ? 'Other categories' : categoryById(id)?.name ?? 'Unknown';
      return `<div class="legend-item"><i style="background:${colors[index]}"></i><span>${escapeHTML(name)}</span><strong>${money.format(amount)}</strong></div>`;
    }).join('')
    : '<div class="empty-inline" style="grid-column:1/-1;height:52px">No expenses for this month yet.</div>';
  if (categoryChart) categoryChart.destroy();
  categoryChart = new Chart($('#categoryChart'), {
    type: 'doughnut',
    data: { labels: displayEntries.map(([id]) => id === '__other__' ? 'Other categories' : categoryById(id)?.name ?? 'Unknown'), datasets: [{ data: displayEntries.map((entry) => entry[1]), backgroundColor: colors, borderWidth: 0, hoverOffset: 4 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '76%', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (contextItem) => `${contextItem.label}: ${money.format(contextItem.raw)}` } } } },
  });
}

function renderRecent() {
  const recent = sortedTransactions(state.transactions).slice(0, 5);
  $('#recentTransactions').innerHTML = recent.length ? recent.map((transaction) => {
    const category = categoryById(transaction.categoryId);
    const isIncome = transaction.type === 'income';
    return `<div class="recent-row"><span class="transaction-symbol ${isIncome ? '' : 'expense'}"><i class="bi ${transactionIcon(transaction)}"></i></span><div class="recent-details"><strong>${escapeHTML(transaction.description || category?.name || 'Transaction')}</strong><span>${escapeHTML(category?.name ?? 'Uncategorized')} · ${dateFormat.format(new Date(`${transaction.date}T12:00:00`))}</span></div><strong class="recent-amount ${isIncome ? 'amount-income' : 'amount-expense'}">${isIncome ? '+' : '−'}${money.format(transaction.amount)}</strong></div>`;
  }).join('') : '<div class="empty-inline"><i class="bi bi-journal-plus"></i>No transactions yet. Add one to get started.</div>';
}

function renderDaily() {
  const daily = state.transactions.filter((transaction) => transaction.type === 'expense' && transaction.date === today());
  $('#dailyDateLabel').textContent = dateFormat.format(new Date(`${today()}T12:00:00`));
  $('#dailyTotal').textContent = money.format(sumByType(daily, 'expense'));
  $('#dailyItems').innerHTML = daily.length ? sortedTransactions(daily).map((transaction) => `<div class="daily-item"><span>${escapeHTML(transaction.description || categoryById(transaction.categoryId)?.name || 'Expense')}</span><strong>−${money.format(transaction.amount)}</strong></div>`).join('') : '<div class="empty-inline" style="height:54px">No expenses recorded today.</div>';
}

function renderYearOverview() {
  const year = new Date().getFullYear();
  const totals = yearTotals(state.transactions, year);
  $('#overviewYear').textContent = year;
  $('#yearIncome').textContent = money.format(totals.income);
  $('#yearExpense').textContent = money.format(totals.expenses);
  $('#yearSavings').textContent = money.format(totals.savings);
  $('#yearCount').textContent = String(totals.count);
}

function filteredTransactions() {
  const search = $('#searchFilter').value.trim().toLocaleLowerCase();
  const type = $('#typeFilter').value;
  const categoryId = $('#categoryFilter').value;
  const date = $('#dateFilter').value;
  const month = $('#monthFilter').value;
  const year = $('#yearFilter').value;
  return sortedTransactions(state.transactions.filter((transaction) => {
    const category = categoryById(transaction.categoryId)?.name ?? '';
    const searchText = `${transaction.description} ${category} ${transaction.paymentMethod}`.toLocaleLowerCase();
    return (!search || searchText.includes(search)) &&
      (!type || transaction.type === type) &&
      (!categoryId || transaction.categoryId === categoryId) &&
      (!date || transaction.date === date) &&
      (!month || monthKey(transaction.date) === month) &&
      (!year || transaction.date.startsWith(year));
  }));
}

function renderTransactions() {
  const categoryFilter = $('#categoryFilter');
  const priorCategory = categoryFilter.value;
  categoryFilter.innerHTML = '<option value="">All categories</option>' + state.categories
    .map((category) => `<option value="${escapeHTML(category.id)}">${escapeHTML(category.name)} (${category.type})</option>`).join('');
  if (state.categories.some((category) => category.id === priorCategory)) categoryFilter.value = priorCategory;
  const years = [...new Set(state.transactions.map((transaction) => transaction.date.slice(0, 4)))].sort().reverse();
  const yearSelect = $('#yearFilter');
  const priorYear = yearSelect.value;
  yearSelect.innerHTML = '<option value="">All years</option>' + years.map((year) => `<option value="${year}">${year}</option>`).join('');
  if (years.includes(priorYear)) yearSelect.value = priorYear;

  const filtered = filteredTransactions();
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  currentPage = Math.min(currentPage, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  $('#transactionRows').innerHTML = visible.map((transaction) => {
    const category = categoryById(transaction.categoryId);
    const isIncome = transaction.type === 'income';
    const label = transaction.description || category?.name || 'Transaction';
    return `<tr><td><div class="table-primary-cell"><span class="transaction-symbol ${isIncome ? '' : 'expense'}"><i class="bi ${transactionIcon(transaction)}"></i></span><div><strong>${escapeHTML(label)}</strong><span>${isIncome ? 'Income' : 'Expense'}</span></div></div></td><td class="table-category">${escapeHTML(category?.name ?? 'Uncategorized')}</td><td class="table-date">${dateFormat.format(new Date(`${transaction.date}T12:00:00`))}</td><td class="table-payment">${escapeHTML(transaction.paymentMethod || '—')}</td><td class="text-end"><strong class="recent-amount ${isIncome ? 'amount-income' : 'amount-expense'}">${isIncome ? '+' : '−'}${money.format(transaction.amount)}</strong></td><td><div class="table-actions"><button class="table-action" type="button" data-edit-transaction="${escapeHTML(transaction.id)}" aria-label="Edit transaction"><i class="bi bi-pencil"></i></button><button class="table-action delete" type="button" data-delete-transaction="${escapeHTML(transaction.id)}" aria-label="Delete transaction"><i class="bi bi-trash3"></i></button></div></td></tr>`;
  }).join('');
  $('#transactionEmpty').classList.toggle('d-none', filtered.length > 0);
  $('#paginationInfo').textContent = filtered.length ? `Showing ${Math.min((currentPage - 1) * pageSize + 1, filtered.length)}–${Math.min(currentPage * pageSize, filtered.length)} of ${filtered.length} transactions` : 'Showing 0 transactions';
  $('#pageIndicator').textContent = `${currentPage} / ${pageCount}`;
  $('#prevPage').disabled = currentPage <= 1;
  $('#nextPage').disabled = currentPage >= pageCount;
}

function resetTransactionFilters() {
  for (const id of ['searchFilter', 'typeFilter', 'categoryFilter', 'dateFilter', 'monthFilter', 'yearFilter']) {
    $(`#${id}`).value = '';
  }
  currentPage = 1;
}

function renderReport() {
  const month = $('#reportMonth').value || currentMonth();
  const report = monthlyReport(state.transactions, month);
  const year = Number(month.slice(0, 4));
  const yearly = yearTotals(state.transactions, year);
  $('#reportIncome').textContent = money.format(report.income);
  $('#reportExpense').textContent = money.format(report.expenses);
  const monthSavings = state.monthlySavings[month] ?? 0;
  const previousSavings = state.monthlySavings[report.previousMonth] ?? 0;
  $('#reportSavings').textContent = money.format(monthSavings);
  $('#openingBalance').textContent = money.format(report.opening);
  $('#closingBalance').textContent = money.format(report.closing);
  $('#highestExpense').textContent = report.highest ? `${money.format(report.highest.amount)} · ${categoryById(report.highest.categoryId)?.name ?? 'Unknown'}` : '—';
  $('#lowestExpense').textContent = report.lowest ? `${money.format(report.lowest.amount)} · ${categoryById(report.lowest.categoryId)?.name ?? 'Unknown'}` : '—';
  const delta = monthSavings - previousSavings;
  const direction = delta > 0 ? 'more' : delta < 0 ? 'less' : 'the same as';
  $('#comparisonBox').innerHTML = `<span class="comparison-title">${escapeHTML(monthLabel(report.previousMonth))} compared with ${escapeHTML(monthLabel(month))}</span><div class="comparison-line"><span>Previous month savings</span><strong>${money.format(previousSavings)}</strong></div><div class="comparison-line"><span>Selected month savings</span><strong>${money.format(monthSavings)}</strong></div><div class="comparison-note">${delta === 0 ? 'Savings are unchanged' : `Savings are ${money.format(Math.abs(delta))} ${direction}`} compared with the previous month.</div>`;
  $('#yearlyReportCaption').textContent = `January – December ${year}`;
  $('#reportYearIncome').textContent = money.format(yearly.income);
  $('#reportYearExpense').textContent = money.format(yearly.expenses);
  $('#reportYearSavings').textContent = money.format(Object.entries(state.monthlySavings).reduce((total, [key, amount]) => total + (key.startsWith(String(year)) ? amount : 0), 0));
  $('#reportYearBalance').textContent = money.format(yearly.balance);
}

function renderSavings() {
  const month = $('#savingsMonth').value || currentMonth();
  const savings = state.monthlySavings[month] ?? 0;
  const target = state.savingsTargets[month] ?? 0;
  const progress = target > 0 ? Math.max(0, Math.min(100, savings / target * 100)) : 0;
  $('#actualSavings').textContent = money.format(savings);
  $('#targetAmount').textContent = money.format(target);
  $('#targetProgress').style.width = `${progress}%`;
  $('#targetProgress').setAttribute('aria-valuenow', String(Math.round(progress)));
  $('#progressPercent').textContent = `${Math.round(progress)}%`;
  $('#progressCaption').textContent = target > 0 ? (savings >= target ? 'You’ve reached your target!' : `${money.format(Math.max(0, target - savings))} to go`) : 'Set a target to start tracking';

  $('#goalsList').innerHTML = state.goals.length ? state.goals.map((goal) => {
    const percentage = Math.min(100, goal.saved / goal.target * 100);
    return `<article class="goal-card"><div class="goal-top"><span class="goal-icon"><i class="bi bi-stars"></i></span><div class="goal-actions"><button class="table-action" type="button" data-edit-goal="${escapeHTML(goal.id)}" aria-label="Edit savings goal"><i class="bi bi-pencil"></i></button><button class="table-action delete" type="button" data-delete-goal="${escapeHTML(goal.id)}" aria-label="Delete savings goal"><i class="bi bi-trash3"></i></button></div></div><h4>${escapeHTML(goal.name)}</h4><p>${money.format(goal.saved)} saved of ${money.format(goal.target)}</p><div class="progress"><div class="progress-bar" style="width:${percentage}%"></div></div><div class="goal-progress-label"><span>${Math.round(percentage)}% complete</span><span>${money.format(Math.max(0, goal.target - goal.saved))} left</span></div></article>`;
  }).join('') : '<div class="goals-empty">No savings goals yet. Create one to start planning.</div>';
  const year = Number(month.slice(0, 4));
  $('#savingsYear').textContent = String(year);
  $('#yearlySavings').innerHTML = Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, '0')}`;
    const amount = state.monthlySavings[key] ?? 0;
    return `<div class="year-month"><span>${monthDate(key).toLocaleDateString('en', { month: 'short' })}</span><strong>${money.format(amount)}</strong></div>`;
  }).join('');
}

function openMonthlySavingsForm(month) {
  $('#monthlySavingsMonth').value = month;
  $('#monthlySavingsInput').value = state.monthlySavings[month] ?? '';
  const goalSelect = $('#monthlySavingsGoal');
  goalSelect.innerHTML = '<option value="">No goal selected</option>' + state.goals.map((goal) => `<option value="${escapeHTML(goal.id)}">${escapeHTML(goal.name)}</option>`).join('');
  goalSelect.value = state.monthlySavingsGoals[month] ?? '';
  goalSelect.required = state.goals.length > 0;
  $('#monthlySavingsHint').textContent = state.goals.length
    ? `Choose a goal to add this ${monthLabel(month)} saving to its progress.`
    : 'Create a savings goal first to connect this amount to goal progress.';
  setFormError('#monthlySavingsError', '');
  showModal('monthlySavingsModal');
}

function renderCategories() {
  for (const type of ['income', 'expense']) {
    const categories = state.categories.filter((category) => category.type === type);
    $(`#${type}CategoryCount`).textContent = String(categories.length);
    $(`#${type}Categories`).innerHTML = categories.length ? categories.map((category) => `<div class="category-row"><span class="transaction-symbol ${type === 'expense' ? 'expense' : ''}"><i class="bi ${type === 'income' ? 'bi-arrow-down-left' : 'bi-tag'}"></i></span><strong>${escapeHTML(category.name)}</strong>${category.builtIn ? '<span class="built-in-label">Default</span>' : ''}<button class="table-action" type="button" data-edit-category="${escapeHTML(category.id)}" aria-label="Edit category"><i class="bi bi-pencil"></i></button><button class="table-action delete" type="button" data-delete-category="${escapeHTML(category.id)}" aria-label="Delete category"><i class="bi bi-trash3"></i></button></div>`).join('') : '<div class="category-empty">No categories yet.</div>';
  }
}

function refreshAfterSave(nextState = state) {
  state = saveData(nextState);
  renderDashboard();
  renderTransactions();
  renderReport();
  renderSavings();
  renderCategories();
}

function fillTransactionCategories(type, selectedId = '') {
  const categories = state.categories.filter((category) => category.type === type);
  $('#transactionCategory').innerHTML = categories.length
    ? categories.map((category) => `<option value="${escapeHTML(category.id)}">${escapeHTML(category.name)}</option>`).join('')
    : '<option value="">Add a category first</option>';
  if (categories.some((category) => category.id === selectedId)) $('#transactionCategory').value = selectedId;
}

function openTransactionForm(transaction = null) {
  const form = $('#transactionForm');
  form.reset();
  $('#formError').classList.add('d-none');
  $('#transactionId').value = transaction?.id ?? '';
  const type = transaction?.type ?? 'expense';
  $('#transactionType').value = type;
  $$('.type-option').forEach((button) => button.classList.toggle('active', button.dataset.type === type));
  fillTransactionCategories(type, transaction?.categoryId ?? '');
  $('#transactionDate').value = transaction?.date ?? today();
  $('#transactionAmount').value = transaction?.amount ?? '';
  $('#transactionDescription').value = transaction?.description ?? '';
  $('#transactionPayment').value = transaction?.paymentMethod ?? 'Cash';
  $('#paymentGroup').classList.toggle('d-none', type === 'income');
  $('#transactionModalTitle').textContent = transaction ? 'Edit transaction' : 'New transaction';
  showModal('transactionModal');
}

function setFormError(id, message) {
  const element = $(id);
  element.textContent = message;
  element.classList.toggle('d-none', !message);
}

async function saveTransaction(event) {
  event.preventDefault();
  setFormError('#formError', '');
  const id = $('#transactionId').value || makeId();
  const type = $('#transactionType').value;
  const categoryId = $('#transactionCategory').value;
  const amount = Number($('#transactionAmount').value);
  const date = $('#transactionDate').value;
  const existing = state.transactions.find((transaction) => transaction.id === id);
  if (!existing && state.transactions.some((transaction) => transaction.id === id)) {
    setFormError('#formError', 'Could not create a unique transaction ID. Please try again.');
    return;
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    setFormError('#formError', 'Enter an amount greater than zero.');
    return;
  }
  if (!date || Number.isNaN(Date.parse(`${date}T00:00:00`))) {
    setFormError('#formError', 'Choose a valid transaction date.');
    return;
  }
  if (!state.categories.some((category) => category.id === categoryId && category.type === type)) {
    setFormError('#formError', `Add an ${type} category before saving this transaction.`);
    return;
  }
  if (amount > Number.MAX_SAFE_INTEGER) {
    setFormError('#formError', 'Enter a smaller amount.');
    return;
  }
  const transaction = {
    id, type, categoryId, amount, date,
    description: $('#transactionDescription').value.trim(),
    paymentMethod: type === 'income' ? '—' : $('#transactionPayment').value,
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
  const next = existing
    ? state.transactions.map((item) => item.id === id ? transaction : item)
    : [...state.transactions, transaction];
  try {
    refreshAfterSave({ ...state, transactions: next });
    hideModal('transactionModal');
    navigate(activeView());
  } catch (error) {
    setFormError('#formError', error.message);
  }
}

function openCategoryForm(category = null) {
  $('#categoryForm').reset();
  $('#categoryId').value = category?.id ?? '';
  $('#categoryName').value = category?.name ?? '';
  $('#categoryType').value = category?.type ?? 'expense';
  $('#categoryModalTitle').textContent = category ? 'Edit category' : 'Add category';
  setFormError('#categoryError', '');
  showModal('categoryModal');
}

function openGoalForm(goal = null) {
  $('#goalForm').reset();
  $('#goalId').value = goal?.id ?? '';
  $('#goalName').value = goal?.name ?? '';
  $('#goalTarget').value = goal?.target ?? '';
  $('#goalSaved').value = goal?.saved ?? 0;
  $('#goalModalTitle').textContent = goal ? 'Edit savings goal' : 'New savings goal';
  setFormError('#goalError', '');
  showModal('goalModal');
}

function downloadFile(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const rows = [['Date', 'Type', 'Category', 'Description', 'Payment method', 'Amount (BDT)']];
  for (const transaction of sortedTransactions(state.transactions)) {
    rows.push([
      transaction.date,
      transaction.type,
      categoryById(transaction.categoryId)?.name ?? 'Uncategorized',
      transaction.description,
      transaction.paymentMethod,
      transaction.amount.toFixed(2),
    ]);
  }
  const csv = rows.map((row) => row.map((field) => {
    const value = String(field);
    const safeValue = /^[\t\r ]*[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safeValue.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
  downloadFile(`moneywise-transactions-${today()}.csv`, `\uFEFF${csv}`, 'text/csv;charset=utf-8');
}

async function importBackup(file) {
  if (!file) return;
  try {
    const imported = validateBackup(JSON.parse(await file.text()));
    const confirmed = await confirmAction('Replace current data?', `This backup contains ${imported.transactions.length} transactions. Your current data will be replaced.`, 'Restore backup');
    if (!confirmed) return;
    state = saveData(imported);
    $('#dashboardMonth').value = currentMonth();
    $('#reportMonth').value = currentMonth();
    $('#savingsMonth').value = currentMonth();
    resetTransactionFilters();
    setTheme();
    refreshAfterSave();
    notify('Backup restored', 'Your financial data has been restored.');
  } catch (error) {
    console.error('Unable to import Moneywise backup:', error);
    notify('Backup not restored', error.message || 'This file could not be read as a valid backup.', 'error');
  } finally {
    $('#importFile').value = '';
  }
}

function wireEvents() {
  document.addEventListener('click', async (event) => {
    const viewLink = event.target.closest('[data-view]');
    if (viewLink) {
      event.preventDefault();
      const view = viewLink.dataset.view;
      if (location.hash === `#${view}`) navigate(view);
      else location.hash = view;
    }
    const addTransaction = event.target.closest('[data-action="add-transaction"]');
    if (addTransaction) openTransactionForm();
    const edit = event.target.closest('[data-edit-transaction]');
    if (edit) openTransactionForm(state.transactions.find((item) => item.id === edit.dataset.editTransaction));
    const remove = event.target.closest('[data-delete-transaction]');
    if (remove) {
      const transaction = state.transactions.find((item) => item.id === remove.dataset.deleteTransaction);
      if (transaction && await confirmAction('Delete this transaction?', 'This record will be permanently removed.', 'Delete transaction')) {
        try {
          refreshAfterSave({ ...state, transactions: state.transactions.filter((item) => item.id !== transaction.id) });
          notify('Transaction deleted');
        } catch (error) {
          notify('Transaction could not be deleted', error.message, 'error');
        }
      }
    }
    const editCategory = event.target.closest('[data-edit-category]');
    if (editCategory) openCategoryForm(state.categories.find((item) => item.id === editCategory.dataset.editCategory));
    const removeCategory = event.target.closest('[data-delete-category]');
    if (removeCategory) {
      const category = state.categories.find((item) => item.id === removeCategory.dataset.deleteCategory);
      if (!category) return;
      if (state.transactions.some((transaction) => transaction.categoryId === category.id)) {
        notify('Category is in use', 'Reassign or delete its transactions before removing this category.', 'info');
      } else if (await confirmAction(`Delete “${category.name}”?`, 'This category will be removed.', 'Delete category')) {
        try {
          refreshAfterSave({ ...state, categories: state.categories.filter((item) => item.id !== category.id) });
          notify('Category deleted');
        } catch (error) {
          notify('Category could not be deleted', error.message, 'error');
        }
      }
    }
    const editGoal = event.target.closest('[data-edit-goal]');
    if (editGoal) openGoalForm(state.goals.find((item) => item.id === editGoal.dataset.editGoal));
    const removeGoal = event.target.closest('[data-delete-goal]');
    if (removeGoal && await confirmAction('Delete this savings goal?', 'Your goal progress will be removed.', 'Delete goal')) {
      try {
        const monthlySavingsGoals = Object.fromEntries(Object.entries(state.monthlySavingsGoals).filter(([, goalId]) => goalId !== removeGoal.dataset.deleteGoal));
        refreshAfterSave({ ...state, goals: state.goals.filter((goal) => goal.id !== removeGoal.dataset.deleteGoal), monthlySavingsGoals });
        notify('Savings goal deleted');
      } catch (error) {
        notify('Savings goal could not be deleted', error.message, 'error');
      }
    }
    const typeButton = event.target.closest('.type-option');
    if (typeButton) {
      $('#transactionType').value = typeButton.dataset.type;
      $$('.type-option').forEach((button) => button.classList.toggle('active', button === typeButton));
      $('#paymentGroup').classList.toggle('d-none', typeButton.dataset.type === 'income');
      fillTransactionCategories(typeButton.dataset.type);
    }
    const closeButton = event.target.closest('[data-bs-dismiss="modal"]');
    if (closeButton) {
      const modal = closeButton.closest('.modal');
      if (modal) hideModal(modal.id);
    }
    if (event.target.classList.contains('modal-fallback-backdrop')) hideModal(event.target.dataset.modal);
  });

  window.addEventListener('hashchange', () => navigate(activeView()));
  $('#menuToggle').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  $('#themeToggle').addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    try {
      persist({ ...state, theme: nextTheme });
    } catch (error) {
      notify('Appearance could not be changed', error.message, 'error');
      return;
    }
    setTheme();
    renderDashboard();
  });
  $('#dashboardMonth').addEventListener('change', renderDashboard);
  $('#reportMonth').addEventListener('change', renderReport);
  $('#savingsMonth').addEventListener('change', renderSavings);
  $('#editDashboardSavings').addEventListener('click', () => openMonthlySavingsForm($('#dashboardMonth').value || currentMonth()));
  $('#editSavingsAmount').addEventListener('click', () => openMonthlySavingsForm($('#savingsMonth').value || currentMonth()));
  $('#monthlySavingsForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const amount = Number($('#monthlySavingsInput').value);
    const month = $('#monthlySavingsMonth').value;
    const goalId = $('#monthlySavingsGoal').value;
    if (!Number.isFinite(amount) || amount < 0) return setFormError('#monthlySavingsError', 'Enter a valid savings amount.');
    if (state.goals.length && !goalId) return setFormError('#monthlySavingsError', 'Choose a goal for this savings amount.');
    const monthlySavings = { ...state.monthlySavings };
    const monthlySavingsGoals = { ...state.monthlySavingsGoals };
    const previousAmount = monthlySavings[month] ?? 0;
    const previousGoalId = monthlySavingsGoals[month];
    if (amount === 0) delete monthlySavings[month];
    else monthlySavings[month] = amount;
    if (amount === 0 || !goalId) delete monthlySavingsGoals[month];
    else monthlySavingsGoals[month] = goalId;
    const goals = state.goals.map((goal) => {
      let saved = goal.saved;
      if (goal.id === previousGoalId) saved = Math.max(0, saved - previousAmount);
      if (goal.id === goalId && amount > 0) saved += amount;
      return saved === goal.saved ? goal : { ...goal, saved };
    });
    try {
      refreshAfterSave({ ...state, monthlySavings, monthlySavingsGoals, goals });
      hideModal('monthlySavingsModal');
      notify('Monthly savings updated');
    } catch (error) {
      setFormError('#monthlySavingsError', error.message);
    }
  });
  $('#transactionForm').addEventListener('submit', saveTransaction);
  for (const id of ['searchFilter', 'typeFilter', 'categoryFilter', 'dateFilter', 'monthFilter', 'yearFilter']) {
    $(`#${id}`).addEventListener(id === 'searchFilter' ? 'input' : 'change', () => { currentPage = 1; renderTransactions(); });
  }
  $('#prevPage').addEventListener('click', () => { currentPage = Math.max(1, currentPage - 1); renderTransactions(); });
  $('#nextPage').addEventListener('click', () => { currentPage += 1; renderTransactions(); });
  $('#addCategory').addEventListener('click', () => openCategoryForm());
  $('#categoryForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = $('#categoryId').value;
    const name = $('#categoryName').value.trim();
    const type = $('#categoryType').value;
    if (!name) return setFormError('#categoryError', 'Enter a category name.');
    if (state.categories.some((category) => category.id !== id && category.type === type && category.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      return setFormError('#categoryError', 'A category with this name already exists.');
    }
    const existing = state.categories.find((category) => category.id === id);
    if (existing && existing.type !== type && state.transactions.some((transaction) => transaction.categoryId === id)) {
      return setFormError('#categoryError', 'This category is used by transactions. Reassign them before changing the category type.');
    }
    let categories;
    if (existing) {
      categories = state.categories.map((category) => category.id === id ? { ...category, name, type } : category);
    } else {
      const newId = makeId();
      if (state.categories.some((category) => category.id === newId)) return setFormError('#categoryError', 'Could not create a unique category ID. Please try again.');
      categories = [...state.categories, { id: newId, name, type, builtIn: false }];
    }
    try {
      refreshAfterSave({ ...state, categories });
      hideModal('categoryModal');
      notify(existing ? 'Category updated' : 'Category added');
    } catch (error) {
      setFormError('#categoryError', error.message);
    }
  });
  $('#addGoal').addEventListener('click', () => openGoalForm());
  $('#goalForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = $('#goalId').value;
    const name = $('#goalName').value.trim();
    const target = Number($('#goalTarget').value);
    const saved = Number($('#goalSaved').value);
    if (!name || !Number.isFinite(target) || target <= 0 || !Number.isFinite(saved) || saved < 0) return setFormError('#goalError', 'Enter a name, a target greater than zero, and valid saved progress.');
    const goal = { id: id || makeId(), name, target, saved };
    if (!id && state.goals.some((item) => item.id === goal.id)) return setFormError('#goalError', 'Could not create a unique goal ID. Please try again.');
    const goals = id ? state.goals.map((item) => item.id === id ? goal : item) : [...state.goals, goal];
    try {
      refreshAfterSave({ ...state, goals });
      hideModal('goalModal');
      notify(id ? 'Savings goal updated' : 'Savings goal created');
    } catch (error) {
      setFormError('#goalError', error.message);
    }
  });
  $('#editTarget').addEventListener('click', () => {
    $('#targetInput').value = state.savingsTargets[$('#savingsMonth').value] ?? 0;
    setFormError('#targetError', '');
    showModal('targetModal');
  });
  $('#targetForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const amount = Number($('#targetInput').value);
    if (!Number.isFinite(amount) || amount < 0) return setFormError('#targetError', 'Enter a valid target amount, or 0 to remove it.');
    const month = $('#savingsMonth').value;
    const savingsTargets = { ...state.savingsTargets };
    if (amount === 0) delete savingsTargets[month];
    else savingsTargets[month] = amount;
    try {
      refreshAfterSave({ ...state, savingsTargets });
      hideModal('targetModal');
      notify('Savings target updated');
    } catch (error) {
      setFormError('#targetError', error.message);
    }
  });
  $('#exportBackup').addEventListener('click', () => downloadFile(`moneywise-backup-${today()}.json`, `${JSON.stringify({ ...state, version: 1 }, null, 2)}\n`, 'application/json'));
  $('#exportCsv').addEventListener('click', exportCsv);
  $('#importFile').addEventListener('change', (event) => importBackup(event.target.files?.[0]));
  $('#clearData').addEventListener('click', async () => {
    if (!await confirmAction('Clear all your data?', 'This permanently deletes every transaction, category, target, and goal from this browser.', 'Clear everything')) return;
    try {
      state = saveData(createEmptyData());
      $('#dashboardMonth').value = currentMonth();
      $('#reportMonth').value = currentMonth();
      $('#savingsMonth').value = currentMonth();
      resetTransactionFilters();
      setTheme();
      refreshAfterSave();
      notify('All app data cleared');
    } catch (error) {
      notify('Data could not be cleared', error.message, 'error');
    }
  });
}

function start() {
  try {
    state = loadData();
  } catch (error) {
    document.body.innerHTML = `<main class="storage-error"><i class="bi bi-exclamation-triangle"></i><h1>Saved data could not be opened</h1><p>${escapeHTML(error.message)}</p><p>No records were replaced. Check this browser’s LocalStorage for this page before trying again.</p></main>`;
    console.error(error);
    return;
  }
  $('#dashboardMonth').value = currentMonth();
  $('#reportMonth').value = currentMonth();
  $('#savingsMonth').value = currentMonth();
  $('#transactionDate').value = today();
  $('#todayLabel').textContent = new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
  setTheme();
  wireEvents();
  renderDashboard();
  renderTransactions();
  renderReport();
  renderSavings();
  renderCategories();
  navigate(activeView());
  window.setInterval(() => {
    if (activeView() === 'dashboard') $('#pageTitle').innerHTML = `${dashboardGreeting()} <span class="wave">✦</span>`;
  }, 60000);
}

start();
