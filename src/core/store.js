// @ts-check
import { showToast } from './utils.js';

/**
 * @typedef {Object} Product
 * @property {number|string} id
 * @property {string} name
 * @property {number} price
 * @property {string} category
 */

/**
 * @typedef {Object} TransactionItem
 * @property {number|string} [id]
 * @property {string} name
 * @property {number} price
 * @property {number} qty
 * @property {string} [category]
 * @property {string} [notes]
 */

/**
 * @typedef {Object} Transaction
 * @property {string} id
 * @property {string} [date]
 * @property {string} [isoDate]
 * @property {string} [time]
 * @property {number} [timestamp]
 * @property {string} [method]
 * @property {string} [orderType]
 * @property {string} [reference]
 * @property {string} [cashier]
 * @property {'SHIFT_1'|'SHIFT_2'} [shiftSlot]
 * @property {TransactionItem[]} [items]
 * @property {number} [subtotal]
 * @property {number} [discount]
 * @property {number} [tax]
 * @property {number} total
 * @property {number} [paid]
 * @property {number} [change]
 */

/**
 * @typedef {Object} Expense
 * @property {string} id
 * @property {string} desc
 * @property {number} amount
 * @property {string} category
 * @property {'KASIR'|'KARYAWAN'} fundSource
 * @property {string} employeeName
 * @property {'PENDING'|'SETTLED'} reimbursementStatus
 * @property {string} reimbursedAt
 * @property {string} date
 * @property {string} isoDate
 * @property {number} timestamp
 * @property {'SHIFT_1'|'SHIFT_2'} [shiftSlot]
 * @property {string} [settledDate]
 * @property {'SHIFT_1'|'SHIFT_2'} [settledShiftSlot]
 * @property {number} [settledAtTs]
 */

/**
 * @typedef {Object} CashbookShiftEntry
 * @property {'SHIFT_1'|'SHIFT_2'} shiftId
 * @property {number|null} modalAwal
 * @property {number|null} manualPendapatan
 * @property {number|null} manualOnline
 * @property {number|null} saveAmount
 * @property {number|null} modalEsok
 * @property {'SAVE'|'MODAL_ESOK'|null} lastEditedAlloc
 * @property {number|null} manualPhysicalCash
 * @property {Record<number, number>} denominations
 * @property {number} koinAmount
 * @property {boolean} denomTouched
 * @property {boolean} systemPreviewOpen
 * @property {boolean} [blindCountSubmitted]
 * @property {boolean} closeAsFullDay
 * @property {string} diffReason
 * @property {string} closedBy
 * @property {number|null} closedAt
 * @property {boolean} isSaved
 * @property {number} updatedAt
 */

/**
 * @typedef {Object} CashbookDay
 * @property {string} isoDate
 * @property {{ SHIFT_1: CashbookShiftEntry, SHIFT_2: CashbookShiftEntry }} shifts
 */

/**
 * @typedef {Object} UserAccount
 * @property {string} id
 * @property {string} name
 * @property {string} username
 * @property {string} pin
 * @property {'ADMIN'|'KASIR'} role
 * @property {string} [phone]
 * @property {'ACTIVE'|'INACTIVE'} [status]
 * @property {string} [createdAt]
 */

// --- Persistent Database & Local Storage Layer ---
export const STORAGE_KEYS = {
  HISTORY: 'caffe1966_pos_history_v1',
  PRODUCTS: 'caffe1966_pos_products_v1',
  EXPENSES: 'caffe1966_pos_expenses_v1',
  CASHBOOK: 'caffe1966_pos_cashbook_v1',
  TAXES: 'caffe1966_pos_taxes_v1',
  USERS: 'caffe1966_pos_users_v1',
  SESSION: 'caffe1966_pos_session_v1',
  ATTENDANCE: 'caffe1966_pos_attendance_v1',
  CLEAN_INITIAL: 'caffe1966_pos_clean_slate_v1'
};

// Automatic cleanup of legacy trial data so production starts 100% clean
try {
  if (typeof localStorage !== 'undefined' && !localStorage.getItem(STORAGE_KEYS.CLEAN_INITIAL)) {
    localStorage.removeItem('caffe1966_pos_history_trial');
    localStorage.removeItem('caffe1966_pos_expenses_trial');
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.CASHBOOK, JSON.stringify({}));
    localStorage.setItem(STORAGE_KEYS.CLEAN_INITIAL, 'true');
  }
} catch (e) {}

export function loadStorage(key, fallback) {
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.error('Gagal membaca database lokal:', key, err);
  }
  return fallback;
}

export function pruneAttendancePhotoBlobs(records, maxAgeDays = 30) {
  if (!Array.isArray(records) || records.length === 0) return false;
  const cutoffMs = Date.now() - Math.max(0, maxAgeDays) * 24 * 60 * 60 * 1000;
  let changed = false;
  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    if (!rec || (!rec.clockInPhoto && !rec.clockOutPhoto)) continue;
    let ts = Number(rec.timestamp) || 0;
    if (!ts && rec.isoDate) {
      const parsed = Date.parse(rec.isoDate + 'T00:00:00');
      if (!isNaN(parsed)) ts = parsed;
    }
    if (ts > 0 && ts < cutoffMs) {
      rec.clockInPhoto = '';
      if (rec.clockOutPhoto) rec.clockOutPhoto = '';
      changed = true;
    }
  }
  return changed;
}

export function saveStorage(key, data) {
  if (typeof localStorage === 'undefined') return;
  const payload = JSON.stringify(data);
  try {
    localStorage.setItem(key, payload);
  } catch (err) {
    // Auto-recovery saat kuota localStorage penuh: bersihkan blob foto selfie lama (data teks tetap utuh)
    const isQuota = err && (err.name === 'QuotaExceededError' || err.code === 22 || err.code === 1014);
    if (isQuota) {
      try {
        const storedAtt = loadStorage(STORAGE_KEYS.ATTENDANCE, []);
        for (const days of [14, 7, 1, 0]) {
          if (pruneAttendancePhotoBlobs(storedAtt, days)) {
            localStorage.setItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(storedAtt));
            if (state && Array.isArray(state.attendance)) {
              pruneAttendancePhotoBlobs(state.attendance, days);
            }
          }
          try {
            localStorage.setItem(key, payload);
            return;
          } catch {}
        }
      } catch {}
      showToast('Penyimpanan lokal hampir penuh. Mohon ekspor laporan & bersihkan data lama.', 'error');
    }
    console.error('Gagal menyimpan ke database lokal:', key, err);
  }
}

// Default Data Seed untuk 1966 Coffee (Spesialisasi F&B Kopi & Resto)
export const defaultProducts = [
  { id: 1, name: '1966 Signature Aren', price: 22000, category: 'KOPI' },
  { id: 2, name: 'Caffe Latte', price: 24000, category: 'KOPI' },
  { id: 3, name: 'Americano Double Shot', price: 18000, category: 'KOPI' },
  { id: 4, name: 'Caramel Macchiato', price: 26000, category: 'KOPI' },
  { id: 5, name: 'Matcha Cream Latte', price: 25000, category: 'NON_KOPI' },
  { id: 6, name: 'Artisan Chocolate', price: 24000, category: 'NON_KOPI' },
  { id: 7, name: 'Lychee Iced Tea', price: 18000, category: 'NON_KOPI' },
  { id: 8, name: 'Nasi Goreng 1966 Special', price: 32000, category: 'MAKANAN' },
  { id: 9, name: 'Spaghetti Aglio Olio', price: 35000, category: 'MAKANAN' },
  { id: 10, name: 'Butter Croissant', price: 22000, category: 'SNACK' },
  { id: 11, name: 'Crispy French Fries', price: 20000, category: 'SNACK' },
  { id: 12, name: 'Truffle Platter', price: 28000, category: 'SNACK' },
];

export const defaultHistory = [];

export function normalizeExpense(e) {
  const todayIso = new Date().toISOString().split('T')[0];
  const todayFormatted = new Date().toLocaleDateString('id-ID');
  const fund = e.fundSource || 'KASIR';
  return {
    id: e.id ? String(e.id) : ('EXP-' + Date.now() + '-' + Math.floor(Math.random() * 1000)),
    desc: e.desc || 'Pengeluaran Operasional',
    amount: Math.max(0, parseInt(e.amount, 10) || 0),
    category: e.category || (e.desc && e.desc.toLowerCase().includes('shampoo') ? 'CUCI' : 'KAFE'),
    fundSource: fund,
    employeeName: e.employeeName || (fund === 'KARYAWAN' ? 'Karyawan' : ''),
    reimbursementStatus: e.reimbursementStatus || (fund === 'KARYAWAN' ? 'PENDING' : 'SETTLED'),
    reimbursedAt: e.reimbursedAt || '',
    date: e.date || todayFormatted,
    isoDate: e.isoDate || todayIso,
    timestamp: e.timestamp || Date.now()
  };
}

export const defaultExpenses = [];
export const defaultCashbook = {};

export const defaultTaxes = [
  { id: 1, name: 'Pajak PB1 Resto', pct: 11, active: true },
  { id: 2, name: 'Service Charge', pct: 5, active: false }
];

export const defaultUsers = [
  {
    id: 'USR-1',
    name: 'Admin Utama',
    username: 'admin',
    pin: 'admin',
    role: 'ADMIN',
    phone: '081234567890',
    status: 'ACTIVE',
    createdAt: '01/10/2026'
  },
  {
    id: 'USR-2',
    name: 'Budi Santoso',
    username: 'kasir',
    pin: 'kasir',
    role: 'KASIR',
    phone: '085678912345',
    status: 'ACTIVE',
    createdAt: '02/10/2026'
  },
  {
    id: 'USR-3',
    name: 'Siti Rahma',
    username: 'siti',
    pin: '1234',
    role: 'KASIR',
    phone: '087812345678',
    status: 'ACTIVE',
    createdAt: '02/10/2026'
  }
];

export const defaultAttendance = [
  {
    id: 'ATT-1001',
    userId: 'USR-2',
    userName: 'Kasir Utama',
    userRole: 'KASIR',
    date: new Date().toLocaleDateString('id-ID'),
    isoDate: new Date().toISOString().split('T')[0],
    shiftKey: 'SHIFT_PAGI',
    shiftName: 'Shift Pagi (08:00 - 16:00)',
    clockInTime: '07:55:12',
    clockInPhoto: '',
    clockInStatus: 'ON_TIME',
    lateMinutes: 0,
    clockOutTime: '16:02:45',
    clockOutPhoto: null,
    totalWorkDuration: '8 Jam 7 Menit',
    notes: 'Presensi harian shift pagi lancar',
    timestamp: Date.now() - (1000 * 60 * 60 * 4)
  },
  {
    id: 'ATT-1002',
    userId: 'USR-1',
    userName: 'Admin Utama',
    userRole: 'ADMIN',
    date: new Date().toLocaleDateString('id-ID'),
    isoDate: new Date().toISOString().split('T')[0],
    shiftKey: 'SHIFT_FULL',
    shiftName: 'Shift General (09:00 - 18:00)',
    clockInTime: '09:18:30',
    clockInPhoto: '',
    clockInStatus: 'LATE',
    lateMinutes: 18,
    clockOutTime: null,
    clockOutPhoto: null,
    totalWorkDuration: null,
    notes: 'Macet di jalan operasional',
    timestamp: Date.now() - (1000 * 60 * 60 * 2)
  },
  {
    id: 'ATT-1003',
    userId: 'USR-2',
    userName: 'Kasir Utama',
    userRole: 'KASIR',
    date: new Date(Date.now() - 86400000).toLocaleDateString('id-ID'),
    isoDate: new Date(Date.now() - 86400000).toISOString().split('T')[0],
    shiftKey: 'SHIFT_PAGI',
    shiftName: 'Shift Pagi (08:00 - 16:00)',
    clockInTime: '07:58:00',
    clockInPhoto: '',
    clockInStatus: 'ON_TIME',
    lateMinutes: 0,
    clockOutTime: '16:05:10',
    clockOutPhoto: null,
    totalWorkDuration: '8 Jam 7 Menit',
    notes: 'Standby mesin kopi operasional',
    timestamp: Date.now() - 86400000
  }
];

// Single Shared Mutable State (prevents ES module live-binding reassignment errors)
let initialCashbook = loadStorage(STORAGE_KEYS.CASHBOOK, defaultCashbook);
if (!initialCashbook || typeof initialCashbook !== 'object' || Array.isArray(initialCashbook)) {
  initialCashbook = {};
}

let initialAttendance = loadStorage(STORAGE_KEYS.ATTENDANCE, defaultAttendance);
if (pruneAttendancePhotoBlobs(initialAttendance, 30)) {
  saveStorage(STORAGE_KEYS.ATTENDANCE, initialAttendance);
}
if (!initialAttendance || !Array.isArray(initialAttendance) || initialAttendance.length === 0) {
  initialAttendance = JSON.parse(JSON.stringify(defaultAttendance));
  saveStorage(STORAGE_KEYS.ATTENDANCE, initialAttendance);
}

let initialUsers = loadStorage(STORAGE_KEYS.USERS, defaultUsers);
if (!initialUsers || !Array.isArray(initialUsers) || initialUsers.length === 0) {
  initialUsers = JSON.parse(JSON.stringify(defaultUsers));
  saveStorage(STORAGE_KEYS.USERS, initialUsers);
} else {
  const hasAdmin = initialUsers.some(u => u.username && u.username.toLowerCase() === 'admin');
  if (!hasAdmin) {
    initialUsers.unshift({
      id: 'USR-1',
      name: 'Admin Utama',
      username: 'admin',
      pin: 'admin',
      role: 'ADMIN',
      phone: '081234567890',
      status: 'ACTIVE',
      createdAt: '01/10/2026'
    });
    saveStorage(STORAGE_KEYS.USERS, initialUsers);
  }
}

export const state = {
  /** @type {Product[]} */
  products: loadStorage(STORAGE_KEYS.PRODUCTS, defaultProducts),
  /** @type {Transaction[]} */
  history: loadStorage(STORAGE_KEYS.HISTORY, defaultHistory),
  /** @type {Expense[]} */
  expenses: loadStorage(STORAGE_KEYS.EXPENSES, defaultExpenses).map(normalizeExpense),
  /** @type {Record<string, CashbookDay | any>} */
  cashbook: initialCashbook,
  taxes: loadStorage(STORAGE_KEYS.TAXES, defaultTaxes),
  /** @type {UserAccount[]} */
  users: initialUsers,
  attendance: initialAttendance,
  /** @type {UserAccount | null} */
  currentUser: loadStorage(STORAGE_KEYS.SESSION, null),
  /** @type {ReturnType<typeof setTimeout> | null} */
  kioskAutoReturnTimer: null,
  // Shared cross-view UI state
  /** @type {TransactionItem[]} */
  cart: [],
  currentOrderType: 'DINE_IN', // DINE_IN, TAKE_AWAY, CARWASH
  currentDiscountType: 'NOMINAL',
  currentDiscountVal: 0,
  activeCashbookDate: new Date().toISOString().split('T')[0],
  activeCashbookShift: 'SHIFT_1', // 'SHIFT_1' | 'SHIFT_2' | 'SUMMARY'
  currentExpenseMode: 'CASHBOOK', // CASHBOOK | HISTORY
  currentExpenseFilter: 'ALL', // ALL, KASIR, PENDING, SETTLED
  editingExpenseId: null,
  expenseDateVisibleLimit: 14,
  currentHistoryFilter: 'ALL', // 'ALL', 'KAFE', 'CUCI'
  currentHistoryPeriod: '30D', // '30D' | 'ALL'
  historyVisibleLimit: 50,
  currentReportFilter: 'ALL', // 'ALL', 'KAFE', 'CUCI'
  exportSelectedService: 'ALL',
  exportSelectedPeriod: 'today',
  exportSelectedFormat: 'PDF',
};

export function isAdminUser() {
  return !!(state.currentUser && state.currentUser.role === 'ADMIN');
}

export function cancelKioskAutoReturn() {
  if (state.kioskAutoReturnTimer) {
    clearTimeout(state.kioskAutoReturnTimer);
    state.kioskAutoReturnTimer = null;
  }
}

// Storage persistence wrappers (Full Offline Local Storage)
// Pass `{ sync: true }` to automatically refresh all dependent views via hooks.
export function saveHistory({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.HISTORY, state.history);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.HISTORY);
}

export function saveProducts({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.PRODUCTS, state.products);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.PRODUCTS);
}

export function saveExpenses({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.EXPENSES, state.expenses);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.EXPENSES);
}

export function saveCashbook({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.CASHBOOK, state.cashbook);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.CASHBOOK);
}

export function saveTaxes({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.TAXES, state.taxes);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.TAXES);
}

export function saveUsers({ sync = false } = {}) {
  saveStorage(STORAGE_KEYS.USERS, state.users);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.USERS);
}

export function saveAttendance({ sync = false } = {}) {
  pruneAttendancePhotoBlobs(state.attendance, 30);
  saveStorage(STORAGE_KEYS.ATTENDANCE, state.attendance);
  if (sync) syncViewsForStorageKey(STORAGE_KEYS.ATTENDANCE);
}

// Single source of truth for cross-view UI sync (used by both save*({ sync: true }) and multi-tab storage listener)
export function syncViewsForStorageKey(key) {
  if (key === STORAGE_KEYS.HISTORY) {
    hooks.onRenderHistory();
    hooks.onRenderExpense();
    hooks.onUpdateDashboardStats();
    hooks.onRenderReports();
  } else if (key === STORAGE_KEYS.PRODUCTS) {
    hooks.onRenderMenuTable();
    hooks.onRenderPOS();
  } else if (key === STORAGE_KEYS.EXPENSES) {
    hooks.onRenderExpense();
    hooks.onUpdateDashboardStats();
    hooks.onRenderReports();
  } else if (key === STORAGE_KEYS.CASHBOOK) {
    hooks.onRenderCashbookSheet();
    hooks.onUpdateDashboardStats();
    hooks.onRenderReports();
  } else if (key === STORAGE_KEYS.TAXES) {
    hooks.onRenderTaxes();
    hooks.onUpdateCart();
  } else if (key === STORAGE_KEYS.USERS) {
    hooks.onRenderUsers();
    hooks.onRenderAttendanceKiosk();
  } else if (key === STORAGE_KEYS.ATTENDANCE) {
    hooks.onRenderTodayAttendanceList();
    hooks.onRenderAttendanceReport();
  }
}

// Generate Monotonically Increasing TRX ID
export function generateNextTrxId() {
  let maxNum = 1000;
  state.history.forEach(t => {
    if (t.id) {
      const match = t.id.match(/TRX-(\d+)/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (num > maxNum) maxNum = num;
      }
    }
  });
  return 'TRX-' + (maxNum + 1);
}

// Minimalist Hook Registry — prevents circular imports across feature modules
// ponytail: plain callback map instead of EventBus class; replace only if multiple dynamic subscribers are needed
export const hooks = {
  onRenderPOS: () => {},
  onUpdateCart: () => {},
  onRenderMenuTable: () => {},
  onRenderTaxes: () => {},
  onRenderHistory: () => {},
  onRenderExpense: () => {},
  onRenderCashbookSheet: () => {},
  onRenderExpenseHistory: () => {},
  onRenderReports: () => {},
  onUpdateDashboardStats: () => {},
  onRenderUsers: () => {},
  onRenderAttendanceKiosk: () => {},
  onRenderTodayAttendanceList: () => {},
  onRenderAttendanceReport: () => {},
  onApplyUserSession: () => {},
  onExitStandaloneKiosk: () => {},
};

export function registerHooks(map) {
  Object.assign(hooks, map);
}
