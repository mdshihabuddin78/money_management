const STORAGE_KEY = 'moneywise.data.v1';

export const DEFAULT_CATEGORIES = [
  { id: 'income-salary', name: 'Monthly Salary', type: 'income', builtIn: true },
  { id: 'income-freelancing', name: 'Freelancing', type: 'income', builtIn: true },
  { id: 'income-business', name: 'Business', type: 'income', builtIn: true },
  { id: 'income-bonus', name: 'Bonus', type: 'income', builtIn: true },
  { id: 'income-other', name: 'Other Income', type: 'income', builtIn: true },
  ...['Food', 'Transport', 'Shopping', 'Family', 'Medical', 'Education', 'House Rent', 'Electricity Bill', 'Internet Bill', 'Entertainment', 'Others']
    .map((name) => ({ id: `expense-${name.toLowerCase().replaceAll(' ', '-')}`, name, type: 'expense', builtIn: true })),
];

export function createEmptyData() {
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

export function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return createEmptyData();
    return normalizeData(JSON.parse(raw));
  } catch (error) {
    console.error('Unable to load Moneywise data:', error);
    throw new Error('Saved data could not be loaded. Your browser storage was not changed. Export or inspect your browser storage before continuing.');
  }
}

export function saveData(data) {
  const normalized = normalizeData(data);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
  } catch (error) {
    console.error('Unable to save Moneywise data:', error);
    throw new Error('Your browser could not save this change. Check available storage space and try again.');
  }
  return normalized;
}

export function validateBackup(value) {
  return normalizeData(value);
}

export function getStorageKey() {
  return STORAGE_KEY;
}
