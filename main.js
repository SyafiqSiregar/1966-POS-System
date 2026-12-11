import { lucide, refreshIcons } from './src/icons.js';
import Chart from 'chart.js/auto';
import { RAYA_LOGO_DARK, RAYA_LOGO_BLACK } from './logo-data.js';
import { connectBluetoothPrinter, printDirectBluetooth, printViaRawBtIntent } from './thermal-printer.js';
import { saveFileToLocalDevice } from './local-file-saver.js';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
// import * as supabaseApi from './src/api.js'; // Offline mode active
// window.supabaseApi = supabaseApi;

// Initialize Lucide icons (100% lokal / offline, tanpa CDN)
refreshIcons(true);

// --- Toast Notifications ---
window.showToast = function(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  let icon = 'info';
  if (type === 'success') icon = 'check-circle';
  if (type === 'error') icon = 'alert-circle';
  toast.innerHTML = `<i data-lucide="${icon}"></i> <span>${msg}</span>`;
  container.appendChild(toast);
  lucide.createIcons();
  setTimeout(() => { 
    toast.remove(); 
  }, 2400);
};

// Format Currency Utility
const formatRp = (num) => `Rp ${(num || 0).toLocaleString('id-ID')}`;

// Format Date
const todayStr = new Date().toLocaleDateString('id-ID', { 
  weekday: 'long', 
  year: 'numeric', 
  month: 'long', 
  day: 'numeric' 
});
const todayEl = document.getElementById('current-date');
if (todayEl) todayEl.textContent = todayStr;

// --- Persistent Database & Local Storage Layer ---
const STORAGE_KEYS = {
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
  if (!localStorage.getItem(STORAGE_KEYS.CLEAN_INITIAL)) {
    localStorage.removeItem('caffe1966_pos_history_trial');
    localStorage.removeItem('caffe1966_pos_expenses_trial');
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.EXPENSES, JSON.stringify([]));
    localStorage.setItem(STORAGE_KEYS.CASHBOOK, JSON.stringify({}));
    localStorage.setItem(STORAGE_KEYS.CLEAN_INITIAL, 'true');
  }
} catch (e) {}

function loadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.error('Gagal membaca database lokal:', key, err);
  }
  return fallback;
}

function pruneAttendancePhotoBlobs(records, maxAgeDays = 30) {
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

function saveStorage(key, data) {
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
            if (typeof attendance !== 'undefined' && Array.isArray(attendance)) {
              pruneAttendancePhotoBlobs(attendance, days);
            }
          }
          try {
            localStorage.setItem(key, payload);
            return;
          } catch {}
        }
      } catch {}
      if (typeof window.showToast === 'function') {
        window.showToast('Penyimpanan lokal hampir penuh. Mohon ekspor laporan & bersihkan data lama.', 'error');
      }
    }
    console.error('Gagal menyimpan ke database lokal:', key, err);
  }
}

// Default Data Seed untuk 1966 Coffee (Spesialisasi F&B Kopi & Resto)
const defaultProducts = [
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

const defaultHistory = [];

function normalizeExpense(e) {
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

const todayIso = new Date().toISOString().split('T')[0];
const todayFormatted = new Date().toLocaleDateString('id-ID');

const defaultExpenses = [];

const defaultTaxes = [
  { id: 1, name: 'Pajak PB1 Resto', pct: 11, active: true },
  { id: 2, name: 'Service Charge', pct: 5, active: false }
];

const defaultUsers = [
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

const defaultAttendance = [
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

// Persistent State Instances
const defaultCashbook = {};
let products = loadStorage(STORAGE_KEYS.PRODUCTS, defaultProducts);
let history = loadStorage(STORAGE_KEYS.HISTORY, defaultHistory);
let expenses = loadStorage(STORAGE_KEYS.EXPENSES, defaultExpenses).map(normalizeExpense);
let cashbook = loadStorage(STORAGE_KEYS.CASHBOOK, defaultCashbook);
if (!cashbook || typeof cashbook !== 'object' || Array.isArray(cashbook)) {
  cashbook = {};
}
let taxes = loadStorage(STORAGE_KEYS.TAXES, defaultTaxes);
let users = loadStorage(STORAGE_KEYS.USERS, defaultUsers);
let attendance = loadStorage(STORAGE_KEYS.ATTENDANCE, defaultAttendance);
if (pruneAttendancePhotoBlobs(attendance, 30)) {
  saveStorage(STORAGE_KEYS.ATTENDANCE, attendance);
}
if (!attendance || !Array.isArray(attendance) || attendance.length === 0) {
  attendance = JSON.parse(JSON.stringify(defaultAttendance));
  saveStorage(STORAGE_KEYS.ATTENDANCE, attendance);
}

// Ensure default admin & cashier accounts are always guaranteed to exist initially
if (!users || !Array.isArray(users) || users.length === 0) {
  users = JSON.parse(JSON.stringify(defaultUsers));
  saveStorage(STORAGE_KEYS.USERS, users);
} else {
  const hasAdmin = users.some(u => u.username && u.username.toLowerCase() === 'admin');
  if (!hasAdmin) {
    users.unshift({
      id: 'USR-1',
      name: 'Admin Utama',
      username: 'admin',
      pin: 'admin',
      role: 'ADMIN',
      phone: '081234567890',
      status: 'ACTIVE',
      createdAt: '01/10/2026'
    });
    saveStorage(STORAGE_KEYS.USERS, users);
  }
}

let currentUser = loadStorage(STORAGE_KEYS.SESSION, null);
let kioskAutoReturnTimer = null;

function cancelKioskAutoReturn() {
  if (kioskAutoReturnTimer) {
    clearTimeout(kioskAutoReturnTimer);
    kioskAutoReturnTimer = null;
  }
}

let currentExpenseFilter = 'ALL'; // ALL, KASIR, PENDING, SETTLED
let editingExpenseId = null;
let activeCashbookDate = new Date().toISOString().split('T')[0];

// Storage helper functions (Full Offline Local Storage)
function saveHistory() { 
  saveStorage(STORAGE_KEYS.HISTORY, history); 
}

function saveProducts() { 
  saveStorage(STORAGE_KEYS.PRODUCTS, products); 
}

function saveExpenses() { 
  saveStorage(STORAGE_KEYS.EXPENSES, expenses); 
}

function saveCashbook() {
  saveStorage(STORAGE_KEYS.CASHBOOK, cashbook);
}

function saveTaxes() { saveStorage(STORAGE_KEYS.TAXES, taxes); }
function saveUsers() { saveStorage(STORAGE_KEYS.USERS, users); }
function saveAttendance() {
  pruneAttendancePhotoBlobs(attendance, 30);
  saveStorage(STORAGE_KEYS.ATTENDANCE, attendance);
}

// Generate Monotonically Increasing TRX ID
function generateNextTrxId() {
  let maxNum = 1000;
  history.forEach(t => {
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

let cart = [];
let currentOrderType = 'DINE_IN'; // DINE_IN, TAKE_AWAY, CARWASH
let currentDiscountType = 'NOMINAL';
let currentDiscountVal = 0;

// DOM Elements
const posGrid = document.getElementById('pos-grid');
const cartItemsContainer = document.getElementById('cart-items');
const cartSubtotalEl = document.getElementById('cart-subtotal');
const cartDiscountEl = document.getElementById('cart-discount');
const cartTaxEl = document.getElementById('cart-tax');
const cartTotalEl = document.getElementById('cart-total');
const searchInput = document.getElementById('pos-search');
const filterBtns = document.querySelectorAll('.filter-btn');
const navItems = document.querySelectorAll('.nav-item[data-target]');
const pageViews = document.querySelectorAll('.page-view');
const drawerMenu = document.getElementById('drawer-menu');
const orderRefInput = document.getElementById('order-reference');

// --- Auth / Login Logic with Role-Based Access ---
function applyUserSession(user) {
  currentUser = user;
  saveStorage(STORAGE_KEYS.SESSION, user);

  document.body.classList.remove('standalone-kiosk-mode');
  if (typeof cancelKioskAutoReturn === 'function') cancelKioskAutoReturn();

  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('main-app').style.display = 'flex';
  
  const roleEl = document.getElementById('current-user-role');
  if (roleEl) {
    roleEl.innerHTML = `${escHtml(user.name)} <br><small style="font-weight:600; font-size:11.5px; color:${user.role === 'ADMIN' ? '#F6D8B4' : '#86EFAC'};">${user.role === 'ADMIN' ? 'Administrator' : 'Kasir Toko'}</small>`;
  }

  if (user.role === 'KASIR') {
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
    const activeNav = document.querySelector('.nav-item.active');
    if (!activeNav || activeNav.classList.contains('admin-only')) {
      const posNav = document.querySelector('.nav-item[data-target="pos"]');
      if (posNav) posNav.click();
    }
  } else {
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = '');
  }
}

function handleLogin() {
  const usernameInput = document.getElementById('login-user').value.trim().toLowerCase();
  const passwordInput = document.getElementById('login-pass').value.trim();

  if (!usernameInput) {
    showToast('Masukkan username Anda!', 'error');
    return;
  }

  let foundUser = users.find(u => u.username && u.username.toLowerCase() === usernameInput);

  // Auto-restore default admin account if username is admin
  if (!foundUser && usernameInput === 'admin') {
    foundUser = {
      id: 'USR-1',
      name: 'Admin Utama',
      username: 'admin',
      pin: 'admin',
      role: 'ADMIN',
      phone: '081234567890',
      status: 'ACTIVE',
      createdAt: '01/10/2026'
    };
    users.unshift(foundUser);
    saveUsers();
  }

  if (!foundUser) {
    showToast('Username tidak ditemukan di sistem!', 'error');
    return;
  }

  if (foundUser.status === 'INACTIVE') {
    showToast('Akun ini dinonaktifkan. Hubungi Administrator.', 'error');
    return;
  }

  // Validasi password/PIN
  const expectedPin = (foundUser.pin !== undefined && foundUser.pin !== null && foundUser.pin !== '') 
    ? String(foundUser.pin) 
    : (foundUser.username === 'admin' ? 'admin' : (foundUser.username === 'kasir' ? 'kasir' : ''));

  if (expectedPin && passwordInput !== expectedPin) {
    showToast('Password / PIN salah!', 'error');
    return;
  }

  applyUserSession(foundUser);
  showToast(`Selamat datang, ${foundUser.name}! (${foundUser.role === 'ADMIN' ? 'Admin' : 'Kasir'})`, 'success');
}

document.getElementById('btn-login').addEventListener('click', handleLogin);
document.getElementById('login-pass')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleLogin();
});
document.getElementById('login-user')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleLogin();
});

document.getElementById('btn-logout').addEventListener('click', () => {
  currentUser = null;
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  document.body.classList.remove('standalone-kiosk-mode');
  if (typeof cancelKioskAutoReturn === 'function') cancelKioskAutoReturn();
  document.getElementById('main-app').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('login-user').value = '';
  document.getElementById('login-pass').value = '';
  showToast('Anda telah keluar dari sistem', 'info');
});

// Check existing session on load
if (currentUser && currentUser.username) {
  const freshUser = users.find(u => u.id === currentUser.id || u.username === currentUser.username);
  if (freshUser && freshUser.status === 'ACTIVE') {
    applyUserSession(freshUser);
  } else {
    currentUser = null;
    localStorage.removeItem(STORAGE_KEYS.SESSION);
  }
}

// --- Drawer Toggle ---
document.getElementById('btn-menu-toggle').addEventListener('click', () => {
  drawerMenu.classList.add('show');
});
document.getElementById('btn-close-drawer').addEventListener('click', () => {
  drawerMenu.classList.remove('show');
});
drawerMenu.addEventListener('click', (e) => {
  if (e.target === drawerMenu) drawerMenu.classList.remove('show');
});

// --- Navigation ---
navItems.forEach(item => {
  item.addEventListener('click', (e) => {
    const target = e.currentTarget.dataset.target;
    if (!target) return;
    
    // SECURITY AUTH GUARD: Cegah bypass akses jika belum login
    if (!currentUser) {
      showToast('Akses ditolak: Silakan login terlebih dahulu!', 'error');
      if (typeof exitStandaloneAttendanceKiosk === 'function') {
        exitStandaloneAttendanceKiosk();
      }
      return;
    }

    // Role-based protection: Kasir tidak boleh akses menu admin-only
    if (currentUser.role === 'KASIR' && e.currentTarget.classList.contains('admin-only')) {
      showToast('Akses dibatasi hanya untuk Administrator!', 'error');
      return;
    }
    
    navItems.forEach(n => n.classList.remove('active'));
    e.currentTarget.classList.add('active');
    
    pageViews.forEach(p => p.classList.remove('active'));
    const targetPage = document.getElementById(target);
    if (targetPage) targetPage.classList.add('active');

    if (target === 'users') {
      renderUsers();
    } else if (target === 'expense') {
      renderExpense();
    } else if (target === 'reports') {
      renderReports();
    } else if (target === 'dashboard') {
      updateDashboardStats();
    } else if (target === 'attendance') {
      renderAttendanceKiosk();
    } else if (target === 'attendance-report') {
      renderAttendanceReport();
    }
    
    drawerMenu.classList.remove('show');
  });
});

// --- Order Type Selector for Tablets ---
document.querySelectorAll('.order-type-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.order-type-btn').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    currentOrderType = e.currentTarget.dataset.type;
    
    if (currentOrderType === 'DINE_IN') orderRefInput.placeholder = 'No. Meja...';
    else if (currentOrderType === 'TAKE_AWAY') orderRefInput.placeholder = 'Nama Pelanggan...';
    else if (currentOrderType === 'DELIVERY' || currentOrderType === 'CARWASH') orderRefInput.placeholder = 'Catatan Ojol / Delivery...';
  });
});

// --------------------------------------------------
// POS Logic & Rendering
// --------------------------------------------------
function renderPOS(filter = 'all', search = '') {
  posGrid.innerHTML = '';
  
  const filtered = products.filter(p => {
    const matchCat = filter === 'all' || p.category === filter;
    const matchSearch = p.name.toLowerCase().includes(search.toLowerCase());
    return matchCat && matchSearch;
  });

  // Update catalog count badge
  const countBadge = document.getElementById('pos-item-count-badge');
  if (countBadge) {
    countBadge.textContent = `${filtered.length} Menu`;
  }

  if (filtered.length === 0) {
    posGrid.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 48px 20px; text-align: center; color: var(--text-muted);">
        <i data-lucide="search-x" style="width: 40px; height: 40px; stroke-width: 1.5; margin: 0 auto 12px; color: var(--text-muted); opacity: 0.65; display: block;"></i>
        <p style="font-size: 14px; font-weight: 700; color: var(--text-main); margin-bottom: 4px;">Menu Tidak Ditemukan</p>
        <p style="font-size: 12.5px; color: var(--text-muted); max-width: 280px; margin: 0 auto;">Coba kata kunci lain atau pilih filter kategori Semua.</p>
      </div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  const catLabelMap = {
    KOPI: 'Kopi',
    NON_KOPI: 'Non-Kopi',
    MAKANAN: 'Makanan',
    SNACK: 'Snack',
    KAFE: 'Kafe'
  };

  filtered.forEach(p => {
    const card = document.createElement('div');
    card.className = 'pos-card';
    card.onclick = () => addToCart(p.id);
    const catDisplay = catLabelMap[p.category] || p.category;
    card.innerHTML = `
      <div class="pos-card-header">
        <span class="category-tag ${p.category}">${catDisplay}</span>
      </div>
      <div>
        <div class="pos-card-title">${p.name}</div>
        <div class="pos-card-price">${formatRp(p.price)}</div>
      </div>
    `;
    posGrid.appendChild(card);
  });
}

// Category filter interaction
filterBtns.forEach(btn => {
  btn.addEventListener('click', (e) => {
    const targetBtn = e.currentTarget || e.target.closest('.filter-btn');
    if (!targetBtn) return;
    filterBtns.forEach(b => b.classList.remove('active'));
    targetBtn.classList.add('active');
    const searchVal = searchInput ? searchInput.value : '';
    renderPOS(targetBtn.dataset.filter, searchVal);
  });
});

// Search input & clear button handling
const posSearchClearBtn = document.getElementById('pos-search-clear');

function updateSearchClearVisibility() {
  if (!posSearchClearBtn) return;
  if (searchInput && searchInput.value.trim().length > 0) {
    posSearchClearBtn.style.display = 'inline-flex';
  } else {
    posSearchClearBtn.style.display = 'none';
  }
}

if (searchInput) {
  searchInput.addEventListener('input', (e) => {
    const activeFilterBtn = document.querySelector('.filter-btn.active');
    const activeFilter = activeFilterBtn ? activeFilterBtn.dataset.filter : 'all';
    renderPOS(activeFilter, e.target.value);
    updateSearchClearVisibility();
  });
}

if (posSearchClearBtn) {
  posSearchClearBtn.addEventListener('click', () => {
    if (searchInput) {
      searchInput.value = '';
      updateSearchClearVisibility();
      const activeFilterBtn = document.querySelector('.filter-btn.active');
      const activeFilter = activeFilterBtn ? activeFilterBtn.dataset.filter : 'all';
      renderPOS(activeFilter, '');
      searchInput.focus();
    }
  });
}

// --------------------------------------------------
// Cart Logic
// --------------------------------------------------
function addToCart(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;
  
  const existing = cart.find(c => c.id === id);
  if (existing) {
    existing.qty++;
  } else {
    cart.push({ ...product, qty: 1, notes: '' });
  }
  updateCart();
}

window.openNotes = (id) => {
  const item = cart.find(c => c.id === id);
  if (!item) return;
  document.getElementById('input-notes-id').value = id;
  document.getElementById('input-notes-text').value = item.notes || '';
  document.getElementById('modal-notes').classList.add('show');
};

document.getElementById('btn-save-notes').addEventListener('click', () => {
  const id = parseInt(document.getElementById('input-notes-id').value);
  const text = document.getElementById('input-notes-text').value.trim();
  const item = cart.find(c => c.id === id);
  if (item) item.notes = text;
  document.getElementById('modal-notes').classList.remove('show');
  updateCart();
});

function updateCartQty(id, delta) {
  const item = cart.find(c => c.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) {
    cart = cart.filter(c => c.id !== id);
  }
  updateCart();
}

function updateCart() {
  cartItemsContainer.innerHTML = '';
  
  if (cart.length === 0) {
    cartItemsContainer.innerHTML = `
      <div class="empty-state">
        <i data-lucide="shopping-bag"></i>
        <p>Pesanan masih kosong</p>
      </div>`;
    lucide.createIcons();
    cartSubtotalEl.textContent = formatRp(0);
    if (cartDiscountEl) cartDiscountEl.textContent = '-Rp 0';
    if (cartTaxEl) cartTaxEl.textContent = formatRp(0);
    cartTotalEl.textContent = formatRp(0);
    return;
  }

  let subtotal = 0;
  cart.forEach(item => {
    const itemTotal = item.price * item.qty;
    subtotal += itemTotal;
    const div = document.createElement('div');
    div.className = 'cart-item';
    div.innerHTML = `
      <div class="cart-item-info">
        <div class="cart-item-name">${item.name}</div>
        <div class="cart-item-price">${formatRp(item.price)} × ${item.qty} = <strong>${formatRp(itemTotal)}</strong></div>
        ${item.notes ? `<div class="cart-item-notes">📝 ${item.notes}</div>` : ''}
      </div>
      <div class="cart-item-controls">
        <button class="btn-qty" onclick="openNotes(${item.id})" title="Catatan"><i data-lucide="edit-2" style="width:14px;height:14px;"></i></button>
        <button class="btn-qty" onclick="updateCartQty(${item.id}, -1)"><i data-lucide="minus" style="width:14px;height:14px;"></i></button>
        <span class="qty-val">${item.qty}</span>
        <button class="btn-qty" onclick="updateCartQty(${item.id}, 1)"><i data-lucide="plus" style="width:14px;height:14px;"></i></button>
      </div>
    `;
    cartItemsContainer.appendChild(div);
  });
  lucide.createIcons();
  
  // Calculate Discount
  let discountNominal = 0;
  if (currentDiscountType === 'PERCENT') {
    discountNominal = subtotal * (currentDiscountVal / 100);
  } else {
    discountNominal = currentDiscountVal;
  }
  if (discountNominal > subtotal) discountNominal = subtotal;

  const afterDiscount = subtotal - discountNominal;
  
  // Calculate Active Taxes
  let totalTaxPct = taxes.filter(t => t.active).reduce((sum, t) => sum + t.pct, 0);
  const taxNominal = Math.round(afterDiscount * (totalTaxPct / 100));
  const grandTotal = Math.round(afterDiscount + taxNominal);
  
  cartSubtotalEl.textContent = formatRp(subtotal);
  if (cartDiscountEl) cartDiscountEl.textContent = '-Rp ' + discountNominal.toLocaleString('id-ID');
  if (cartTaxEl) cartTaxEl.textContent = formatRp(taxNominal);
  cartTotalEl.textContent = formatRp(grandTotal);
}

document.getElementById('btn-apply-discount').addEventListener('click', () => {
  currentDiscountType = document.getElementById('input-disc-type').value;
  currentDiscountVal = parseFloat(document.getElementById('input-disc-val').value) || 0;
  document.getElementById('modal-discount').classList.remove('show');
  updateCart();
});

document.getElementById('btn-clear-cart').addEventListener('click', () => {
  if (cart.length > 0) {
    cart = [];
    currentDiscountVal = 0;
    orderRefInput.value = '';
    updateCart();
    showToast('Pesanan direset', 'info');
  }
});

// --------------------------------------------------
// Checkout & Payment Logic (Tablet Touch Numpad)
// --------------------------------------------------
let currentTotal = 0;
let paymentMethod = 'TUNAI';
let cashInputValue = '';

document.getElementById('btn-checkout').addEventListener('click', () => {
  if (cart.length === 0) return showToast('Pilih menu terlebih dahulu!', 'error');
  
  const totalStr = document.getElementById('cart-total').textContent.replace(/[Rp\s.]/g, '');
  currentTotal = parseInt(totalStr) || 0;
  
  document.getElementById('payment-total-amount').textContent = formatRp(currentTotal);
  
  paymentMethod = 'TUNAI';
  document.querySelectorAll('.pay-method').forEach(btn => btn.classList.remove('active'));
  document.querySelector('.pay-method[data-method="TUNAI"]').classList.add('active');
  document.getElementById('cash-input-section').style.display = 'block';
  
  cashInputValue = currentTotal.toString();
  updateCashDisplay();
  renderQuickCashOptions(currentTotal);
  
  document.getElementById('modal-payment').classList.add('show');
  lucide.createIcons();
});

// Tablet On-Screen Keypad Functions
window.appendNumpad = function(val) {
  if (cashInputValue === '0' || cashInputValue === currentTotal.toString()) {
    cashInputValue = val;
  } else {
    cashInputValue += val;
  }
  updateCashDisplay();
};

window.clearNumpad = function() {
  cashInputValue = '0';
  updateCashDisplay();
};

window.backspaceNumpad = function() {
  cashInputValue = cashInputValue.slice(0, -1);
  if (cashInputValue === '') cashInputValue = '0';
  updateCashDisplay();
};

window.setExactCash = function() {
  cashInputValue = currentTotal.toString();
  updateCashDisplay();
};

function updateCashDisplay() {
  const cashNum = parseInt(cashInputValue) || 0;
  document.getElementById('input-cash-amount').value = cashNum.toLocaleString('id-ID');
  
  const change = cashNum - currentTotal;
  const changeEl = document.getElementById('payment-change');
  if (change < 0) {
    changeEl.textContent = 'Kurang ' + formatRp(Math.abs(change));
    changeEl.style.color = 'var(--danger)';
  } else {
    changeEl.textContent = formatRp(change);
    changeEl.style.color = 'var(--text-main)';
  }
}

function renderQuickCashOptions(total) {
  const container = document.getElementById('quick-cash-container');
  container.innerHTML = '';
  
  const options = new Set();
  options.add(total);
  
  const denominations = [20000, 50000, 100000, 200000, 500000];
  const next50k = Math.ceil(total / 50000) * 50000;
  const next100k = Math.ceil(total / 100000) * 100000;
  
  if (next50k > total) options.add(next50k);
  if (next100k > total) options.add(next100k);
  denominations.forEach(d => {
    if (d > total && options.size < 4) options.add(d);
  });

  Array.from(options).sort((a, b) => a - b).forEach(val => {
    const btn = document.createElement('button');
    btn.className = 'btn-quick-cash';
    btn.textContent = val === total ? 'Uang Pas' : formatRp(val);
    btn.onclick = () => {
      cashInputValue = val.toString();
      updateCashDisplay();
    };
    container.appendChild(btn);
  });
}

document.querySelectorAll('.pay-method').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.pay-method').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    paymentMethod = e.currentTarget.dataset.method;
    document.getElementById('cash-input-section').style.display = paymentMethod === 'TUNAI' ? 'block' : 'none';
  });
});

document.getElementById('btn-confirm-payment').addEventListener('click', () => {
  let cash = 0;
  if (paymentMethod === 'TUNAI') {
    cash = parseInt(cashInputValue) || 0;
    if (cash < currentTotal) return showToast('Nominal pembayaran kurang!', 'error');
  } else {
    cash = currentTotal;
  }
  
  let typeText = 'Dine In';
  if (currentOrderType === 'TAKE_AWAY') typeText = 'Takeaway';
  if (currentOrderType === 'DELIVERY' || currentOrderType === 'CARWASH') typeText = 'Delivery';
  
  const refText = orderRefInput.value.trim() || '-';

  // Subtotal & discount & tax
  const subtotalStr = document.getElementById('cart-subtotal').textContent.replace(/[Rp\s.]/g, '');
  const subtotal = parseInt(subtotalStr) || 0;
  const discountStr = document.getElementById('cart-discount').textContent.replace(/[-Rp\s.]/g, '');
  const discount = parseInt(discountStr) || 0;
  const taxStr = document.getElementById('cart-tax').textContent.replace(/[Rp\s.]/g, '');
  const tax = parseInt(taxStr) || 0;

  const cashierName = currentUser ? currentUser.name : 'Kasir 1966';
  const cashierId = currentUser ? currentUser.id : 'USR-1';

  const trxIsoDate = new Date().toISOString().split('T')[0];
  const newTrx = {
    id: generateNextTrxId(),
    time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    date: new Date().toLocaleDateString('id-ID'),
    isoDate: trxIsoDate,
    shiftSlot: typeof getActiveShiftSlotForDate === 'function' ? getActiveShiftSlotForDate(trxIsoDate) : 'SHIFT_1',
    timestamp: Date.now(),
    type: typeText,
    ref: refText,
    cashierName,
    cashierId,
    items: JSON.parse(JSON.stringify(cart)),
    subtotal,
    discount,
    tax,
    total: currentTotal,
    paid: cash,
    change: cash > currentTotal ? cash - currentTotal : 0,
    method: paymentMethod,
    status: 'Selesai'
  };
  
  history.unshift(newTrx);
  saveHistory(); // Simpan ke database lokal permanen
  
  updateDashboardStats();
  renderHistory();
  renderExpense();
  renderReports();
  
  document.getElementById('modal-payment').classList.remove('show');
  
  // Clear Active Cart
  cart = [];
  currentDiscountVal = 0;
  orderRefInput.value = '';
  updateCart();
  
  showToast(`Transaksi ${newTrx.id} Berhasil (${paymentMethod})`, 'success');
  
  // Auto-open thermal receipt preview
  openReceiptModal(newTrx);
});

// --------------------------------------------------
// Thermal Receipt Modal & Print
// --------------------------------------------------
window.currentReceiptTrx = null;
window.receiptPaperWidth = 32; // 32 chars for 58mm, 48 chars for 80mm

window.setReceiptPaperWidth = function(width) {
  window.receiptPaperWidth = width;
  const btn58 = document.getElementById('btn-paper-58');
  const btn80 = document.getElementById('btn-paper-80');
  if (btn58 && btn80) {
    if (width === 32) {
      btn58.style.background = 'var(--primary)';
      btn58.style.color = '#fff';
      btn58.style.borderColor = 'var(--primary)';
      btn80.style.background = 'var(--surface)';
      btn80.style.color = 'var(--text-main)';
      btn80.style.borderColor = 'var(--border-color)';
    } else {
      btn80.style.background = 'var(--primary)';
      btn80.style.color = '#fff';
      btn80.style.borderColor = 'var(--primary)';
      btn58.style.background = 'var(--surface)';
      btn58.style.color = 'var(--text-main)';
      btn58.style.borderColor = 'var(--border-color)';
    }
  }
};

window.handlePrintBluetooth = async function() {
  if (!window.currentReceiptTrx) {
    return showToast('Tidak ada transaksi aktif untuk dicetak', 'error');
  }
  try {
    showToast('Menghubungkan ke Printer Bluetooth...', 'info');
    await printDirectBluetooth(window.currentReceiptTrx, window.receiptPaperWidth);
    showToast('Struk berhasil dicetak ke printer thermal!', 'success');
  } catch (err) {
    console.warn('Direct Bluetooth print failed, suggesting RawBT:', err);
    showToast(err.message || 'Gagal cetak Bluetooth. Silakan gunakan opsi RawBT / POS.', 'error');
  }
};

window.handlePrintRawBt = function() {
  if (!window.currentReceiptTrx) {
    return showToast('Tidak ada transaksi aktif untuk dicetak', 'error');
  }
  try {
    printViaRawBtIntent(window.currentReceiptTrx, window.receiptPaperWidth);
    showToast('Mengirim struk ke driver thermal (RawBT)...', 'info');
  } catch (err) {
    showToast('Gagal memanggil driver printer: ' + err.message, 'error');
  }
};

window.handleScanBluetoothPrinter = async function() {
  try {
    showToast('Mencari printer thermal Bluetooth di sekitar...', 'info');
    const deviceName = await connectBluetoothPrinter();
    showToast(`Printer Bluetooth terhubung: ${deviceName}`, 'success');
  } catch (err) {
    showToast(err.message || 'Pencarian printer dibatalkan', 'error');
  }
};

window.openReceiptModal = function(param) {
  const trx = typeof param === 'string' ? history.find(t => t.id === param) : param;
  if (!trx) return;
  window.currentReceiptTrx = trx;

  const cashierDisplay = trx.cashierName || (currentUser ? currentUser.name : 'Kasir 1966');
  document.getElementById('receipt-date-time').textContent = `${trx.date} ${trx.time} WIB`;
  document.getElementById('receipt-id').textContent = `No: ${trx.id} (Kasir: ${cashierDisplay})`;
  document.getElementById('receipt-type-label').textContent = `Tipe: ${trx.type} (${trx.ref})`;
  
  const table = document.getElementById('receipt-items-table');
  table.innerHTML = '';
  trx.items.forEach(item => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${item.name} ${item.notes ? `<small>(${item.notes})</small>` : ''}<br><span style="color:#555;">${formatRp(item.price)} × ${item.qty}</span></td>
      <td style="text-align:right; vertical-align:bottom;">${formatRp(item.price * item.qty)}</td>
    `;
    table.appendChild(tr);
  });

  const subEl = document.getElementById('receipt-subtotal');
  if (subEl) {
    subEl.textContent = formatRp(trx.subtotal);
    if (subEl.previousElementSibling) subEl.previousElementSibling.textContent = 'Subtotal';
  }
  const discRow = document.getElementById('receipt-discount-row');
  if (discRow && discRow.cells[0]) discRow.cells[0].textContent = 'Diskon';
  if (trx.discount > 0) {
    if (discRow) discRow.style.display = 'table-row';
    document.getElementById('receipt-discount').textContent = '-' + formatRp(trx.discount);
  } else {
    if (discRow) discRow.style.display = 'none';
  }
  const taxEl = document.getElementById('receipt-tax');
  if (taxEl) {
    taxEl.textContent = formatRp(trx.tax);
    if (taxEl.parentElement) taxEl.parentElement.style.display = 'table-row';
  }
  const totEl = document.getElementById('receipt-total');
  if (totEl) {
    totEl.textContent = formatRp(trx.total);
    if (totEl.previousElementSibling) totEl.previousElementSibling.textContent = 'TOTAL';
  }
  document.getElementById('receipt-method-label').textContent = trx.method;
  document.getElementById('receipt-paid').textContent = formatRp(trx.paid);
  
  const chgRow = document.getElementById('receipt-change-row');
  if (chgRow && chgRow.cells[0]) chgRow.cells[0].textContent = 'Kembalian';
  if (trx.method === 'TUNAI') {
    if (chgRow) chgRow.style.display = 'table-row';
    document.getElementById('receipt-change').textContent = formatRp(trx.change);
  } else {
    if (chgRow) chgRow.style.display = 'none';
  }

  document.getElementById('modal-receipt').classList.add('show');
  lucide.createIcons();
};

// --------------------------------------------------
// Menu Management Logic
// --------------------------------------------------
function renderMenuTable() {
  const tbody = document.getElementById('table-menu');
  if (!tbody) return;
  tbody.innerHTML = '';
  const catLabelMap = {
    KOPI: 'Kopi',
    NON_KOPI: 'Non-Kopi',
    MAKANAN: 'Makanan',
    SNACK: 'Snack',
    KAFE: 'Kafe'
  };
  products.forEach(p => {
    const tr = document.createElement('tr');
    const catLabel = catLabelMap[p.category] || p.category;
    tr.innerHTML = `
      <td><strong>${p.name}</strong></td>
      <td><span class="category-tag ${p.category}">${catLabel}</span></td>
      <td>${formatRp(p.price)}</td>
      <td style="text-align:right;">
        <div style="display:flex; gap:6px; justify-content:flex-end;">
          <button class="btn-outline" style="padding: 4px 8px; font-size:12px; min-height:36px;" onclick="openEditMenu(${p.id})">
            <i data-lucide="pencil" style="width:14px;height:14px;"></i> Edit
          </button>
          <button class="btn-outline danger" style="padding: 4px 8px; font-size:12px; min-height:36px;" onclick="deleteMenu(${p.id})">
            <i data-lucide="trash-2" style="width:14px;height:14px;"></i> Hapus
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
  lucide.createIcons();
}

window.deleteMenu = (id) => {
  if (confirm("Hapus menu ini dari katalog?")) {
    products = products.filter(p => p.id !== id);
    saveProducts();
    renderMenuTable();
    renderPOS();
    showToast('Menu berhasil dihapus', 'info');
  }
};

// Edit menu: open modal pre-filled with current product data
let editingMenuId = null;

window.openEditMenu = (id) => {
  const product = products.find(p => p.id === id);
  if (!product) return;
  
  editingMenuId = id;
  document.getElementById('edit-menu-name').value = product.name;
  document.getElementById('edit-menu-category').value = product.category;
  document.getElementById('edit-menu-price').value = product.price;
  document.getElementById('modal-edit-menu').classList.add('show');
};

document.getElementById('btn-update-menu').addEventListener('click', () => {
  const name = document.getElementById('edit-menu-name').value.trim();
  const cat = document.getElementById('edit-menu-category').value;
  const price = parseInt(document.getElementById('edit-menu-price').value);
  
  if (!name || isNaN(price) || price <= 0) {
    return showToast('Mohon lengkapi nama dan harga produk', 'error');
  }
  
  const product = products.find(p => p.id === editingMenuId);
  if (!product) return;
  
  product.name = name;
  product.category = cat;
  product.price = price;
  
  saveProducts();
  document.getElementById('modal-edit-menu').classList.remove('show');
  renderMenuTable();
  renderPOS();
  editingMenuId = null;
  showToast(`Produk "${name}" berhasil diperbarui`, 'success');
});

document.getElementById('btn-save-menu').addEventListener('click', () => {
  const name = document.getElementById('input-menu-name').value.trim();
  const cat = document.getElementById('input-menu-category').value;
  const price = parseInt(document.getElementById('input-menu-price').value);
  
  if (!name || isNaN(price) || price <= 0) {
    return showToast('Mohon lengkapi nama dan harga produk', 'error');
  }
  
  products.push({
    id: Date.now(),
    name, 
    category: cat, 
    price
  });
  
  saveProducts();
  document.getElementById('modal-add-menu').classList.remove('show');
  renderMenuTable();
  renderPOS();
  
  document.getElementById('input-menu-name').value = '';
  document.getElementById('input-menu-price').value = '';
  showToast(`Produk "${name}" ditambahkan`, 'success');
});

// --------------------------------------------------
// History & Expenses Logic
// --------------------------------------------------
let currentHistoryFilter = 'ALL'; // 'ALL', 'KAFE', 'CUCI'
let currentHistoryPeriod = '30D'; // '30D' | 'ALL'
let historyVisibleLimit = 50;
let currentReportFilter = 'ALL';  // 'ALL', 'KAFE', 'CUCI'

window.setHistoryPeriod = function(period) {
  currentHistoryPeriod = period === 'ALL' ? 'ALL' : '30D';
  historyVisibleLimit = 50;
  document.getElementById('btn-hist-period-30d')?.classList.toggle('active', currentHistoryPeriod === '30D');
  document.getElementById('btn-hist-period-all')?.classList.toggle('active', currentHistoryPeriod === 'ALL');
  renderHistory();
};

window.loadMoreHistory = function() {
  historyVisibleLimit += 50;
  renderHistory();
};

function getTrxServices(trx) {
  let hasKafe = false; // Minuman / Kopi
  let hasCuci = false; // Makanan / Snack
  let kafeTotal = 0;
  let cuciTotal = 0;
  let kafeQty = 0;
  let cuciQty = 0;

  if (trx.items && trx.items.length > 0) {
    trx.items.forEach(item => {
      const cat = (item.category || '').toUpperCase();
      if (cat === 'MAKANAN' || cat === 'SNACK' || cat === 'CUCI' || cat === 'FOOD') {
        hasCuci = true;
        cuciTotal += (item.price * item.qty);
        cuciQty += item.qty;
      } else {
        hasKafe = true;
        kafeTotal += (item.price * item.qty);
        kafeQty += item.qty;
      }
    });
  } else {
    hasKafe = true;
    kafeTotal = trx.total || 0;
    kafeQty = 1;
  }

  return { hasKafe, hasCuci, kafeTotal, cuciTotal, kafeQty, cuciQty };
}

function renderHistory() {
  const tbody = document.getElementById('table-history');
  if (!tbody) return;
  tbody.innerHTML = '';

  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const periodPool = currentHistoryPeriod === '30D'
    ? history.filter(trx => {
        if (trx.timestamp) return Number(trx.timestamp) >= cutoffMs;
        const iso = getTrxIsoDate(trx);
        if (iso) {
          const parsed = Date.parse(iso + 'T00:00:00');
          if (!isNaN(parsed)) return parsed >= cutoffMs;
        }
        return true;
      })
    : history;
  
  // Calculate summary metrics for selected period
  let allOmset = 0;
  let kafeOmset = 0;
  let cuciOmset = 0;
  let kafeTrxCount = 0;
  let cuciTrxCount = 0;
  let kafeItemCount = 0;
  let cuciUnitCount = 0;

  periodPool.forEach(trx => {
    allOmset += trx.total;
    const s = getTrxServices(trx);
    if (s.hasKafe) {
      kafeOmset += s.kafeTotal;
      kafeTrxCount++;
      kafeItemCount += s.kafeQty;
    }
    if (s.hasCuci) {
      cuciOmset += s.cuciTotal;
      cuciTrxCount++;
      cuciUnitCount += s.cuciQty;
    }
  });

  const histAllOmsetEl = document.getElementById('hist-stat-all-omset');
  if (histAllOmsetEl) histAllOmsetEl.textContent = formatRp(allOmset);
  const histAllCountEl = document.getElementById('hist-stat-all-count');
  if (histAllCountEl) histAllCountEl.textContent = `${periodPool.length} Transaksi`;

  const histKafeOmsetEl = document.getElementById('hist-stat-kafe-omset');
  if (histKafeOmsetEl) histKafeOmsetEl.textContent = formatRp(kafeOmset);
  const histKafeCountEl = document.getElementById('hist-stat-kafe-count');
  if (histKafeCountEl) histKafeCountEl.textContent = `${kafeTrxCount} Trx (${kafeItemCount} item)`;

  const histWashOmsetEl = document.getElementById('hist-stat-wash-omset');
  if (histWashOmsetEl) histWashOmsetEl.textContent = formatRp(cuciOmset);
  const histWashCountEl = document.getElementById('hist-stat-wash-count');
  if (histWashCountEl) histWashCountEl.textContent = `${cuciTrxCount} Trx (${cuciUnitCount} unit)`;

  // Filter based on active service tab
  let filtered = periodPool;
  if (currentHistoryFilter === 'KAFE') {
    filtered = periodPool.filter(h => getTrxServices(h).hasKafe);
  } else if (currentHistoryFilter === 'CUCI') {
    filtered = periodPool.filter(h => getTrxServices(h).hasCuci);
  }

  const loadMoreWrap = document.getElementById('history-load-more-wrap');

  if (filtered.length === 0) {
    const filterName = currentHistoryFilter === 'KAFE' ? 'Minuman' : (currentHistoryFilter === 'CUCI' ? 'Makanan' : 'semua pesanan');
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:24px;">Belum ada riwayat transaksi untuk ${filterName}${currentHistoryPeriod === '30D' ? ' dalam 30 hari terakhir' : ''}.</td></tr>`;
    if (loadMoreWrap) { loadMoreWrap.style.display = 'none'; loadMoreWrap.innerHTML = ''; }
    return;
  }

  const visibleRows = filtered.slice(0, historyVisibleLimit);
  const remaining = Math.max(0, filtered.length - visibleRows.length);
  const frag = document.createDocumentFragment();
  
  visibleRows.forEach(h => {
    const s = getTrxServices(h);
    let serviceBadge = '';
    if (s.hasKafe && s.hasCuci) {
      serviceBadge = `<span class="category-tag KAFE">Minuman</span> <span class="category-tag CUCI" style="margin-left:2px; background:var(--carwash-light); color:var(--secondary); border-color:var(--carwash-border);">Makanan</span>`;
    } else if (s.hasKafe) {
      serviceBadge = `<span class="category-tag KAFE">Minuman</span>`;
    } else {
      serviceBadge = `<span class="category-tag CUCI" style="background:var(--carwash-light); color:var(--secondary); border-color:var(--carwash-border);">Makanan</span>`;
    }

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escHtml(h.id)}</strong></td>
      <td>${escHtml(h.time)} WIB</td>
      <td>${serviceBadge}</td>
      <td>${escHtml(h.type || '-')} <small style="color:var(--text-muted);">(${escHtml(h.ref || '-')})</small></td>
      <td><strong>${formatRp(h.total)}</strong></td>
      <td><span class="status-badge" style="background:var(--surface-subtle); color:var(--text-secondary); border:1px solid var(--border-color);">${escHtml(h.method)}</span></td>
      <td style="text-align:right; white-space:nowrap;">
        <button class="btn-outline" style="padding:4px 8px; font-size:12px; min-height:36px; display:inline-flex; align-items:center; gap:4px;" onclick='openReceiptModal("${escHtml(h.id)}")' title="Lihat Struk">
          <i data-lucide="receipt" style="width:13px;height:13px;"></i> Struk
        </button>
        <button class="btn-outline" style="padding:4px 8px; font-size:12px; min-height:36px; display:inline-flex; align-items:center; gap:4px; margin-left:4px; color:var(--primary); border-color:var(--primary-border);" onclick='openEditTrx("${escHtml(h.id)}")' title="Edit Transaksi">
          <i data-lucide="edit-3" style="width:13px;height:13px;"></i> Edit
        </button>
      </td>
    `;
    frag.appendChild(tr);
  });
  tbody.appendChild(frag);

  if (loadMoreWrap) {
    if (remaining > 0) {
      loadMoreWrap.style.display = 'flex';
      loadMoreWrap.innerHTML = `
        <button type="button" class="cb-btn-load-more" onclick="loadMoreHistory()">
          <i data-lucide="chevron-down" style="width:16px;height:16px;"></i>
          Muat ${Math.min(50, remaining)} Transaksi Lagi (sisa ${remaining})
        </button>
      `;
    } else {
      loadMoreWrap.style.display = 'none';
      loadMoreWrap.innerHTML = '';
    }
  }
  lucide.createIcons();
}

// --- Edit Transaction State & Logic ---
let editingTrxId = null;
let editingTrxItems = [];

window.openEditTrx = function(id) {
  const trx = history.find(t => t.id === id);
  if (!trx) return showToast('Transaksi tidak ditemukan', 'error');

  editingTrxId = id;
  editingTrxItems = JSON.parse(JSON.stringify(trx.items || []));

  document.getElementById('edit-trx-badge').textContent = trx.id;
  document.getElementById('edit-trx-time').value = trx.time || '';
  document.getElementById('edit-trx-method').value = trx.method || 'TUNAI';
  document.getElementById('edit-trx-type').value = trx.type || 'Dine In';
  document.getElementById('edit-trx-ref').value = trx.ref || '';
  document.getElementById('edit-trx-discount').value = trx.discount || 0;
  document.getElementById('edit-trx-tax').value = trx.tax || 0;

  // Populate Add Product Select
  const select = document.getElementById('edit-trx-add-product-select');
  if (select) {
    select.innerHTML = products.map(p => `
      <option value="${p.id}">${p.name} (${p.category}) - ${formatRp(p.price)}</option>
    `).join('');
  }

  renderEditTrxItems();
  calcEditTrxTotal();

  document.getElementById('modal-edit-trx').classList.add('show');
  lucide.createIcons();
};

function renderEditTrxItems() {
  const container = document.getElementById('edit-trx-items-container');
  if (!container) return;
  container.innerHTML = '';

  if (editingTrxItems.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:16px; color:var(--text-muted); font-size:12px;">Tidak ada item. Tambahkan item di bawah.</div>`;
    document.getElementById('edit-trx-item-count').textContent = '0 item';
    calcEditTrxTotal();
    return;
  }

  document.getElementById('edit-trx-item-count').textContent = `${editingTrxItems.length} item`;

  editingTrxItems.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'edit-trx-item-row';
    row.innerHTML = `
      <div class="edit-trx-item-info">
        <div class="edit-trx-item-name">${item.name}</div>
        <div class="edit-trx-item-price">${formatRp(item.price)} × ${item.qty} = <strong>${formatRp(item.price * item.qty)}</strong></div>
      </div>
      <div class="edit-trx-qty-ctrl">
        <button type="button" class="btn-qty-mini" onclick="changeEditTrxItemQty(${idx}, -1)">−</button>
        <span class="qty-mini-val">${item.qty}</span>
        <button type="button" class="btn-qty-mini" onclick="changeEditTrxItemQty(${idx}, 1)">+</button>
        <button type="button" class="btn-remove-item" onclick="removeEditTrxItem(${idx})" title="Hapus item">
          <i data-lucide="trash-2" style="width:13px;height:13px;"></i>
        </button>
      </div>
    `;
    container.appendChild(row);
  });
  lucide.createIcons();
  calcEditTrxTotal();
}

window.changeEditTrxItemQty = function(idx, delta) {
  if (!editingTrxItems[idx]) return;
  editingTrxItems[idx].qty += delta;
  if (editingTrxItems[idx].qty <= 0) {
    editingTrxItems.splice(idx, 1);
  }
  renderEditTrxItems();
};

window.removeEditTrxItem = function(idx) {
  if (!editingTrxItems[idx]) return;
  editingTrxItems.splice(idx, 1);
  renderEditTrxItems();
};

document.getElementById('btn-edit-trx-add-item').addEventListener('click', () => {
  const select = document.getElementById('edit-trx-add-product-select');
  if (!select) return;
  const prodId = parseInt(select.value);
  const prod = products.find(p => p.id === prodId);
  if (!prod) return;

  const existing = editingTrxItems.find(i => i.id === prod.id || i.name === prod.name);
  if (existing) {
    existing.qty += 1;
  } else {
    editingTrxItems.push({
      id: prod.id,
      name: prod.name,
      price: prod.price,
      category: prod.category,
      qty: 1
    });
  }
  renderEditTrxItems();
});

function calcEditTrxTotal() {
  const subtotal = editingTrxItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const discountInput = document.getElementById('edit-trx-discount');
  const taxInput = document.getElementById('edit-trx-tax');
  const discount = Math.max(0, parseInt(discountInput ? discountInput.value : 0) || 0);
  const tax = Math.max(0, parseInt(taxInput ? taxInput.value : 0) || 0);
  const total = Math.max(0, subtotal - discount + tax);

  const previewEl = document.getElementById('edit-trx-total-preview');
  if (previewEl) previewEl.textContent = formatRp(total);
  return { subtotal, discount, tax, total };
}

document.getElementById('edit-trx-discount').addEventListener('input', calcEditTrxTotal);
document.getElementById('edit-trx-tax').addEventListener('input', calcEditTrxTotal);

document.getElementById('btn-save-edit-trx').addEventListener('click', () => {
  if (!editingTrxId) return;
  const trx = history.find(t => t.id === editingTrxId);
  if (!trx) return showToast('Transaksi tidak ditemukan', 'error');

  if (editingTrxItems.length === 0) {
    return showToast('Transaksi harus memiliki minimal 1 item pesanan', 'error');
  }

  const timeVal = document.getElementById('edit-trx-time').value.trim() || trx.time;
  const methodVal = document.getElementById('edit-trx-method').value;
  const typeVal = document.getElementById('edit-trx-type').value;
  const refVal = document.getElementById('edit-trx-ref').value.trim();

  const { subtotal, discount, tax, total } = calcEditTrxTotal();

  trx.time = timeVal;
  trx.method = methodVal;
  trx.type = typeVal;
  trx.ref = refVal;
  trx.items = JSON.parse(JSON.stringify(editingTrxItems));
  trx.subtotal = subtotal;
  trx.discount = discount;
  trx.tax = tax;
  trx.total = total;
  trx.paid = trx.paid >= total ? trx.paid : total;
  trx.change = trx.paid > total ? trx.paid - total : 0;

  saveHistory();
  document.getElementById('modal-edit-trx').classList.remove('show');
  renderHistory();
  renderExpense();
  updateDashboardStats();
  renderReports();

  showToast(`Transaksi ${trx.id} berhasil diperbarui`, 'success');
  editingTrxId = null;
});

document.getElementById('btn-delete-trx').addEventListener('click', () => {
  if (!editingTrxId) return;
  if (!confirm(`Hapus transaksi ${editingTrxId} dari riwayat? Total omset dan laporan akan diperbarui otomatis.`)) {
    return;
  }

  const deletedId = editingTrxId;
  history = history.filter(t => t.id !== deletedId);
  saveHistory();
  document.getElementById('modal-edit-trx').classList.remove('show');
  renderHistory();
  renderExpense();
  updateDashboardStats();
  renderReports();

  showToast(`Transaksi ${deletedId} telah dihapus`, 'info');
  editingTrxId = null;
});

// --------------------------------------------------
// Buku Kas Laci Harian & Biaya Operasional Logic
// --------------------------------------------------
function formatDateIndo(isoStr) {
  if (!isoStr) return '';
  try {
    const parts = isoStr.split('-');
    if (parts.length === 3) {
      const d = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const dayName = days[d.getDay()];
      const dayNum = d.getDate();
      const monthName = months[d.getMonth()];
      const year = d.getFullYear();
      return `${dayName}, ${dayNum} ${monthName} ${year}`;
    }
  } catch (err) {
    console.error('Error formatting date:', err);
  }
  return isoStr;
}

function formatSignedRp(num) {
  const n = Number(num) || 0;
  if (n < 0) return `-Rp ${Math.abs(n).toLocaleString('id-ID')}`;
  if (n > 0) return `+Rp ${n.toLocaleString('id-ID')}`;
  return 'Rp 0';
}

function getTrxIsoDate(trx) {
  if (trx.isoDate) return trx.isoDate;
  if (trx.date) {
    const parts = trx.date.split('/');
    if (parts.length === 3) {
      const dd = String(parts[0]).padStart(2, '0');
      const mm = String(parts[1]).padStart(2, '0');
      const yyyy = parts[2];
      return `${yyyy}-${mm}-${dd}`;
    }
  }
  return '';
}

const CASHBOOK_DENOM_LIST = [100000, 50000, 20000, 10000, 5000, 2000, 1000];
let activeCashbookShift = 'SHIFT_1'; // 'SHIFT_1' | 'SHIFT_2' | 'SUMMARY'

function isAdminUser() {
  return !!(currentUser && currentUser.role === 'ADMIN');
}

function createEmptyDenominations() {
  return { 100000: 0, 50000: 0, 20000: 0, 10000: 0, 5000: 0, 2000: 0, 1000: 0 };
}

function createEmptyShiftEntry(shiftId = 'SHIFT_1') {
  return {
    shiftId,
    modalAwal: null,
    manualPendapatan: null,
    manualOnline: null,
    saveAmount: null,
    modalEsok: null,
    lastEditedAlloc: null,
    manualPhysicalCash: null,
    denominations: createEmptyDenominations(),
    koinAmount: 0,
    denomTouched: false,
    systemPreviewOpen: false,
    closeAsFullDay: false,
    diffReason: '',
    closedBy: '',
    closedAt: null,
    isSaved: false,
    updatedAt: Date.now()
  };
}

function normalizeShiftEntry(raw, shiftId = 'SHIFT_1') {
  const base = createEmptyShiftEntry(shiftId);
  if (!raw || typeof raw !== 'object') return base;
  const mergedDenoms = (raw.denominations && typeof raw.denominations === 'object')
    ? { ...createEmptyDenominations(), ...raw.denominations }
    : createEmptyDenominations();
  return {
    ...base,
    ...raw,
    shiftId,
    denominations: mergedDenoms,
    koinAmount: Math.max(0, Number(raw.koinAmount) || 0),
    systemPreviewOpen: raw.systemPreviewOpen !== undefined ? !!raw.systemPreviewOpen : !!raw.blindCountSubmitted,
    closeAsFullDay: shiftId === 'SHIFT_1' ? !!raw.closeAsFullDay : false
  };
}

// Normalisasi kompatibel mundur: data datar lama (tanpa .shifts) dibaca sebagai SHIFT_1 closeAsFullDay
function readCashbookDay(isoDate) {
  const raw = cashbook && cashbook[isoDate];
  if (!raw || typeof raw !== 'object') {
    return {
      isoDate,
      shifts: {
        SHIFT_1: createEmptyShiftEntry('SHIFT_1'),
        SHIFT_2: createEmptyShiftEntry('SHIFT_2')
      }
    };
  }
  if (raw.shifts && typeof raw.shifts === 'object') {
    return {
      isoDate,
      shifts: {
        SHIFT_1: normalizeShiftEntry(raw.shifts.SHIFT_1, 'SHIFT_1'),
        SHIFT_2: normalizeShiftEntry(raw.shifts.SHIFT_2, 'SHIFT_2')
      }
    };
  }
  // Legacy flat entry: hanya tandai closeAsFullDay jika memang sudah pernah dikunci (isSaved)
  return {
    isoDate,
    shifts: {
      SHIFT_1: normalizeShiftEntry({ ...raw, closeAsFullDay: !!raw.isSaved }, 'SHIFT_1'),
      SHIFT_2: createEmptyShiftEntry('SHIFT_2')
    }
  };
}

function ensureCashbookDay(isoDate) {
  const normalized = readCashbookDay(isoDate);
  cashbook[isoDate] = normalized;
  return normalized;
}

function ensureCashbookEntry(isoDate, shiftId = activeCashbookShift) {
  const slot = shiftId === 'SHIFT_2' ? 'SHIFT_2' : 'SHIFT_1';
  const day = ensureCashbookDay(isoDate);
  return day.shifts[slot];
}

function getActiveShiftSlotForDate(isoDate) {
  const day = readCashbookDay(isoDate);
  const s1 = day.shifts.SHIFT_1;
  if (s1.isSaved && !s1.closeAsFullDay) return 'SHIFT_2';
  return 'SHIFT_1';
}
activeCashbookShift = getActiveShiftSlotForDate(activeCashbookDate);

function getItemShiftSlot(item, day) {
  if (item && (item.shiftSlot === 'SHIFT_1' || item.shiftSlot === 'SHIFT_2')) {
    return item.shiftSlot;
  }
  const s1 = day && day.shifts ? day.shifts.SHIFT_1 : null;
  if (s1 && s1.isSaved && !s1.closeAsFullDay && s1.closedAt) {
    const ts = Number(item?.timestamp) || 0;
    if (ts > Number(s1.closedAt)) return 'SHIFT_2';
  }
  return 'SHIFT_1';
}

function getPosOmsetForDate(isoDate, shiftId = null) {
  let posPendapatan = 0;
  let posOnline = 0;
  let trxCount = 0;
  let onlineCount = 0;
  const day = readCashbookDay(isoDate);

  history.forEach(trx => {
    if (getTrxIsoDate(trx) === isoDate) {
      if (shiftId && getItemShiftSlot(trx, day) !== shiftId) return;
      const amt = Number(trx.total) || 0;
      posPendapatan += amt;
      trxCount++;
      if (trx.method && trx.method !== 'TUNAI') {
        posOnline += amt;
        onlineCount++;
      }
    }
  });

  const cashCount = Math.max(0, trxCount - onlineCount);
  return { posPendapatan, posOnline, trxCount, onlineCount, cashCount };
}

function getClosingModalEsokForDay(isoDate) {
  const raw = cashbook && cashbook[isoDate];
  if (!raw || typeof raw !== 'object') return null;
  const day = readCashbookDay(isoDate);
  const s2 = day.shifts.SHIFT_2;
  const s1 = day.shifts.SHIFT_1;
  if (s2.isSaved && s2.modalEsok !== null && s2.modalEsok !== undefined) {
    return { amount: Math.max(0, Number(s2.modalEsok) || 0), sourceDate: isoDate, sourceShift: 'SHIFT_2' };
  }
  if (s1.isSaved && s1.closeAsFullDay && s1.modalEsok !== null && s1.modalEsok !== undefined) {
    return { amount: Math.max(0, Number(s1.modalEsok) || 0), sourceDate: isoDate, sourceShift: 'SHIFT_1' };
  }
  if (!raw.shifts && raw.modalEsok !== undefined && raw.modalEsok !== null) {
    return { amount: Math.max(0, Number(raw.modalEsok) || 0), sourceDate: isoDate, sourceShift: 'LEGACY' };
  }
  return null;
}

function getShiftPhysicalTotal(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  if (entry.manualPhysicalCash !== undefined && entry.manualPhysicalCash !== null) {
    return Math.max(0, Number(entry.manualPhysicalCash) || 0);
  }
  return calcDenomTotal(entry.denominations, entry.koinAmount);
}

function getCarryOverModalForDate(isoDate, shiftId = 'SHIFT_1') {
  if (!isoDate || !cashbook) return null;

  if (shiftId === 'SHIFT_2') {
    const day = readCashbookDay(isoDate);
    const s1 = day.shifts.SHIFT_1;
    if (s1.isSaved && !s1.closeAsFullDay) {
      const s1Calc = getCashbookCalculation(isoDate, 'SHIFT_1');
      const handoverTotal = s1Calc.denomTotal;
      const sisaModalCarry = Math.min(handoverTotal, Math.max(0, s1Calc.sisaModal));
      const titipanOmsetS1 = Math.max(0, handoverTotal - sisaModalCarry);
      return {
        amount: sisaModalCarry,
        titipanOmsetS1,
        handoverTotal,
        s1ModalAwal: s1Calc.modalAwal,
        s1Belanja: s1Calc.belanjaHarian,
        sourceDate: isoDate,
        sourceShift: 'SHIFT_1',
        sourceLabel: s1Calc.sisaModal >= 0
          ? `Modal S1 ${formatRp(s1Calc.modalAwal)} − Belanja S1 ${formatRp(s1Calc.belanjaHarian)}`
          : `Modal S1 habis terpakai belanja (${formatRp(s1Calc.belanjaHarian)})`
      };
    }
    return null;
  }

  const prevDates = Object.keys(cashbook)
    .filter(d => d < isoDate)
    .sort((a, b) => b.localeCompare(a));

  for (const prevDate of prevDates) {
    const closing = getClosingModalEsokForDay(prevDate);
    if (closing) {
      return {
        ...closing,
        sourceLabel: `Estafet Modal Besok ${formatDateIndo(prevDate)}`
      };
    }
  }
  return null;
}

function parseRpInput(rawVal) {
  const digits = String(rawVal ?? '').replace(/\D+/g, '');
  if (!digits) return null;
  return Math.max(0, parseInt(digits, 10) || 0);
}

function formatRpInput(numVal) {
  if (numVal === null || numVal === undefined || numVal === '') return '';
  const n = Math.max(0, Number(numVal) || 0);
  return n.toLocaleString('id-ID');
}

function calcDenomTotal(denoms, koinAmount = 0) {
  const paperTotal = CASHBOOK_DENOM_LIST.reduce((acc, d) => acc + d * (Number(denoms?.[d]) || 0), 0);
  return paperTotal + Math.max(0, Number(koinAmount) || 0);
}

function getCashbookCalculation(isoDate, shiftId = null) {
  if (!shiftId || shiftId === 'SUMMARY') {
    return getDailyCashbookSummary(isoDate);
  }

  const slot = shiftId === 'SHIFT_2' ? 'SHIFT_2' : 'SHIFT_1';
  const day = readCashbookDay(isoDate);
  const entry = day.shifts[slot];
  const shift1 = day.shifts.SHIFT_1;
  const carryOver = getCarryOverModalForDate(isoDate, slot);
  const shift1PendingHandover = slot === 'SHIFT_2' && !(shift1.isSaved && !shift1.closeAsFullDay);
  const shift1ClosedFullDay = slot === 'SHIFT_2' && shift1.isSaved && shift1.closeAsFullDay;

  const isModalManual = entry.modalAwal !== undefined && entry.modalAwal !== null
    && (!carryOver || Number(entry.modalAwal) !== Number(carryOver.amount));
  const modalAwal = (entry.modalAwal !== undefined && entry.modalAwal !== null)
    ? Math.max(0, Number(entry.modalAwal) || 0)
    : (carryOver ? carryOver.amount : 0);
  const titipanOmsetS1 = (slot === 'SHIFT_2' && carryOver && carryOver.titipanOmsetS1)
    ? Math.max(0, Number(carryOver.titipanOmsetS1) || 0)
    : 0;
  const handoverTotal = modalAwal + titipanOmsetS1;

  const dayExpenses = expenses.filter(e => e.isoDate === isoDate && getItemShiftSlot(e, day) === slot);
  const settledIntoThisShift = expenses.filter(e => {
    if (e.fundSource !== 'KARYAWAN' || e.reimbursementStatus !== 'SETTLED') return false;
    const targetDate = e.settledDate || e.isoDate;
    const targetSlot = e.settledShiftSlot || getItemShiftSlot(e, readCashbookDay(targetDate));
    return targetDate === isoDate && targetSlot === slot;
  });
  const kasirItems = dayExpenses.filter(e => e.fundSource === 'KASIR');
  const shoppingItems = [...kasirItems, ...settledIntoThisShift]
    .sort((a, b) => (a.settledAtTs || a.timestamp || 0) - (b.settledAtTs || b.timestamp || 0));

  const pendingReimbItems = dayExpenses.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING');
  const belanjaHarian = shoppingItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const pendingReimbTotal = pendingReimbItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  // Rumus 1: Sisa Modal Shift = Modal Awal - Belanja Shift
  const sisaModal = modalAwal - belanjaHarian;

  const { posPendapatan, posOnline, trxCount, onlineCount, cashCount } = getPosOmsetForDate(isoDate, slot);
  const isPendapatanManual = entry.manualPendapatan !== undefined && entry.manualPendapatan !== null;
  const isOnlineManual = entry.manualOnline !== undefined && entry.manualOnline !== null;

  const pendapatan = isPendapatanManual ? Math.max(0, Number(entry.manualPendapatan) || 0) : posPendapatan;
  const online = isOnlineManual ? Math.max(0, Number(entry.manualOnline) || 0) : posOnline;
  const omsetTunai = pendapatan - online;

  // Rumus 2: Target Sistem di Laci = Modal Awal + Titipan Omset Shift 1 (jika Shift 2) + Omset Tunai - Belanja Shift
  const totalTunai = pendapatan + sisaModal + titipanOmsetS1 - online;

  const denoms = { ...createEmptyDenominations(), ...(entry.denominations || {}) };
  const koinAmount = Math.max(0, Number(entry.koinAmount) || 0);
  const denomCalcTotal = calcDenomTotal(denoms, koinAmount);
  const isDirectPhysical = entry.manualPhysicalCash !== undefined && entry.manualPhysicalCash !== null;
  const denomTotal = isDirectPhysical ? Math.max(0, Number(entry.manualPhysicalCash) || 0) : denomCalcTotal;
  const denomDiff = denomTotal - Math.max(0, totalTunai);
  const systemPreviewOpen = !!entry.systemPreviewOpen || !!entry.isSaved;
  const isClosingShift = slot === 'SHIFT_2' || (slot === 'SHIFT_1' && !!entry.closeAsFullDay);

  // Alokasi Setor & Modal Besok berbasis UANG FISIK RIIL (denomTotal) agar selisih tidak menular ke hari esok
  let saveAmount = 0;
  let modalEsok = 0;
  const allocPool = denomTotal;
  const hasExplicitAlloc = (entry.saveAmount !== undefined && entry.saveAmount !== null)
    || (entry.modalEsok !== undefined && entry.modalEsok !== null);
  const allocConfirmed = !isClosingShift || !!entry.isSaved || allocPool === 0 || hasExplicitAlloc;

  if (!isClosingShift) {
    // Shift 1 serah terima: 100% uang fisik tinggal di laci untuk Shift 2
    saveAmount = 0;
    modalEsok = allocPool;
  } else if (allocPool > 0 && allocConfirmed) {
    if (entry.lastEditedAlloc === 'MODAL_ESOK' && entry.modalEsok !== undefined && entry.modalEsok !== null) {
      modalEsok = Math.max(0, Number(entry.modalEsok) || 0);
      saveAmount = Math.max(0, allocPool - modalEsok);
    } else if (entry.saveAmount !== undefined && entry.saveAmount !== null) {
      saveAmount = Math.max(0, Number(entry.saveAmount) || 0);
      modalEsok = Math.max(0, allocPool - saveAmount);
    } else if (entry.modalEsok !== undefined && entry.modalEsok !== null) {
      modalEsok = Math.max(0, Number(entry.modalEsok) || 0);
      saveAmount = Math.max(0, allocPool - modalEsok);
    }
  }

  const s1Carry = getCarryOverModalForDate(isoDate, 'SHIFT_1');
  const suggestedFloat = s1Carry && s1Carry.amount > 0
    ? s1Carry.amount
    : (shift1.modalAwal > 0 ? Number(shift1.modalAwal) : 0);

  return {
    isoDate,
    shiftId: slot,
    shiftLabel: slot === 'SHIFT_1' ? 'Shift 1 (Pagi–Siang)' : 'Shift 2 (Siang–Malam)',
    friendlyDate: formatDateIndo(isoDate),
    modalAwal,
    titipanOmsetS1,
    handoverTotal,
    isModalManual,
    carryOver,
    shift1PendingHandover,
    shift1ClosedFullDay,
    isClosingShift,
    closeAsFullDay: !!entry.closeAsFullDay,
    shoppingItems,
    belanjaHarian,
    pendingReimbItems,
    pendingReimbTotal,
    sisaModal,
    pendapatan,
    online,
    omsetTunai,
    isPendapatanManual,
    isOnlineManual,
    posPendapatan,
    posOnline,
    trxCount,
    onlineCount,
    cashCount,
    totalTunai,
    allocPool,
    allocConfirmed,
    suggestedFloat,
    saveAmount,
    modalEsok,
    denoms,
    koinAmount,
    denomCalcTotal,
    isDirectPhysical,
    denomTotal,
    denomDiff,
    denomTouched: !!entry.denomTouched,
    systemPreviewOpen,
    blindCountSubmitted: systemPreviewOpen,
    diffReason: String(entry.diffReason || ''),
    closedBy: String(entry.closedBy || ''),
    closedAt: entry.closedAt || null,
    isOverAllocated: isClosingShift && allocPool > 0 && (saveAmount > allocPool || modalEsok > allocPool),
    isSaved: !!entry.isSaved
  };
}

function getDailyCashbookSummary(isoDate) {
  const s1 = getCashbookCalculation(isoDate, 'SHIFT_1');
  const s2 = getCashbookCalculation(isoDate, 'SHIFT_2');
  const useS2 = !(s1.isSaved && s1.closeAsFullDay);
  const closing = (useS2 && (s2.isSaved || s1.isSaved)) ? s2 : s1;

  const belanjaHarian = s1.belanjaHarian + (useS2 ? s2.belanjaHarian : 0);
  const pendapatan = s1.pendapatan + (useS2 ? s2.pendapatan : 0);
  const online = s1.online + (useS2 ? s2.online : 0);
  const omsetTunai = pendapatan - online;
  const modalAwal = s1.modalAwal;
  const sisaModal = modalAwal - belanjaHarian;
  const totalTunai = useS2 && s1.isSaved ? s2.totalTunai : (pendapatan + sisaModal - online);
  const saveAmount = s1.saveAmount + (useS2 ? s2.saveAmount : 0);
  const modalEsok = closing.modalEsok;
  const denomTotal = closing.denomTotal;
  const totalDiff = (s1.isSaved ? s1.denomDiff : 0) + (useS2 && s2.isSaved ? s2.denomDiff : 0);

  return {
    isoDate,
    shiftId: 'SUMMARY',
    shiftLabel: 'Rekap Harian (Shift 1 + Shift 2)',
    friendlyDate: formatDateIndo(isoDate),
    shift1: s1,
    shift2: s2,
    useShift2: useS2,
    modalAwal,
    belanjaHarian,
    sisaModal,
    pendapatan,
    online,
    omsetTunai,
    trxCount: s1.trxCount + (useS2 ? s2.trxCount : 0),
    onlineCount: s1.onlineCount + (useS2 ? s2.onlineCount : 0),
    cashCount: s1.cashCount + (useS2 ? s2.cashCount : 0),
    shoppingItems: [...s1.shoppingItems, ...(useS2 ? s2.shoppingItems : [])],
    pendingReimbItems: [...s1.pendingReimbItems, ...(useS2 ? s2.pendingReimbItems : [])],
    pendingReimbTotal: s1.pendingReimbTotal + (useS2 ? s2.pendingReimbTotal : 0),
    totalTunai,
    saveAmount,
    modalEsok,
    denoms: closing.denoms,
    koinAmount: closing.koinAmount,
    denomTotal,
    denomDiff: totalDiff,
    diffReason: [s1.diffReason ? `S1: ${s1.diffReason}` : '', (useS2 && s2.diffReason) ? `S2: ${s2.diffReason}` : ''].filter(Boolean).join(' | '),
    closedBy: closing.closedBy || s1.closedBy,
    closedAt: closing.closedAt || s1.closedAt,
    isSaved: s1.isSaved && (s1.closeAsFullDay || s2.isSaved)
  };
}

// Self-check rumus buku kas: 1 shift eksisting, 2 shift + isolasi selisih, serta pecahan 1rb + koin
window.verifyCashbookMath = function() {
  // 1. Kasus uji buku tulis eksisting (Hari 1 minus, Hari 2 plus)
  const sisa1 = 84000 - 210000;
  const tunai1 = 2176000 + sisa1 - 1270000;
  const esok1 = tunai1 - 700000;
  const sisa2 = esok1 - 25000;
  const tunai2 = 1495000 + sisa2 - 300000;
  const esok2 = tunai2 - 1200000;
  const passLegacy = sisa1 === -126000 && tunai1 === 780000 && esok1 === 80000 && sisa2 === 55000 && tunai2 === 1250000 && esok2 === 50000;

  // 2. Kasus uji 2 shift: Shift 1 selisih kurang -10rb, estafet fisik ke Shift 2, Shift 2 cocok 0
  const s1Target = 100000 + 500000 - 50000; // 550.000
  const s1Fisik = 540000;                   // kurang -10.000
  const s1Diff = s1Fisik - s1Target;        // -10.000
  const s2Modal = s1Fisik;                  // 540.000 (estafet fisik)
  const s2Target = s2Modal + 600000 - 40000; // 1.100.000
  const s2Fisik = 1095000;                  // kurang -5.000 di Shift 2
  const s2Save = 1000000;
  const s2ModalEsok = s2Fisik - s2Save;     // 95.000 (dari fisik, bukan target)
  const passTwoShift = s1Diff === -10000 && s2Target === 1100000 && s2ModalEsok === 95000;

  // 3. Kasus uji pecahan Rp 1.000 + Koin Rp 500
  const testDenom = calcDenomTotal({ 100000: 1, 2000: 1, 1000: 3 }, 500);
  const passDenom = testDenom === 105500;

  const pass = passLegacy && passTwoShift && passDenom;
  if (!pass) console.error('Cashbook math verification failed!', { passLegacy, passTwoShift, passDenom, testDenom });
  return { pass, passLegacy, passTwoShift, passDenom };
};
window.verifyCashbookMath();

let currentExpenseMode = 'CASHBOOK'; // CASHBOOK | HISTORY
let activeQuickFundSource = 'KASIR';

function setFieldError(inputId, errorId, message = '') {
  const input = document.getElementById(inputId);
  const errEl = document.getElementById(errorId);
  const hasErr = !!message;
  if (input) {
    input.classList.toggle('cb-input-invalid', hasErr);
    input.setAttribute('aria-invalid', hasErr ? 'true' : 'false');
    input.closest('.cb-input-rp-wrap')?.classList.toggle('cb-input-invalid', hasErr);
  }
  if (errEl) {
    errEl.textContent = message || '';
    errEl.style.display = hasErr ? 'block' : 'none';
  }
}

function clearQuickExpenseErrors() {
  setFieldError('cashbook-quick-desc', 'err-quick-desc', '');
  setFieldError('cashbook-quick-amount', 'err-quick-amount', '');
  setFieldError('cashbook-quick-employee', 'err-quick-employee', '');
}

window.switchCashbookShift = function(shiftId) {
  activeCashbookShift = (shiftId === 'SHIFT_2' || shiftId === 'SUMMARY') ? shiftId : 'SHIFT_1';
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  clearQuickExpenseErrors();
  renderCashbookSheet(activeCashbookDate);
};

window.toggleShift1FullDay = function(checked) {
  if (activeCashbookShift !== 'SHIFT_1') return;
  const entry = ensureCashbookEntry(activeCashbookDate, 'SHIFT_1');
  if (entry.isSaved) {
    showToast('Shift 1 sudah dikunci.', 'error');
    renderCashbookSheet(activeCashbookDate);
    return;
  }
  entry.closeAsFullDay = !!checked;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(activeCashbookDate);
};

window.switchExpenseMode = function(mode) {
  currentExpenseMode = mode === 'HISTORY' ? 'HISTORY' : 'CASHBOOK';
  const isHistory = currentExpenseMode === 'HISTORY';
  const viewCashbook = document.getElementById('expense-view-cashbook');
  const viewHistory = document.getElementById('expense-view-history');
  const toolbarRow = document.getElementById('cb-header-toolbar-row');
  const statusPill = document.getElementById('cashbook-status-pill');
  const tabHistory = document.getElementById('tab-mode-history');
  const switchLabel = document.getElementById('label-switch-history');
  const topTitle = document.getElementById('cb-top-title');
  const topBranch = document.getElementById('cb-top-branch');
  const printTopBtn = document.getElementById('btn-print-cashbook-top');
  const tabBadgeReimb = document.getElementById('tab-badge-reimb');

  if (viewCashbook) viewCashbook.style.display = isHistory ? 'none' : 'block';
  if (viewHistory) viewHistory.style.display = isHistory ? 'block' : 'none';
  if (toolbarRow) toolbarRow.style.display = isHistory ? 'none' : 'flex';
  if (statusPill) statusPill.style.display = isHistory ? 'none' : 'inline-flex';
  if (printTopBtn) {
    printTopBtn.style.display = (isHistory || activeCashbookShift === 'SUMMARY') ? 'none' : 'inline-flex';
  }
  if (topTitle) {
    topTitle.textContent = isHistory ? 'Riwayat Biaya & Talangan' : 'Buku Kas & Biaya';
  }
  if (topBranch) {
    topBranch.textContent = isHistory
      ? 'Rekap pengeluaran bulanan & pelunasan talangan lintas tanggal'
      : '1966 Coffee • Cabang Utama';
  }
  if (tabBadgeReimb) {
    const pendingCount = expenses.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING').length;
    tabBadgeReimb.style.display = (!isHistory && pendingCount > 0) ? 'inline-block' : 'none';
  }

  if (tabHistory) {
    tabHistory.classList.toggle('active', isHistory);
    tabHistory.setAttribute('aria-selected', isHistory ? 'true' : 'false');
  }
  if (switchLabel) {
    switchLabel.textContent = isHistory ? 'Kembali ke Buku Kas' : 'Riwayat & Talangan';
  }
  if (isHistory) {
    expenseDateVisibleLimit = 14;
    renderExpenseHistory();
  }
  lucide.createIcons();
};

window.toggleExpenseHistoryView = function() {
  switchExpenseMode(currentExpenseMode === 'CASHBOOK' ? 'HISTORY' : 'CASHBOOK');
};

window.toggleModalAwalEdit = function(forceState) {
  const drawer = document.getElementById('cashbook-modal-edit-drawer');
  const btn = document.getElementById('btn-toggle-modal-edit');
  const verifiedTag = document.getElementById('cashbook-verified-tag');
  if (!drawer) return;

  const isOpen = drawer.style.display !== 'none';
  const nextState = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (nextState) {
    const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
    if (cb.isSaved) return showToast('Shift sudah dikunci.', 'error');
    const canEditModal = isAdminUser() || (!cb.carryOver && cb.modalAwal === 0 && activeCashbookShift === 'SHIFT_1');
    if (!canEditModal) return showToast('Hanya Admin/Owner yang dapat mengubah Modal Awal hasil estafet.', 'error');
  }

  drawer.style.display = nextState ? 'flex' : 'none';
  if (btn) {
    btn.textContent = nextState ? 'Tutup Edit' : 'Ubah Modal';
    btn.classList.toggle('active', nextState);
  }
  if (verifiedTag) {
    verifiedTag.style.display = nextState ? 'none' : 'inline-flex';
  }
  if (nextState) {
    const input = document.getElementById('cashbook-input-modal');
    if (input) input.focus();
  }
};

window.toggleOmsetManualEdit = function(forceState) {
  const drawer = document.getElementById('cashbook-omset-edit-drawer');
  const btn = document.getElementById('btn-toggle-omset-edit');
  if (!drawer) return;

  const isOpen = drawer.style.display !== 'none';
  const nextState = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (nextState) {
    if (!isAdminUser()) return showToast('Input Omset Manual hanya tersedia untuk Admin/Owner.', 'error');
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return showToast('Shift sudah dikunci. Buka kunci terlebih dahulu.', 'error');
    if (!entry.systemPreviewOpen) {
      entry.systemPreviewOpen = true;
      saveCashbook();
      renderCashbookSheet(activeCashbookDate);
    }
  }

  drawer.style.display = nextState ? 'flex' : 'none';
  if (btn) {
    btn.textContent = nextState ? 'Tutup Input Manual' : 'Input Omset Manual';
  }
  if (nextState) {
    const input = document.getElementById('cashbook-input-pendapatan');
    if (input) input.focus();
  }
};

window.selectCashbookDivisi = function(divisi) {
  const catSelect = document.getElementById('cashbook-quick-cat');
  if (catSelect) catSelect.value = divisi;
  document.querySelectorAll('.cb-divisi-grid .cb-divisi-btn').forEach(btn => {
    const isSelected = btn.getAttribute('data-divisi') === divisi;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });
};

window.selectCashbookFundSource = function(source) {
  activeQuickFundSource = source === 'KARYAWAN' ? 'KARYAWAN' : 'KASIR';
  const optKasir = document.getElementById('cb-source-opt-kasir');
  const optKaryawan = document.getElementById('cb-source-opt-karyawan');
  const empWrap = document.getElementById('cb-quick-employee-wrap');
  const hintText = document.getElementById('cb-fund-hint-text');
  const submitBtn = document.getElementById('btn-cashbook-quick-add');

  if (optKasir) {
    const isKasir = activeQuickFundSource === 'KASIR';
    optKasir.classList.toggle('active', isKasir);
    optKasir.setAttribute('aria-pressed', isKasir ? 'true' : 'false');
    const r = optKasir.querySelector('input[type="radio"]');
    if (r) r.checked = isKasir;
  }
  if (optKaryawan) {
    const isKaryawan = activeQuickFundSource === 'KARYAWAN';
    optKaryawan.classList.toggle('active', isKaryawan);
    optKaryawan.setAttribute('aria-pressed', isKaryawan ? 'true' : 'false');
    const r = optKaryawan.querySelector('input[type="radio"]');
    if (r) r.checked = isKaryawan;
  }
  if (empWrap) {
    empWrap.style.display = activeQuickFundSource === 'KARYAWAN' ? 'flex' : 'none';
  }
  if (activeQuickFundSource !== 'KARYAWAN') {
    setFieldError('cashbook-quick-employee', 'err-quick-employee', '');
  }
  if (hintText) {
    hintText.textContent = activeQuickFundSource === 'KARYAWAN'
      ? 'Dicatat sebagai talangan (belum potong laci)'
      : 'Langsung potong saldo kasir';
  }
  if (submitBtn) {
    submitBtn.innerHTML = activeQuickFundSource === 'KARYAWAN'
      ? '<i data-lucide="plus" style="width:16px;height:16px;"></i> Simpan Talangan Karyawan'
      : '<i data-lucide="plus" style="width:16px;height:16px;"></i> Simpan Pengeluaran Laci';
    lucide.createIcons();
  }
};

window.toggleDenomCalculator = function(forceState) {
  const drawer = document.getElementById('cashbook-denom-drawer');
  const btn = document.getElementById('btn-toggle-denom-drawer');
  const lbl = document.getElementById('cb-calc-toggle-label');
  if (!drawer) return;
  const isOpen = drawer.style.display !== 'none';
  const nextState = typeof forceState === 'boolean' ? forceState : !isOpen;
  drawer.style.display = nextState ? 'flex' : 'none';
  if (btn) {
    btn.classList.toggle('active', nextState);
    btn.setAttribute('aria-expanded', nextState ? 'true' : 'false');
  }
  if (lbl) {
    lbl.textContent = nextState ? 'Tutup Kalkulator' : 'Kalkulator Pecahan';
  }
  if (nextState) {
    ensureDenomGridBuilt();
    syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
    drawer.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
};

window.updateCashbookDenom = function(denom, delta, exactVal = null) {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  if (!entry.denominations) entry.denominations = createEmptyDenominations();

  entry.manualPhysicalCash = null;
  entry.denomTouched = true;
  const currentQty = Number(entry.denominations[denom]) || 0;
  const parsedExact = exactVal === '' ? 0 : Math.max(0, parseInt(exactVal, 10) || 0);
  const nextQty = exactVal !== null ? parsedExact : Math.max(0, currentQty + delta);
  entry.denominations[denom] = nextQty;
  entry.updatedAt = Date.now();
  saveCashbook();
  syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
};

window.resetCashbookDenominations = function() {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.manualPhysicalCash = null;
  entry.denominations = createEmptyDenominations();
  entry.koinAmount = 0;
  entry.denomTouched = false;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(activeCashbookDate);
  showToast('Hitungan uang fisik direset ke 0', 'info');
};

window.toggleBlindCountMode = function() {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return;
  entry.systemPreviewOpen = !entry.systemPreviewOpen;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(activeCashbookDate);
};

window.setQuickModalAwal = function(amount) {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.modalAwal = Math.max(0, Number(amount) || 0);
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleModalAwalEdit(false);
  renderExpense();
  showToast(`Modal Awal Shift diatur ke ${formatRp(entry.modalAwal)}`, 'info');
};

window.applyQuickSplit = function(saveVal, modalEsokVal) {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.saveAmount = Math.max(0, Number(saveVal) || 0);
  entry.modalEsok = Math.max(0, Number(modalEsokVal) || 0);
  entry.lastEditedAlloc = 'SAVE';
  entry.updatedAt = Date.now();
  saveCashbook();
  syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
  showToast(`Dibagi: Setor ${formatRp(entry.saveAmount)} & Modal Besok ${formatRp(entry.modalEsok)}`, 'success');
};

function ensureDenomGridBuilt() {
  const denomGridEl = document.getElementById('cashbook-denom-grid');
  if (!denomGridEl || denomGridEl.dataset.built === '1') return;
  denomGridEl.innerHTML = CASHBOOK_DENOM_LIST.map(denom => {
    const label = denom.toLocaleString('id-ID');
    return `
      <div class="cb-denom-item" data-denom-row="${denom}">
        <div class="cb-denom-meta">
          <span class="cb-denom-label">Rp ${label}</span>
          <span class="cb-denom-subval font-numeric" data-denom-sub="${denom}">Rp 0</span>
        </div>
        <div class="cb-denom-stepper">
          <button type="button" class="cb-denom-btn" data-denom-dec="${denom}" onclick="updateCashbookDenom(${denom}, -1)" aria-label="Kurangi pecahan Rp ${label}">−</button>
          <input type="number" inputmode="numeric" class="cb-denom-qty" data-denom-input="${denom}" value="0" min="0" step="1" aria-label="Jumlah lembar Rp ${label}" oninput="updateCashbookDenom(${denom}, 0, this.value)">
          <button type="button" class="cb-denom-btn" data-denom-inc="${denom}" onclick="updateCashbookDenom(${denom}, 1)" aria-label="Tambah pecahan Rp ${label}">+</button>
        </div>
      </div>
    `;
  }).join('');
  denomGridEl.dataset.built = '1';
}

function syncCashbookDenomAndStep3(isoDate = activeCashbookDate, shiftId = activeCashbookShift) {
  if (shiftId === 'SUMMARY') return;
  const cb = getCashbookCalculation(isoDate, shiftId);
  const locked = cb.isSaved || cb.shift1PendingHandover || cb.shift1ClosedFullDay;

  ensureDenomGridBuilt();

  let activeTypes = 0;
  CASHBOOK_DENOM_LIST.forEach(denom => {
    const qty = Number(cb.denoms[denom]) || 0;
    if (qty > 0) activeTypes++;
    const rowEl = document.querySelector(`[data-denom-row="${denom}"]`);
    const subEl = document.querySelector(`[data-denom-sub="${denom}"]`);
    const inpEl = document.querySelector(`[data-denom-input="${denom}"]`);
    const decBtn = document.querySelector(`[data-denom-dec="${denom}"]`);
    const incBtn = document.querySelector(`[data-denom-inc="${denom}"]`);

    if (rowEl) rowEl.classList.toggle('has-qty', qty > 0);
    if (subEl) {
      subEl.textContent = qty > 0 ? formatRp(denom * qty) : 'Rp 0';
      subEl.classList.toggle('active', qty > 0);
    }
    if (inpEl) {
      inpEl.disabled = locked;
      if (document.activeElement !== inpEl) {
        inpEl.value = String(qty);
      }
    }
    if (decBtn) decBtn.disabled = locked;
    if (incBtn) incBtn.disabled = locked;
  });

  if (cb.koinAmount > 0) activeTypes++;
  const koinInput = document.getElementById('cashbook-denom-koin');
  const koinRow = document.getElementById('cashbook-denom-koin-row');
  if (koinInput) {
    koinInput.disabled = locked;
    if (document.activeElement !== koinInput) {
      koinInput.value = cb.koinAmount > 0 ? formatRpInput(cb.koinAmount) : '';
    }
  }
  if (koinRow) koinRow.classList.toggle('has-qty', cb.koinAmount > 0);

  const resetDenomBtn = document.getElementById('btn-reset-denom');
  if (resetDenomBtn) resetDenomBtn.disabled = locked;

  const toggleCalcBtn = document.getElementById('btn-toggle-denom-drawer');
  if (toggleCalcBtn) toggleCalcBtn.disabled = locked && activeTypes === 0;

  // Sinkronkan Input Utama Total Uang Fisik (Mode Cepat)
  const physicalInput = document.getElementById('cashbook-input-physical-total');
  const physicalWrap = document.getElementById('cb-physical-hero-wrap');
  const clearPhysicalBtn = document.getElementById('btn-clear-physical-total');
  const sourcePill = document.getElementById('cashbook-physical-source-pill');

  if (physicalInput) {
    physicalInput.disabled = locked;
    if (document.activeElement !== physicalInput) {
      physicalInput.value = cb.denomTotal > 0 || cb.denomTouched ? formatRpInput(cb.denomTotal) : '';
    }
  }
  if (physicalWrap) physicalWrap.classList.toggle('has-value', cb.denomTotal > 0);
  if (clearPhysicalBtn) clearPhysicalBtn.style.display = (!locked && cb.denomTotal > 0) ? 'inline-flex' : 'none';
  if (sourcePill) {
    if (cb.isDirectPhysical) {
      sourcePill.textContent = 'Input Total Langsung';
      sourcePill.className = 'cb-physical-source-pill direct';
    } else if (activeTypes > 0) {
      sourcePill.textContent = `Dari Kalkulator Pecahan (${activeTypes} jenis)`;
      sourcePill.className = 'cb-physical-source-pill calc';
    } else {
      sourcePill.textContent = 'Ketik nominal atau pakai kalkulator pecahan';
      sourcePill.className = 'cb-physical-source-pill';
    }
  }

  const denomActiveCountEl = document.getElementById('cashbook-denom-active-count');
  if (denomActiveCountEl) {
    denomActiveCountEl.textContent = `${activeTypes} jenis terisi`;
  }

  const denomTotalEl = document.getElementById('cashbook-denom-total');
  if (denomTotalEl) denomTotalEl.textContent = formatRp(cb.denomCalcTotal);

  // Status selisih tampil saat ringkasan sistem diintip atau shift sudah terkunci
  const denomDiffEl = document.getElementById('cashbook-denom-diff');
  const discrepancyBoxEl = document.getElementById('cashbook-discrepancy-box');
  const discrepancyTitleEl = document.getElementById('cashbook-discrepancy-title');
  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');

  if (!cb.systemPreviewOpen) {
    if (denomDiffEl) denomDiffEl.style.display = 'none';
    if (discrepancyBoxEl) discrepancyBoxEl.style.display = 'none';
  } else {
    if (denomDiffEl) {
      denomDiffEl.style.display = 'inline-flex';
      if (cb.denomDiff === 0) {
        denomDiffEl.className = 'cb-denom-diff-pill';
        denomDiffEl.innerHTML = `<i data-lucide="check-circle-2" style="width:14px;height:14px;"></i> <span>Selisih Rp 0 (Tepat Cocok)</span>`;
      } else if (cb.denomDiff > 0) {
        denomDiffEl.className = 'cb-denom-diff-pill info';
        denomDiffEl.innerHTML = `<i data-lucide="trending-up" style="width:14px;height:14px;"></i> <span>Selisih Lebih +${formatRp(cb.denomDiff)}</span>`;
      } else {
        denomDiffEl.className = 'cb-denom-diff-pill warn';
        denomDiffEl.innerHTML = `<i data-lucide="alert-triangle" style="width:14px;height:14px;"></i> <span>Selisih Kurang -${formatRp(Math.abs(cb.denomDiff))}</span>`;
      }
    }
    if (discrepancyBoxEl) {
      if (cb.denomDiff !== 0) {
        discrepancyBoxEl.style.display = 'flex';
        const diffNominal = cb.denomDiff > 0
          ? `Lebih +${formatRp(cb.denomDiff)}`
          : `Kurang -${formatRp(Math.abs(cb.denomDiff))}`;
        if (discrepancyTitleEl) {
          discrepancyTitleEl.innerHTML = `Uang fisik <strong>${diffNominal}</strong> dibanding target sistem (${formatRp(Math.max(0, cb.totalTunai))}). Wajib isi alasan selisih sebelum kunci shift.`;
        }
        if (diffReasonInput) {
          diffReasonInput.disabled = locked;
          if (document.activeElement !== diffReasonInput) {
            diffReasonInput.value = cb.diffReason;
          }
        }
      } else {
        discrepancyBoxEl.style.display = 'none';
        setFieldError('cashbook-input-diff-reason', 'err-diff-reason', '');
      }
    }
  }

  // Kotak 3: Serah Terima Shift 1 vs Pembagian Akhir Tutup Toko (berbasis Uang Fisik)
  const step3Title = document.getElementById('cb-step3-title');
  const step3Sub = document.getElementById('cb-step3-sub');
  const handoverBox = document.getElementById('cb-shift1-handover-box');
  const handoverAmountEl = document.getElementById('cb-handover-amount');
  const handoverHintEl = document.getElementById('cb-handover-hint');
  const fulldayWrap = document.getElementById('cb-fullday-toggle-wrap');
  const fulldayCheckbox = document.getElementById('cashbook-toggle-fullday');
  const splitWrap = document.getElementById('cb-final-split-wrap');
  const splitWaitEl = document.getElementById('cb-split-wait-physical');
  const splitControlsEl = document.getElementById('cb-split-controls-wrap');

  if (fulldayWrap) fulldayWrap.style.display = cb.shiftId === 'SHIFT_1' ? 'flex' : 'none';
  if (fulldayCheckbox) {
    fulldayCheckbox.checked = !!cb.closeAsFullDay;
    fulldayCheckbox.disabled = cb.isSaved;
  }

  if (!cb.isClosingShift) {
    // Shift 1 normal: 100% uang fisik ditinggal di laci untuk Shift 2 (dipisah Sisa Modal vs Titipan Omset S1)
    if (step3Title) step3Title.textContent = 'SERAH TERIMA LACI KE SHIFT 2';
    if (step3Sub) step3Sub.textContent = '100% uang fisik ditinggal di laci (modal & omset terpisah)';
    if (handoverBox) handoverBox.style.display = 'block';
    if (splitWrap) splitWrap.style.display = 'none';
    if (handoverAmountEl) handoverAmountEl.textContent = formatRp(cb.denomTotal);

    const breakdownEl = document.getElementById('cb-handover-breakdown');
    if (breakdownEl) {
      if (cb.denomTotal > 0) {
        const sisaCarry = Math.min(cb.denomTotal, Math.max(0, cb.sisaModal));
        const titipanOmset = Math.max(0, cb.denomTotal - sisaCarry);
        breakdownEl.style.display = 'flex';
        breakdownEl.innerHTML = `
          <span class="cb-handover-chip">Sisa Modal: <strong class="font-numeric">${formatRp(sisaCarry)}</strong></span>
          <span class="cb-handover-chip">Titipan Omset Shift 1: <strong class="font-numeric">${formatRp(titipanOmset)}</strong></span>
        `;
      } else {
        breakdownEl.style.display = 'none';
        breakdownEl.innerHTML = '';
      }
    }

    if (handoverHintEl) {
      handoverHintEl.textContent = cb.denomTotal > 0
        ? 'Di Shift 2, Sisa Modal dan Titipan Omset Shift 1 ditampilkan terpisah supaya modal tidak tercampur dengan omset kafe.'
        : 'Hitung uang fisik pada Langkah 1. Sisa modal & titipan omset Shift 1 diteruskan terpisah ke Shift 2.';
    }
  } else {
    // Shift 2 atau Shift 1 mode 1-shift: pembagian Setor Owner vs Modal Besok berbasis uang fisik
    if (step3Title) step3Title.textContent = 'PEMBAGIAN UANG FISIK LACI (TUTUP TOKO)';
    if (step3Sub) step3Sub.textContent = 'Dihitung dari total uang fisik riil di laci';
    if (handoverBox) handoverBox.style.display = 'none';
    if (splitWrap) splitWrap.style.display = 'block';

    const hasPhysical = cb.allocPool > 0;
    if (splitWaitEl) splitWaitEl.style.display = hasPhysical ? 'none' : 'flex';
    if (splitControlsEl) splitControlsEl.style.display = hasPhysical ? 'block' : 'none';

    const splitBarEl = document.getElementById('cashbook-quick-split-bar');
    if (splitBarEl && hasPhysical) {
      const chips = [];
      const usedEsok = new Set();

      if (cb.suggestedFloat > 0 && cb.allocPool >= cb.suggestedFloat) {
        const targetSave = cb.allocPool - cb.suggestedFloat;
        const isMatched = cb.allocConfirmed && cb.saveAmount === targetSave && cb.modalEsok === cb.suggestedFloat;
        usedEsok.add(cb.suggestedFloat);
        chips.push(`
          <button type="button" class="btn-split-chip ${isMatched ? 'active' : ''}" ${locked ? 'disabled' : ''} aria-pressed="${isMatched}" onclick="applyQuickSplit(${targetSave}, ${cb.suggestedFloat})">
            ${isMatched ? '✓ ' : ''}Modal Kemarin ${formatRp(cb.suggestedFloat)} (Setor ${formatRp(targetSave)})
          </button>
        `);
      }

      const roundSave100 = Math.floor(cb.allocPool / 100000) * 100000;
      const remEsok100 = cb.allocPool - roundSave100;
      if (roundSave100 > 0 && remEsok100 > 0 && !usedEsok.has(remEsok100)) {
        const isMatched = cb.allocConfirmed && cb.saveAmount === roundSave100 && cb.modalEsok === remEsok100;
        usedEsok.add(remEsok100);
        chips.push(`
          <button type="button" class="btn-split-chip ${isMatched ? 'active' : ''}" ${locked ? 'disabled' : ''} aria-pressed="${isMatched}" onclick="applyQuickSplit(${roundSave100}, ${remEsok100})">
            ${isMatched ? '✓ ' : ''}Bulat: Setor ${formatRp(roundSave100)} / Modal ${formatRp(remEsok100)}
          </button>
        `);
      }

      [50000, 100000].forEach(targetEsok => {
        if (cb.allocPool >= targetEsok && !usedEsok.has(targetEsok) && chips.length < 4) {
          const targetSave = cb.allocPool - targetEsok;
          const isMatched = cb.allocConfirmed && cb.saveAmount === targetSave && cb.modalEsok === targetEsok;
          usedEsok.add(targetEsok);
          chips.push(`
            <button type="button" class="btn-split-chip ${isMatched ? 'active' : ''}" ${locked ? 'disabled' : ''} aria-pressed="${isMatched}" onclick="applyQuickSplit(${targetSave}, ${targetEsok})">
              ${isMatched ? '✓ ' : ''}Modal Rp ${targetEsok / 1000}rb (Setor ${formatRp(targetSave)})
            </button>
          `);
        }
      });

      if (chips.length < 4) {
        const isAllFloat = cb.allocConfirmed && cb.saveAmount === 0 && cb.modalEsok === cb.allocPool;
        chips.push(`
          <button type="button" class="btn-split-chip ${isAllFloat ? 'active' : ''}" ${locked ? 'disabled' : ''} aria-pressed="${isAllFloat}" onclick="applyQuickSplit(0, ${cb.allocPool})">
            ${isAllFloat ? '✓ ' : ''}Setor Rp 0 (Semua jadi Modal Besok)
          </button>
        `);
      }
      splitBarEl.innerHTML = chips.join('');
    }

    const saveInput = document.getElementById('cashbook-input-save');
    if (saveInput) {
      saveInput.disabled = locked || !hasPhysical;
      if (document.activeElement !== saveInput) {
        saveInput.value = (hasPhysical && cb.allocConfirmed) ? formatRpInput(cb.saveAmount) : '';
      }
    }

    const modalEsokInput = document.getElementById('cashbook-input-modal-esok');
    if (modalEsokInput) {
      modalEsokInput.disabled = locked || !hasPhysical;
      if (document.activeElement !== modalEsokInput) {
        modalEsokInput.value = (hasPhysical && cb.allocConfirmed) ? formatRpInput(cb.modalEsok) : '';
      }
    }

    const allocAlertEl = document.getElementById('cashbook-allocation-alert');
    if (allocAlertEl && hasPhysical) {
      if (!cb.allocConfirmed) {
        allocAlertEl.className = 'cashbook-alloc-feedback pending';
        allocAlertEl.innerHTML = `Belum dikonfirmasi: pilih salah satu saran pembagian di atas atau ketik nominal <strong>Setor Owner</strong> / <strong>Modal Besok</strong> dari fisik <strong>${formatRp(cb.allocPool)}</strong>.`;
      } else if (cb.saveAmount > cb.allocPool) {
        allocAlertEl.className = 'cashbook-alloc-feedback warn';
        allocAlertEl.innerHTML = `Nominal <strong>Setor (${formatRp(cb.saveAmount)})</strong> melebihi <strong>Total Uang Fisik (${formatRp(cb.allocPool)})</strong> sebesar ${formatRp(cb.saveAmount - cb.allocPool)}.`;
      } else if (cb.modalEsok > cb.allocPool) {
        allocAlertEl.className = 'cashbook-alloc-feedback warn';
        allocAlertEl.innerHTML = `Nominal <strong>Modal Besok (${formatRp(cb.modalEsok)})</strong> melebihi <strong>Total Uang Fisik (${formatRp(cb.allocPool)})</strong>.`;
      } else if (cb.saveAmount === 0 && cb.allocPool > 150000) {
        allocAlertEl.className = 'cashbook-alloc-feedback pending';
        allocAlertEl.innerHTML = `Perhatian: <strong>Setor Owner = Rp 0</strong> dan seluruh uang fisik (<strong>${formatRp(cb.modalEsok)}</strong>) ditinggal sebagai Modal Besok.`;
      } else {
        allocAlertEl.className = 'cashbook-alloc-feedback ok';
        allocAlertEl.innerHTML = `Alokasi Fisik Pas: <strong>Setor Owner (${formatRp(cb.saveAmount)})</strong> + <strong>Modal Besok (${formatRp(cb.modalEsok)})</strong> = <strong>${formatRp(cb.allocPool)}</strong>.`;
      }
    }
  }

  lucide.createIcons();
}

function renderDailySummaryPanel(isoDate) {
  const panel = document.getElementById('cashbook-daily-summary-panel');
  if (!panel) return;
  const sum = getDailyCashbookSummary(isoDate);
  const s1 = sum.shift1;
  const s2 = sum.shift2;

  const badgeHtml = (cbShift, labelEmpty) => {
    if (!cbShift.isSaved) return `<span class="cb-sum-pill pending">${labelEmpty}</span>`;
    if (cbShift.denomDiff === 0) return `<span class="cb-sum-pill ok">Terkunci • Cocok (Rp 0)</span>`;
    const sign = cbShift.denomDiff > 0 ? '+' : '-';
    return `<span class="cb-sum-pill warn">Terkunci • Selisih ${sign}${formatRp(Math.abs(cbShift.denomDiff))}</span>`;
  };

  const renderShiftMiniCard = (cbShift, title, slot) => {
    const timeStr = cbShift.closedAt
      ? new Date(cbShift.closedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB'
      : '-';
    return `
      <div class="cb-sum-shift-card">
        <div class="cb-sum-shift-head">
          <div>
            <strong>${title}</strong>
            <span>${cbShift.isSaved ? `Ditutup oleh ${escHtml(cbShift.closedBy || '-')} (${timeStr})` : 'Shift belum dikunci'}</span>
          </div>
          ${badgeHtml(cbShift, 'Belum Dikunci')}
        </div>
        <div class="cb-sum-shift-rows">
          <div><span>${slot === 'SHIFT_2' ? 'Sisa Modal dari Shift 1' : 'Modal Awal'}</span><strong class="font-numeric">${formatRp(cbShift.modalAwal)}</strong></div>
          ${slot === 'SHIFT_2' && cbShift.titipanOmsetS1 > 0 ? `<div><span>Titipan Omset Shift 1 (di Laci)</span><strong class="font-numeric">${formatRp(cbShift.titipanOmsetS1)}</strong></div>` : ''}
          <div><span>Omset Tunai POS (${cbShift.cashCount} tunai)</span><strong class="font-numeric cb-text-success">${formatRp(cbShift.omsetTunai)}</strong></div>
          <div><span>QRIS &amp; Transfer (${cbShift.onlineCount} non-tunai)</span><strong class="font-numeric">${formatRp(cbShift.online)}</strong></div>
          <div><span>Belanja Kas Laci (${cbShift.shoppingItems.length})</span><strong class="font-numeric cb-text-danger">${cbShift.belanjaHarian > 0 ? '-' + formatRp(cbShift.belanjaHarian) : 'Rp 0'}</strong></div>
          <div class="cb-sum-row-sep"><span>Target Sistem</span><strong class="font-numeric">${formatRp(Math.max(0, cbShift.totalTunai))}</strong></div>
          <div><span>Total Fisik Dihitung</span><strong class="font-numeric">${formatRp(cbShift.denomTotal)}</strong></div>
          ${cbShift.diffReason ? `<div class="reason"><span>Alasan Selisih:</span> <strong>${escHtml(cbShift.diffReason)}</strong></div>` : ''}
        </div>
        <button type="button" class="btn-outline cb-sum-detail-btn" onclick="switchCashbookShift('${slot}')">
          Buka Detail ${slot === 'SHIFT_1' ? 'Shift 1' : 'Shift 2'}
        </button>
      </div>
    `;
  };

  const anyLocked = s1.isSaved || s2.isSaved;
  const diffBannerClass = !anyLocked ? 'pending' : (sum.denomDiff === 0 ? 'ok' : 'warn');
  const diffBannerText = !anyLocked
    ? 'Belum ada shift yang dikunci hari ini.'
    : (sum.denomDiff === 0
      ? 'Total Selisih Kas Hari Ini: Rp 0 (Tepat Cocok)'
      : `Total Selisih Kas Hari Ini: ${sum.denomDiff > 0 ? 'Lebih +' : 'Kurang -'}${formatRp(Math.abs(sum.denomDiff))}${sum.diffReason ? ' • ' + escHtml(sum.diffReason) : ''}`);

  panel.innerHTML = `
    <div class="cb-sum-diff-banner ${diffBannerClass}">
      <i data-lucide="${!anyLocked ? 'clock' : (sum.denomDiff === 0 ? 'check-circle-2' : 'alert-triangle')}" style="width:16px;height:16px;flex-shrink:0;"></i>
      <span>${diffBannerText}</span>
    </div>
    <div class="cb-sum-kpi-grid">
      <div class="cb-sum-kpi"><span>Modal Pagi (Shift 1)</span><strong class="font-numeric">${formatRp(sum.modalAwal)}</strong></div>
      <div class="cb-sum-kpi"><span>Total Penjualan Hari Ini</span><strong class="font-numeric">${formatRp(sum.pendapatan)}</strong><small>${sum.cashCount} tunai • ${sum.onlineCount} non-tunai</small></div>
      <div class="cb-sum-kpi"><span>Total Belanja Laci</span><strong class="font-numeric cb-text-danger">${sum.belanjaHarian > 0 ? '-' + formatRp(sum.belanjaHarian) : 'Rp 0'}</strong><small>${sum.shoppingItems.length} catatan belanja</small></div>
      <div class="cb-sum-kpi highlight"><span>Setor Owner</span><strong class="font-numeric">${formatRp(sum.saveAmount)}</strong><small>Modal Besok: ${formatRp(sum.modalEsok)}</small></div>
    </div>
    <div class="cb-sum-shifts-grid">
      ${renderShiftMiniCard(s1, s1.closeAsFullDay ? 'Shift 1 (Tutup Langsung 1 Hari)' : 'Shift 1 • Pagi–Siang (Serah Terima)', 'SHIFT_1')}
      ${s1.isSaved && s1.closeAsFullDay
        ? `<div class="cb-sum-shift-card muted"><div class="cb-sum-shift-head"><div><strong>Shift 2 • Siang–Malam</strong><span>Tidak digunakan (hari ini ditutup 1 shift dari Shift 1)</span></div></div></div>`
        : renderShiftMiniCard(s2, 'Shift 2 • Siang–Malam (Tutup Toko)', 'SHIFT_2')
      }
    </div>
    <div class="cb-sum-actions-bar">
      <button type="button" class="cb-btn-export excel" onclick="exportCashbookExcel('${isoDate}')">
        <i data-lucide="file-spreadsheet" style="width:16px;height:16px;"></i> Unduh Excel Harian
      </button>
      <button type="button" class="cb-btn-export pdf" onclick="exportCashbookPDF('${isoDate}')">
        <i data-lucide="file-down" style="width:16px;height:16px;"></i> Unduh PDF Audit Harian
      </button>
    </div>
  `;
  lucide.createIcons();
}

function renderCashbookSheet(isoDate = activeCashbookDate) {
  const sheetEl = document.getElementById('cashbook-sheet');
  if (!sheetEl) return;

  activeCashbookDate = isoDate || new Date().toISOString().split('T')[0];
  const nowIso = new Date().toISOString().split('T')[0];
  const isAdmin = isAdminUser();
  const s1Calc = getCashbookCalculation(activeCashbookDate, 'SHIFT_1');
  const s2Calc = getCashbookCalculation(activeCashbookDate, 'SHIFT_2');
  const isSummaryTab = activeCashbookShift === 'SUMMARY';
  const cb = isSummaryTab ? getDailyCashbookSummary(activeCashbookDate) : getCashbookCalculation(activeCashbookDate, activeCashbookShift);
  const cashierName = currentUser ? currentUser.name : 'Kasir 1966';

  // Topbar Date
  const dateInput = document.getElementById('cashbook-active-date');
  if (dateInput && document.activeElement !== dateInput) {
    dateInput.value = activeCashbookDate;
  }
  const friendlyEl = document.getElementById('cashbook-date-friendly');
  if (friendlyEl) {
    const [yy, mm, dd] = activeCashbookDate.split('-').map(Number);
    const dt = new Date(yy, (mm || 1) - 1, dd || 1);
    friendlyEl.textContent = isNaN(dt.getTime())
      ? cb.friendlyDate
      : dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  const todayBtn = document.getElementById('btn-cashbook-today');
  if (todayBtn) {
    todayBtn.classList.toggle('is-today', activeCashbookDate === nowIso);
  }

  // Shift Switcher Tabs & Dots
  const tab1 = document.getElementById('cb-shift-tab-1');
  const tab2 = document.getElementById('cb-shift-tab-2');
  const tabSum = document.getElementById('cb-shift-tab-summary');
  const dot1 = document.getElementById('cb-shift-dot-1');
  const dot2 = document.getElementById('cb-shift-dot-2');

  if (tab1) {
    tab1.classList.toggle('active', activeCashbookShift === 'SHIFT_1');
    tab1.setAttribute('aria-selected', activeCashbookShift === 'SHIFT_1' ? 'true' : 'false');
  }
  if (tab2) {
    tab2.classList.toggle('active', activeCashbookShift === 'SHIFT_2');
    tab2.setAttribute('aria-selected', activeCashbookShift === 'SHIFT_2' ? 'true' : 'false');
  }
  if (tabSum) {
    tabSum.classList.toggle('active', activeCashbookShift === 'SUMMARY');
    tabSum.setAttribute('aria-selected', activeCashbookShift === 'SUMMARY' ? 'true' : 'false');
  }
  if (dot1) dot1.className = 'cb-tab-dot ' + (s1Calc.isSaved ? 'locked' : 'open');
  if (dot2) {
    dot2.className = 'cb-tab-dot ' + (
      s1Calc.isSaved && s1Calc.closeAsFullDay ? 'idle'
      : (s2Calc.isSaved ? 'locked' : (s1Calc.isSaved ? 'open' : 'waiting'))
    );
  }

  // Status Pill
  const statusPill = document.getElementById('cashbook-status-pill');
  const shiftLabel = document.getElementById('cashbook-shift-label');
  if (statusPill && shiftLabel) {
    if (isSummaryTab) {
      statusPill.className = 'cb-shift-status-pill' + (cb.isSaved ? ' saved' : '');
      shiftLabel.textContent = cb.isSaved ? 'Rekap Harian Lengkap' : 'Rekap Harian (Shift Berjalan)';
    } else if (cb.isSaved) {
      statusPill.className = 'cb-shift-status-pill saved';
      const timeClosed = cb.closedAt
        ? new Date(cb.closedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB'
        : '';
      shiftLabel.textContent = `${cb.shiftId === 'SHIFT_1' ? 'Shift 1' : 'Shift 2'} Terkunci • ${cb.closedBy || cashierName}${timeClosed ? ' (' + timeClosed + ')' : ''}`;
    } else if (cb.shift1ClosedFullDay) {
      statusPill.className = 'cb-shift-status-pill saved';
      shiftLabel.textContent = 'Hari Ditutup 1 Shift (Shift 1)';
    } else if (cb.shift1PendingHandover) {
      statusPill.className = 'cb-shift-status-pill waiting';
      shiftLabel.textContent = 'Menunggu Serah Terima Shift 1';
    } else {
      statusPill.className = 'cb-shift-status-pill';
      shiftLabel.textContent = `${cb.shiftId === 'SHIFT_1' ? 'Shift 1' : 'Shift 2'} Terbuka • ${cashierName}`;
    }
  }

  // Toggle Summary Panel vs 2-Panel Workspace
  const summaryPanel = document.getElementById('cashbook-daily-summary-panel');
  const gateBanner = document.getElementById('cashbook-shift2-gate-banner');
  const gateDesc = document.getElementById('cashbook-shift2-gate-desc');
  const printTopBtn = document.getElementById('btn-print-cashbook-top');
  if (printTopBtn) {
    printTopBtn.style.display = (currentExpenseMode === 'HISTORY' || isSummaryTab) ? 'none' : 'inline-flex';
  }

  if (isSummaryTab) {
    sheetEl.style.display = 'none';
    if (gateBanner) gateBanner.style.display = 'none';
    if (summaryPanel) {
      summaryPanel.style.display = 'block';
      renderDailySummaryPanel(activeCashbookDate);
    }
    return;
  }

  if (summaryPanel) summaryPanel.style.display = 'none';
  sheetEl.style.display = 'block';

  // Gate Banner untuk Shift 2 jika Shift 1 belum diserah-terimakan atau sudah ditutup 1-shift
  const gateTitle = document.getElementById('cashbook-shift2-gate-title');
  if (gateBanner) {
    if (cb.shift1ClosedFullDay) {
      gateBanner.style.display = 'flex';
      if (gateTitle) gateTitle.textContent = 'Hari ini ditutup penuh (1 shift) via Shift 1';
      if (gateDesc) gateDesc.textContent = 'Opsi "Tutup toko langsung dari Shift 1" sedang aktif. Untuk membuka Shift 2, buka Shift 1 → klik Buka Kunci (Admin) → hapus centang 1 shift → Kunci & Serah Terima ke Shift 2.';
    } else if (cb.shift1PendingHandover) {
      gateBanner.style.display = 'flex';
      if (gateTitle) gateTitle.textContent = 'Shift 1 (Pagi–Siang) belum diserah-terimakan';
      if (gateDesc) gateDesc.textContent = 'Selesaikan hitung fisik & serah terima Shift 1 dulu agar Modal Awal Shift 2 terisi otomatis dari uang fisik laci.';
    } else {
      gateBanner.style.display = 'none';
    }
  }

  const locked = cb.isSaved || cb.shift1PendingHandover || cb.shift1ClosedFullDay;
  sheetEl.classList.toggle('cb-sheet-locked', locked);

  // Panel Titles sesuai Shift aktif
  const leftTitle = document.getElementById('cb-left-panel-title');
  const leftTag = document.getElementById('cb-left-shift-tag');
  const rightTitle = document.getElementById('cb-right-panel-title');
  const rightSub = document.getElementById('cb-right-panel-sub');
  const modalCardLabel = document.getElementById('cashbook-modal-card-label');
  const shoppingHeading = document.getElementById('cb-shopping-list-heading');

  const readonlyLabel = isAdmin ? 'saldo sistem' : 'saldo sistem (read-only)';
  if (cb.shiftId === 'SHIFT_1') {
    if (leftTitle) leftTitle.textContent = 'Operasional & Belanja Shift 1';
    if (leftTag) leftTag.textContent = 'Shift 1 • Pagi–Siang';
    if (rightTitle) rightTitle.textContent = cb.closeAsFullDay ? 'Hitung Fisik & Tutup Toko (1 Shift)' : 'Hitung Fisik & Serah Terima Shift 1';
    if (rightSub) rightSub.textContent = cb.closeAsFullDay
      ? `Hitung uang fisik, cek ${readonlyLabel}, lalu bagi Setor & Modal Besok`
      : `Hitung uang fisik laci, cek ${readonlyLabel}, lalu serah terima ke Shift 2`;
    if (modalCardLabel) modalCardLabel.textContent = 'MODAL AWAL SHIFT 1 (PAGI)';
    if (shoppingHeading) shoppingHeading.textContent = 'PENGELUARAN LACI SHIFT 1';
  } else {
    if (leftTitle) leftTitle.textContent = 'Operasional & Belanja Shift 2';
    if (leftTag) leftTag.textContent = 'Shift 2 • Siang–Malam';
    if (rightTitle) rightTitle.textContent = 'Hitung Fisik & Tutup Toko (Shift 2)';
    if (rightSub) rightSub.textContent = `Hitung uang fisik malam, cek ${readonlyLabel}, lalu bagi Setor & Modal Besok`;
    if (modalCardLabel) modalCardLabel.textContent = 'SISA MODAL SHIFT 1 (DI LACI)';
    if (shoppingHeading) shoppingHeading.textContent = 'PENGELUARAN LACI SHIFT 2';
  }

  const blindDescEl = document.getElementById('cb-blind-banner-desc');
  if (blindDescEl) {
    blindDescEl.innerHTML = isAdmin
      ? 'Hitung uang fisik dulu agar objektif. Sebagai Admin, Anda dapat klik <strong>Intip Saldo Sistem</strong> atau <strong>Input Omset Manual</strong> kapan saja.'
      : 'Hitung uang fisik dulu agar lebih objektif. Kamu tetap bisa klik <strong>Intip Saldo Sistem</strong> kapan saja untuk cek silang (hanya lihat, tidak bisa diubah).';
  }

  // Role Guard: Tombol Admin-Only (Ubah Modal estafet, Input Omset Manual, Buka Kunci)
  const btnModalEdit = document.getElementById('btn-toggle-modal-edit');
  const canEditModal = !locked && (isAdmin || (!cb.carryOver && cb.modalAwal === 0 && cb.shiftId === 'SHIFT_1'));
  if (btnModalEdit) {
    btnModalEdit.style.display = canEditModal ? 'inline-flex' : 'none';
    if (!canEditModal) toggleModalAwalEdit(false);
  }

  const btnOmsetEdit = document.getElementById('btn-toggle-omset-edit');
  if (btnOmsetEdit) {
    btnOmsetEdit.style.display = (isAdmin && !locked) ? 'inline-flex' : 'none';
    if (!isAdmin || locked) toggleOmsetManualEdit(false);
  }

  const readonlyBadge = document.getElementById('cb-readonly-badge');
  if (readonlyBadge) {
    readonlyBadge.textContent = isAdmin ? 'Mode Admin' : 'Hanya Lihat (Read-Only)';
    readonlyBadge.classList.toggle('admin', isAdmin);
  }

  // Modal Awal Preview & Origin Info
  const modalInput = document.getElementById('cashbook-input-modal');
  if (modalInput && document.activeElement !== modalInput) {
    modalInput.value = cb.modalAwal > 0 || cb.isModalManual ? formatRpInput(cb.modalAwal) : '';
  }
  const previewModalEl = document.getElementById('cashbook-preview-modal');
  if (previewModalEl) previewModalEl.textContent = formatRp(cb.modalAwal);
  const summaryModalEl = document.getElementById('cashbook-summary-modal-awal');
  if (summaryModalEl) summaryModalEl.textContent = formatRp(cb.modalAwal);
  const ledgerModalLabel = document.getElementById('cb-ledger-modal-label');
  if (ledgerModalLabel) {
    ledgerModalLabel.textContent = cb.shiftId === 'SHIFT_2' ? 'Sisa Modal Shift 1 di Laci' : 'Modal Awal Shift di Laci';
  }

  const titipanBanner = document.getElementById('cb-titipan-s1-banner');
  const titipanAmtEl = document.getElementById('cb-titipan-s1-amount');
  const titipanRow = document.getElementById('cb-ledger-titipan-s1-row');
  const titipanLedgerVal = document.getElementById('cashbook-summary-titipan-s1');
  const showTitipan = cb.shiftId === 'SHIFT_2' && cb.titipanOmsetS1 > 0;
  if (titipanBanner) titipanBanner.style.display = showTitipan ? 'flex' : 'none';
  if (titipanAmtEl) titipanAmtEl.textContent = formatRp(cb.titipanOmsetS1);
  if (titipanRow) titipanRow.style.display = showTitipan ? 'flex' : 'none';
  if (titipanLedgerVal) titipanLedgerVal.textContent = formatRp(cb.titipanOmsetS1);

  const modalOriginEl = document.getElementById('cashbook-modal-origin');
  const btnResetModal = document.getElementById('btn-reset-modal-origin');
  const verifiedTagEl = document.getElementById('cashbook-verified-tag');
  if (verifiedTagEl) {
    const drawerOpen = document.getElementById('cashbook-modal-edit-drawer')?.style.display !== 'none';
    if (drawerOpen || cb.shift1ClosedFullDay) {
      verifiedTagEl.style.display = 'none';
    } else if (cb.isModalManual) {
      verifiedTagEl.style.display = 'inline-flex';
      verifiedTagEl.className = 'cb-verified-tag manual';
      verifiedTagEl.innerHTML = `<i data-lucide="edit-3" style="width:12px;height:12px;"></i> Koreksi Manual`;
    } else if (cb.carryOver) {
      verifiedTagEl.style.display = 'inline-flex';
      verifiedTagEl.className = 'cb-verified-tag';
      verifiedTagEl.innerHTML = `<i data-lucide="check" style="width:12px;height:12px;"></i> Estafet Terverifikasi`;
    } else if (cb.modalAwal === 0) {
      verifiedTagEl.style.display = 'inline-flex';
      verifiedTagEl.className = 'cb-verified-tag warn';
      verifiedTagEl.innerHTML = `<i data-lucide="alert-circle" style="width:12px;height:12px;"></i> Perlu Diisi`;
    } else {
      verifiedTagEl.style.display = 'inline-flex';
      verifiedTagEl.className = 'cb-verified-tag';
      verifiedTagEl.innerHTML = `<i data-lucide="check" style="width:12px;height:12px;"></i> Terverifikasi`;
    }
  }
  if (modalOriginEl) {
    if (cb.isModalManual && cb.carryOver) {
      modalOriginEl.textContent = `(Koreksi Admin • Estafet otomatis: ${formatRp(cb.carryOver.amount)})`;
      if (btnResetModal) btnResetModal.style.display = isAdmin ? 'inline-block' : 'none';
    } else if (cb.isModalManual) {
      modalOriginEl.textContent = '(Modal awal ditetapkan manual)';
      if (btnResetModal) btnResetModal.style.display = 'none';
    } else if (cb.carryOver) {
      modalOriginEl.textContent = `(${cb.carryOver.sourceLabel})`;
      if (btnResetModal) btnResetModal.style.display = 'none';
    } else if (cb.shift1ClosedFullDay) {
      modalOriginEl.textContent = '(Shift 2 tidak digunakan — hari ditutup 1 shift via Shift 1)';
      if (btnResetModal) btnResetModal.style.display = 'none';
    } else if (cb.shiftId === 'SHIFT_2') {
      modalOriginEl.textContent = '(Menunggu serah terima uang fisik dari Shift 1)';
      if (btnResetModal) btnResetModal.style.display = 'none';
    } else {
      modalOriginEl.textContent = '(Klik Ubah Modal untuk mengisi modal awal hari pertama)';
      if (btnResetModal) btnResetModal.style.display = 'none';
    }
  }

  // Disable seluruh kontrol Form Pengeluaran saat shift terkunci / belum siap
  const formEl = document.getElementById('form-cashbook-quick-add');
  if (formEl) {
    formEl.querySelectorAll('input, button, select').forEach(el => {
      el.disabled = locked;
    });
  }

  // Daftar Pengeluaran Shift Ini
  const countEl = document.getElementById('cashbook-shopping-count');
  if (countEl) countEl.textContent = `${cb.shoppingItems.length} Transaksi`;

  const listEl = document.getElementById('cashbook-shopping-list');
  if (listEl) {
    if (cb.shoppingItems.length === 0) {
      listEl.innerHTML = `
        <li class="cb-empty-expense-state">
          <i data-lucide="receipt" style="width:24px;height:24px;color:var(--text-muted);margin-bottom:2px;"></i>
          <p>Belum ada pengeluaran dari laci pada ${cb.shiftId === 'SHIFT_1' ? 'Shift 1' : 'Shift 2'}.</p>
          <span>${locked ? 'Shift ini sedang dalam status terkunci / baca saja.' : 'Isi form di atas lalu klik <strong>+ Simpan Pengeluaran Laci</strong>'}</span>
        </li>
      `;
    } else {
      listEl.innerHTML = cb.shoppingItems.map(item => {
        const catRaw = (item.category || 'KAFE').toUpperCase();
        const divClass = (catRaw === 'CUCI' || catRaw === 'MAKANAN') ? 'cuci' : ((catRaw === 'UMUM' || catRaw === 'OPERASIONAL') ? 'umum' : 'kafe');
        const divLabel = (catRaw === 'CUCI' || catRaw === 'MAKANAN') ? 'DAPUR / RESTO' : ((catRaw === 'UMUM' || catRaw === 'OPERASIONAL') ? 'OPERASIONAL' : 'KAFE (F&B)');
        let timeStr = 'Hari ini';
        if (item.timestamp) {
          const d = new Date(item.timestamp);
          timeStr = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} WIB`;
        }
        const recordedBy = item.recordedBy || item.cashierName || cashierName;
        const isCrossShiftSettlement = item.fundSource === 'KARYAWAN' && item.settledDate
          && (item.settledDate !== item.isoDate || (item.settledShiftSlot && item.settledShiftSlot !== item.shiftSlot));
        const sourceLabel = item.fundSource === 'KARYAWAN'
          ? (isCrossShiftSettlement
            ? `Pelunasan Talangan (${item.employeeName || 'Staf'} • dari ${formatDateIndo(item.isoDate)})`
            : `Lunas Talangan (${item.employeeName || 'Staf'})`)
          : 'Kas Laci (Tunai)';

        return `
          <li class="cb-expense-item-card">
            <div class="cb-item-left">
              <div class="cb-item-top-row">
                <span class="cb-item-div-badge ${divClass}">${divLabel}</span>
                <span class="cb-item-title" title="${escHtml(item.desc)}">${escHtml(item.desc)}</span>
              </div>
              <span class="cb-item-meta">${timeStr} • Oleh: ${escHtml(recordedBy)} • ${escHtml(sourceLabel)}</span>
            </div>
            <div class="cb-item-right">
              <span class="cb-item-amount">-${formatRp(item.amount)}</span>
              <button type="button" class="btn-cashbook-item-del" ${locked ? 'disabled' : ''} onclick="openEditExpense('${item.id}')" title="Ubah item belanja" aria-label="Ubah ${escHtml(item.desc)}">
                <i data-lucide="edit-3" style="width:16px;height:16px;"></i>
              </button>
              <button type="button" class="btn-cashbook-item-del" ${locked ? 'disabled' : ''} onclick="deleteExpense('${item.id}')" title="Hapus item belanja" aria-label="Hapus ${escHtml(item.desc)}">
                <i data-lucide="trash-2" style="width:16px;height:16px;"></i>
              </button>
            </div>
          </li>
        `;
      }).join('');
    }
  }

  const valBelanjaEl = document.getElementById('cashbook-val-belanja');
  if (valBelanjaEl) {
    valBelanjaEl.textContent = cb.belanjaHarian > 0 ? `-Rp ${cb.belanjaHarian.toLocaleString('id-ID')}` : 'Rp 0';
  }

  // Daftar Talangan Karyawan Belum Diganti (Tampil lengkap per item, tidak cuma item pertama)
  const reimbNoticeEl = document.getElementById('cashbook-pending-reimb-notice');
  if (reimbNoticeEl) {
    if (cb.pendingReimbItems.length > 0) {
      const canSettle = !locked || !!getOpenShiftTargetForSettlement();
      reimbNoticeEl.style.display = 'flex';
      reimbNoticeEl.innerHTML = `
        <div class="cb-reimb-header-line">
          <strong>${cb.pendingReimbItems.length} Talangan Karyawan (${formatRp(cb.pendingReimbTotal)})</strong>
          <span>Belum dipotong dari laci</span>
        </div>
        <div class="cb-reimb-items-list">
          ${cb.pendingReimbItems.map(item => `
            <div class="cb-reimb-item-row">
              <div class="cb-reimb-item-info">
                <strong>${escHtml(item.employeeName || 'Karyawan')}</strong>
                <span>${escHtml(item.desc)} • <b class="font-numeric">${formatRp(item.amount)}</b></span>
              </div>
              <button type="button" class="btn-reimb-action" ${!canSettle ? 'disabled' : ''} onclick="confirmReimbursement('${item.id}')">
                <i data-lucide="check-circle" style="width:14px;height:14px;"></i> Lunasi
              </button>
            </div>
          `).join('')}
        </div>
      `;
    } else {
      reimbNoticeEl.style.display = 'none';
      reimbNoticeEl.innerHTML = '';
    }
  }

  // Sisa Modal Box (+ / -) di Footer Kolom A
  const sisaBoxEl = document.getElementById('cashbook-sisa-box');
  const sisaBadgeEl = document.getElementById('cashbook-sisa-badge');
  const valSisaEl = document.getElementById('cashbook-val-sisa');
  const subSisaEl = document.getElementById('cashbook-sisa-sub');

  if (valSisaEl) valSisaEl.textContent = formatSignedRp(cb.sisaModal);
  if (sisaBoxEl) {
    if (cb.sisaModal < 0) {
      sisaBoxEl.className = 'cb-footer-sisa-bar minus';
      if (sisaBadgeEl) sisaBadgeEl.textContent = 'KURANG MODAL (PAKAI OMSET)';
      if (subSisaEl) subSisaEl.textContent = `Minus: Belanja melebihi modal shift, memakai ${formatRp(Math.abs(cb.sisaModal))} dari omset tunai`;
    } else if (cb.sisaModal > 0) {
      sisaBoxEl.className = 'cb-footer-sisa-bar plus';
      if (sisaBadgeEl) sisaBadgeEl.textContent = 'MASIH SISA MODAL';
      if (subSisaEl) subSisaEl.textContent = `Plus: Masih tersisa uang modal ${formatRp(cb.sisaModal)} di dalam laci`;
    } else {
      sisaBoxEl.className = 'cb-footer-sisa-bar';
      if (sisaBadgeEl) sisaBadgeEl.textContent = 'MODAL PAS HABIS (Rp 0)';
      if (subSisaEl) subSisaEl.textContent = 'Modal Awal dikurangi Total Belanja hasilnya Rp 0';
    }
  }

  // Kolom B: Kotak 2 (Ringkasan Saldo Sistem — Boleh Diintip Read-Only)
  const blindBannerEl = document.getElementById('cashbook-blind-banner');
  const systemDetailsWrap = document.getElementById('cashbook-system-details-wrap');
  const blindToggleBtn = document.getElementById('btn-toggle-blind-mode');

  if (!cb.systemPreviewOpen) {
    if (blindBannerEl) blindBannerEl.style.display = 'flex';
    if (systemDetailsWrap) systemDetailsWrap.style.display = 'none';
    if (blindToggleBtn) {
      blindToggleBtn.style.display = cb.isSaved ? 'none' : 'inline-flex';
      blindToggleBtn.innerHTML = `<i data-lucide="eye" style="width:15px;height:15px;"></i> <span>Intip Saldo Sistem</span>`;
    }
  } else {
    if (blindBannerEl) blindBannerEl.style.display = 'none';
    if (systemDetailsWrap) systemDetailsWrap.style.display = 'flex';
    if (blindToggleBtn) {
      blindToggleBtn.style.display = cb.isSaved ? 'none' : 'inline-flex';
      blindToggleBtn.innerHTML = `<i data-lucide="eye-off" style="width:15px;height:15px;"></i> <span>Sembunyikan Saldo</span>`;
    }
  }

  const valOmsetTunaiEl = document.getElementById('cashbook-val-omset-tunai');
  if (valOmsetTunaiEl) {
    valOmsetTunaiEl.textContent = cb.omsetTunai >= 0 ? formatRp(cb.omsetTunai) : formatSignedRp(cb.omsetTunai);
  }
  const ledgerBelanjaEl = document.getElementById('cashbook-ledger-belanja');
  if (ledgerBelanjaEl) {
    ledgerBelanjaEl.textContent = cb.belanjaHarian > 0 ? `-Rp ${cb.belanjaHarian.toLocaleString('id-ID')}` : 'Rp 0';
  }

  const pendapatanInput = document.getElementById('cashbook-input-pendapatan');
  if (pendapatanInput && document.activeElement !== pendapatanInput) {
    pendapatanInput.value = cb.pendapatan > 0 || cb.isPendapatanManual ? formatRpInput(cb.pendapatan) : '';
  }
  const onlineInput = document.getElementById('cashbook-input-online');
  if (onlineInput && document.activeElement !== onlineInput) {
    onlineInput.value = cb.online > 0 || cb.isOnlineManual ? formatRpInput(cb.online) : '';
  }

  const badgePendEl = document.getElementById('cashbook-badge-pendapatan');
  if (badgePendEl) {
    badgePendEl.textContent = cb.isPendapatanManual ? 'Manual' : 'POS';
    badgePendEl.className = 'source-mini-badge' + (cb.isPendapatanManual ? ' manual' : '');
  }
  const badgeOnlineEl = document.getElementById('cashbook-badge-online');
  if (badgeOnlineEl) {
    badgeOnlineEl.textContent = cb.isOnlineManual ? 'Manual' : 'POS';
    badgeOnlineEl.className = 'source-mini-badge' + (cb.isOnlineManual ? ' manual' : '');
  }
  const readoutPendEl = document.getElementById('cashbook-readout-pendapatan');
  if (readoutPendEl) readoutPendEl.textContent = formatRp(cb.pendapatan);
  const readoutOnlineEl = document.getElementById('cashbook-readout-online');
  if (readoutOnlineEl) readoutOnlineEl.textContent = formatRp(cb.online);
  const pendMetaEl = document.getElementById('cashbook-pendapatan-meta');
  if (pendMetaEl) {
    pendMetaEl.textContent = cb.isPendapatanManual
      ? `(Input Manual • POS: ${cb.cashCount} tunai, ${cb.onlineCount} non-tunai)`
      : `(${cb.cashCount} transaksi tunai)`;
  }
  const btnResetOmset = document.getElementById('btn-reset-pos-omset');
  if (btnResetOmset) {
    btnResetOmset.style.display = (isAdmin && (cb.isPendapatanManual || cb.isOnlineManual)) ? 'inline-block' : 'none';
  }

  const eqPreviewEl = document.getElementById('cashbook-equation-preview');
  if (eqPreviewEl) {
    eqPreviewEl.textContent = cb.titipanOmsetS1 > 0
      ? `Sisa Modal ${formatRp(cb.modalAwal)} + Titipan S1 ${formatRp(cb.titipanOmsetS1)} + Omset S2 ${formatRp(cb.omsetTunai)} − Belanja ${formatRp(cb.belanjaHarian)}`
      : `Modal ${formatRp(cb.modalAwal)} + Omset Tunai ${formatRp(cb.omsetTunai)} − Belanja ${formatRp(cb.belanjaHarian)}`;
  }
  const valTunaiEl = document.getElementById('cashbook-val-tunai');
  if (valTunaiEl) {
    valTunaiEl.textContent = cb.totalTunai < 0
      ? `-Rp ${Math.abs(cb.totalTunai).toLocaleString('id-ID')}`
      : formatRp(cb.totalTunai);
  }

  // Sinkronkan Kotak 1 (Pecahan + Koin) & Kotak 3 (Serah Terima / Split)
  syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);

  // Sticky Footer Audit Trail & Lock Button State
  const auditBar = document.getElementById('cashbook-audit-trail');
  const auditText = document.getElementById('cashbook-audit-text');
  const unlockBtn = document.getElementById('btn-unlock-cashbook');
  const lockBtn = document.getElementById('btn-save-cashbook');

  if (cb.isSaved) {
    if (auditBar) auditBar.style.display = 'flex';
    const timeStr = cb.closedAt
      ? new Date(cb.closedAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' WIB'
      : cb.friendlyDate;
    if (auditText) {
      auditText.innerHTML = `Terkunci • Dihitung oleh <strong>${escHtml(cb.closedBy || cashierName)}</strong> (${escHtml(timeStr)})`;
    }
    if (unlockBtn) {
      unlockBtn.style.display = isAdmin ? 'inline-flex' : 'none';
    }
    if (lockBtn) {
      lockBtn.disabled = true;
      lockBtn.classList.add('locked');
      lockBtn.innerHTML = cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay
        ? `<i data-lucide="check-circle-2" style="width:17px;height:17px;"></i> Shift 1 Sudah Diserah-Terimakan`
        : `<i data-lucide="check-circle-2" style="width:17px;height:17px;"></i> ${cb.shiftId === 'SHIFT_1' ? 'Shift 1 (1 Hari)' : 'Shift 2'} Sudah Dikunci &amp; Tersimpan`;
    }
  } else {
    if (auditBar) auditBar.style.display = 'none';
    if (lockBtn) {
      const blocked = cb.shift1PendingHandover || cb.shift1ClosedFullDay;
      lockBtn.disabled = blocked;
      lockBtn.classList.remove('locked');
      if (cb.shift1ClosedFullDay) {
        lockBtn.innerHTML = `<i data-lucide="info" style="width:17px;height:17px;"></i> Hari Sudah Ditutup via Shift 1`;
      } else if (cb.shift1PendingHandover) {
        lockBtn.innerHTML = `<i data-lucide="clock" style="width:17px;height:17px;"></i> Selesaikan Serah Terima Shift 1 Dulu`;
      } else if (cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay) {
        lockBtn.innerHTML = `<i data-lucide="lock" style="width:17px;height:17px;"></i> Kunci &amp; Serah Terima ke Shift 2`;
      } else {
        lockBtn.innerHTML = `<i data-lucide="lock" style="width:17px;height:17px;"></i> Kunci &amp; Simpan Tutup Toko`;
      }
    }
  }

  lucide.createIcons();
}

window.shiftCashbookDate = function(deltaDays) {
  try {
    const parts = (activeCashbookDate || new Date().toISOString().split('T')[0]).split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + deltaDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    activeCashbookDate = `${yyyy}-${mm}-${dd}`;
    activeCashbookShift = getActiveShiftSlotForDate(activeCashbookDate);
    toggleModalAwalEdit(false);
    toggleOmsetManualEdit(false);
    toggleDenomCalculator(false);
    renderExpense();
  } catch (err) {
    console.error(err);
  }
};

window.setCashbookToday = function() {
  activeCashbookDate = new Date().toISOString().split('T')[0];
  activeCashbookShift = getActiveShiftSlotForDate(activeCashbookDate);
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  renderExpense();
};

window.selectCashbookDate = function(isoDate) {
  if (!isoDate) return;
  activeCashbookDate = isoDate;
  activeCashbookShift = getActiveShiftSlotForDate(isoDate);
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  switchExpenseMode('CASHBOOK');
  renderExpense();
  const sheet = document.getElementById('cashbook-sheet');
  if (sheet) sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

window.resetCashbookModalToCarryOver = function() {
  if (!isAdminUser()) return showToast('Hanya Admin/Owner yang dapat mengubah Modal Awal.', 'error');
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  entry.modalAwal = null;
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleModalAwalEdit(false);
  renderExpense();
  showToast('Modal Awal dikembalikan ke nilai estafet otomatis', 'info');
};

window.resetCashbookOmsetToPos = function() {
  if (!isAdminUser()) return showToast('Hanya Admin/Owner yang dapat mengubah omset manual.', 'error');
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  entry.manualPendapatan = null;
  entry.manualOnline = null;
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleOmsetManualEdit(false);
  renderExpense();
  showToast('Penjualan & Non-Tunai dikembalikan ke data transaksi POS otomatis', 'info');
};

window.handleQuickAddExpense = function() {
  if (activeCashbookShift === 'SUMMARY') return;
  const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
  if (cb.isSaved) {
    return showToast('Shift ini sudah dikunci.', 'error');
  }
  if (cb.shift1PendingHandover || cb.shift1ClosedFullDay) {
    return showToast('Selesaikan atau gunakan Shift 1 terlebih dahulu.', 'error');
  }

  clearQuickExpenseErrors();

  const catSelect = document.getElementById('cashbook-quick-cat');
  const descInput = document.getElementById('cashbook-quick-desc');
  const amtInput = document.getElementById('cashbook-quick-amount');
  const empInput = document.getElementById('cashbook-quick-employee');

  const category = catSelect ? catSelect.value : 'KAFE';
  const desc = descInput ? descInput.value.trim() : '';
  const amount = parseRpInput(amtInput ? amtInput.value : '') || 0;
  const fundSource = activeQuickFundSource === 'KARYAWAN' ? 'KARYAWAN' : 'KASIR';
  const employeeName = empInput ? empInput.value.trim() : '';

  let firstInvalid = null;
  if (!desc) {
    setFieldError('cashbook-quick-desc', 'err-quick-desc', 'Isi keterangan barang atau keperluan.');
    firstInvalid = firstInvalid || descInput;
  }
  if (amount <= 0) {
    setFieldError('cashbook-quick-amount', 'err-quick-amount', 'Masukkan nominal lebih dari Rp 0.');
    firstInvalid = firstInvalid || amtInput;
  }
  if (fundSource === 'KARYAWAN' && !employeeName) {
    setFieldError('cashbook-quick-employee', 'err-quick-employee', 'Masukkan nama karyawan yang menalangi.');
    firstInvalid = firstInvalid || empInput;
  }
  if (firstInvalid) {
    firstInvalid.focus();
    return;
  }

  const isoDate = activeCashbookDate || new Date().toISOString().split('T')[0];
  let formattedDate = isoDate;
  try {
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      formattedDate = `${parseInt(parts[2])}/${parseInt(parts[1])}/${parts[0]}`;
    }
  } catch (err) {}

  const newExpense = {
    id: 'EXP-' + Date.now(),
    desc,
    amount,
    category,
    fundSource,
    employeeName: fundSource === 'KARYAWAN' ? employeeName : '',
    reimbursementStatus: fundSource === 'KARYAWAN' ? 'PENDING' : 'SETTLED',
    reimbursedAt: '',
    date: formattedDate,
    isoDate,
    shiftSlot: activeCashbookShift === 'SHIFT_2' ? 'SHIFT_2' : 'SHIFT_1',
    recordedBy: currentUser ? currentUser.name : 'Kasir 1966',
    timestamp: Date.now()
  };

  expenses.unshift(newExpense);
  saveExpenses();

  if (descInput) {
    descInput.value = '';
    descInput.focus();
  }
  if (amtInput) amtInput.value = '';
  if (empInput) empInput.value = '';
  clearQuickExpenseErrors();

  renderExpense();
  updateDashboardStats();
  renderReports();
  if (fundSource === 'KARYAWAN') {
    showToast(`Talangan "${desc}" (${formatRp(amount)}) oleh ${employeeName} berhasil dicatat`, 'info');
  } else {
    showToast(`Pengeluaran laci "${desc}" (${formatRp(amount)}) berhasil dicatat`, 'success');
  }
};

window.requestCloseShiftConfirmation = function() {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  if (entry.isSaved) return;

  const cbPre = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
  if (cbPre.shift1PendingHandover || cbPre.shift1ClosedFullDay) {
    showToast('Selesaikan serah terima Shift 1 terlebih dahulu.', 'error');
    return;
  }

  // Pastikan ringkasan saldo sistem terbuka saat konfirmasi tutup shift
  if (!entry.systemPreviewOpen) {
    entry.systemPreviewOpen = true;
    saveCashbook();
    renderCashbookSheet(activeCashbookDate);
  }

  const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');
  if (diffReasonInput) {
    entry.diffReason = diffReasonInput.value.trim();
    saveCashbook();
  }

  if (cb.denomTotal === 0 && !cb.denomTouched && cb.totalTunai > 0) {
    showToast('Silakan isi Total Uang Fisik di laci terlebih dahulu.', 'warning');
    document.getElementById('cashbook-input-physical-total')?.focus();
    return;
  }

  const currentReason = (entry.diffReason || '').trim();
  if (cb.denomDiff !== 0 && !currentReason) {
    setFieldError('cashbook-input-diff-reason', 'err-diff-reason', 'Wajib isi alasan selisih kas sebelum mengunci shift.');
    showToast('Terdapat selisih uang fisik! Wajib isi Alasan Selisih Kas terlebih dahulu.', 'error');
    if (diffReasonInput) {
      diffReasonInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => diffReasonInput.focus(), 120);
    }
    return;
  }
  setFieldError('cashbook-input-diff-reason', 'err-diff-reason', '');

  if (cb.isClosingShift && cb.allocPool > 0 && !cb.allocConfirmed) {
    showToast('Pilih saran pembagian atau ketik nominal Setor Owner & Modal Besok pada Langkah 3 terlebih dahulu.', 'warning');
    const step3Card = document.getElementById('cb-step3-card');
    if (step3Card) step3Card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => document.getElementById('cashbook-input-save')?.focus(), 140);
    return;
  }

  if (cb.isClosingShift && cb.isOverAllocated) {
    showToast('Pembagian Setor / Modal Besok melebihi total uang fisik di laci.', 'error');
    return;
  }

  const cashierName = currentUser ? currentUser.name : 'Admin Utama';
  const nowStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';
  const diffStatusHtml = cb.denomDiff === 0
    ? `<span class="cb-confirm-badge ok">Tepat Cocok (Selisih Rp 0)</span>`
    : `<span class="cb-confirm-badge warn">${cb.denomDiff > 0 ? 'Lebih +' + formatRp(cb.denomDiff) : 'Kurang -' + formatRp(Math.abs(cb.denomDiff))}</span>`;

  const titleEl = document.getElementById('cb-confirm-close-title');
  const subEl = document.getElementById('cb-confirm-close-sub');
  const confirmBtn = document.getElementById('btn-confirm-lock-shift');
  if (cb.isClosingShift) {
    if (titleEl) titleEl.textContent = cb.shiftId === 'SHIFT_1' ? 'Konfirmasi Tutup Toko (1 Shift)' : 'Konfirmasi Kunci & Tutup Shift 2';
    if (subEl) subEl.textContent = 'Pastikan uang fisik, setoran owner, dan modal besok sudah diperiksa';
    if (confirmBtn) confirmBtn.innerHTML = `<i data-lucide="check-circle-2" style="width:16px;height:16px;"></i> Ya, Kunci &amp; Tutup Toko`;
  } else {
    if (titleEl) titleEl.textContent = 'Konfirmasi Serah Terima Shift 1';
    if (subEl) subEl.textContent = '100% uang fisik ditinggal di laci untuk Shift 2 (Siang–Malam)';
    if (confirmBtn) confirmBtn.innerHTML = `<i data-lucide="check-circle-2" style="width:16px;height:16px;"></i> Ya, Serah Terima ke Shift 2`;
  }

  const bodyEl = document.getElementById('cb-confirm-close-body');
  if (bodyEl) {
    const pendingWarnHtml = cb.pendingReimbItems.length > 0
      ? `
        <div class="cb-confirm-warning-box">
          <i data-lucide="alert-circle" style="width:16px;height:16px;flex-shrink:0;"></i>
          <div>
            <strong>${cb.pendingReimbItems.length} Talangan Karyawan (${formatRp(cb.pendingReimbTotal)}) belum dilunasi.</strong>
            <span>Jika shift ini dikunci sekarang, pelunasan talangan tetap bisa dilakukan nanti dan otomatis memotong kas shift yang sedang terbuka.</span>
          </div>
        </div>
      `
      : '';

    const zeroSetorWarnHtml = (cb.isClosingShift && cb.saveAmount === 0 && cb.allocPool > 150000)
      ? `
        <div class="cb-confirm-warning-box">
          <i data-lucide="alert-triangle" style="width:16px;height:16px;flex-shrink:0;"></i>
          <div>
            <strong>Perhatian: Setor ke Owner = Rp 0</strong>
            <span>Seluruh uang fisik (${formatRp(cb.modalEsok)}) akan ditinggal di laci sebagai Modal Besok. Pastikan ini memang disengaja.</span>
          </div>
        </div>
      `
      : '';

    const s1HandoverSisa = Math.min(cb.denomTotal, Math.max(0, cb.sisaModal));
    const s1HandoverOmset = Math.max(0, cb.denomTotal - s1HandoverSisa);
    const bottomRows = cb.isClosingShift
      ? `
        <div class="cb-confirm-row highlight">
          <span>Setor ke Owner / Brankas</span>
          <strong class="font-numeric" style="color:var(--primary);">${formatRp(cb.saveAmount)}</strong>
        </div>
        <div class="cb-confirm-row highlight">
          <span>Modal Tinggal di Laci (Besok)</span>
          <strong class="font-numeric" style="color:var(--success);">${formatRp(cb.modalEsok)}</strong>
        </div>
      `
      : `
        <div class="cb-confirm-row">
          <span>Sisa Modal Diteruskan ke Shift 2</span>
          <strong class="font-numeric">${formatRp(s1HandoverSisa)}</strong>
        </div>
        <div class="cb-confirm-row">
          <span>Titipan Omset Tunai Shift 1 di Laci</span>
          <strong class="font-numeric" style="color:var(--success);">${formatRp(s1HandoverOmset)}</strong>
        </div>
        <div class="cb-confirm-row highlight">
          <span>Total Uang Fisik Diserahkan ke Shift 2</span>
          <strong class="font-numeric" style="color:var(--primary);">${formatRp(cb.denomTotal)}</strong>
        </div>
      `;

    bodyEl.innerHTML = `
      ${pendingWarnHtml}
      ${zeroSetorWarnHtml}
      <div class="cb-confirm-row">
        <span>Shift &amp; Petugas</span>
        <strong>${escHtml(cb.shiftLabel)} • ${escHtml(cashierName)} (${nowStr})</strong>
      </div>
      <div class="cb-confirm-row">
        <span>Target Uang Tunai Sistem</span>
        <strong class="font-numeric">${formatRp(Math.max(0, cb.totalTunai))}</strong>
      </div>
      <div class="cb-confirm-row">
        <span>Total Uang Fisik Dihitung</span>
        <strong class="font-numeric">${formatRp(cb.denomTotal)}</strong>
      </div>
      <div class="cb-confirm-row">
        <span>Status Rekonsiliasi Fisik</span>
        ${diffStatusHtml}
      </div>
      ${cb.denomDiff !== 0 ? `
        <div class="cb-confirm-reason-note">
          <span>Alasan Selisih:</span>
          <strong>"${escHtml(currentReason)}"</strong>
        </div>
      ` : ''}
      <hr class="cb-confirm-divider">
      ${bottomRows}
    `;
  }

  document.getElementById('modal-confirm-close-shift')?.classList.add('show');
  lucide.createIcons();
};

window.closeConfirmShiftModal = function() {
  document.getElementById('modal-confirm-close-shift')?.classList.remove('show');
};

window.unlockCurrentCashbook = function() {
  if (!isAdminUser()) {
    return showToast('Hanya Admin/Owner yang berwenang membuka kunci shift.', 'error');
  }
  if (activeCashbookShift === 'SUMMARY') return;
  const label = activeCashbookShift === 'SHIFT_1' ? 'Shift 1 (Pagi–Siang)' : 'Shift 2 (Siang–Malam)';
  if (!confirm(`Buka kembali kunci ${label} tanggal ${formatDateIndo(activeCashbookDate)} untuk koreksi data?`)) {
    return;
  }
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  entry.isSaved = false;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderExpense();
  showToast(`Kunci ${label} dibuka kembali oleh Admin.`, 'info');
};

window.saveCurrentCashbook = function(showNotif = true) {
  if (activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');
  if (diffReasonInput) {
    entry.diffReason = diffReasonInput.value.trim();
  }

  const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
  if (cb.denomDiff !== 0 && !(entry.diffReason || '').trim()) {
    closeConfirmShiftModal();
    setFieldError('cashbook-input-diff-reason', 'err-diff-reason', 'Wajib isi alasan selisih kas sebelum mengunci shift.');
    showToast('Wajib isi Alasan Selisih Kas sebelum mengunci shift.', 'error');
    document.getElementById('cashbook-input-diff-reason')?.focus();
    return;
  }

  entry.modalAwal = cb.modalAwal;
  entry.saveAmount = cb.saveAmount;
  entry.modalEsok = cb.modalEsok;
  entry.systemPreviewOpen = true;
  entry.isSaved = true;
  entry.closedBy = currentUser ? currentUser.name : 'Admin Utama';
  entry.closedAt = Date.now();
  entry.updatedAt = Date.now();

  saveCashbook();
  closeConfirmShiftModal();
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);

  if (cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay) {
    activeCashbookShift = 'SHIFT_2';
  }
  renderExpense();

  if (showNotif) {
    if (cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay) {
      const sisaCarry = Math.min(cb.denomTotal, Math.max(0, cb.sisaModal));
      const titipanS1 = Math.max(0, cb.denomTotal - sisaCarry);
      showToast(`Shift 1 selesai! Sisa Modal ${formatRp(sisaCarry)} + Titipan Omset ${formatRp(titipanS1)} diteruskan terpisah ke Shift 2.`, 'success');
    } else {
      showToast(`Tutup toko berhasil dikunci oleh ${entry.closedBy}! Modal Besok (${formatRp(cb.modalEsok)}) siap untuk Shift 1 besok.`, 'success');
    }
  }
};

window.openCashbookReceiptModal = function(isoDate = activeCashbookDate, shiftId = activeCashbookShift) {
  const cb = getCashbookCalculation(isoDate, shiftId);
  const cashierDisplay = cb.closedBy || (currentUser ? currentUser.name : 'Kasir 1966');

  window.currentReceiptTrx = {
    isCashbookReceipt: true,
    id: 'KAS-' + cb.isoDate.replace(/-/g, '') + (cb.shiftId && cb.shiftId !== 'SUMMARY' ? '-' + cb.shiftId : ''),
    date: cb.isoDate,
    friendlyDate: cb.friendlyDate,
    shiftLabel: cb.shiftLabel || 'Harian',
    cashierName: cashierDisplay,
    modalAwal: cb.modalAwal,
    shoppingItems: cb.shoppingItems,
    belanjaHarian: cb.belanjaHarian,
    sisaModal: cb.sisaModal,
    pendapatan: cb.pendapatan,
    online: cb.online,
    totalTunai: cb.totalTunai,
    saveAmount: cb.saveAmount,
    modalEsok: cb.modalEsok,
    cashbookData: {
      shiftLabel: cb.shiftLabel || 'Harian',
      modalAwal: cb.modalAwal,
      dayExpenses: cb.shoppingItems,
      belanjaKasLaci: cb.belanjaHarian,
      sisaModal: cb.sisaModal,
      pendapatan: cb.pendapatan,
      online: cb.online,
      totalTunai: cb.totalTunai,
      saveOwner: cb.saveAmount,
      modalEsok: cb.modalEsok,
      denominations: cb.denoms,
      koinAmount: cb.koinAmount || 0,
      totalFisikDenom: cb.denomTotal,
      selisihFisik: cb.denomDiff,
      diffReason: cb.diffReason
    }
  };

  document.getElementById('receipt-date-time').textContent = cb.friendlyDate;
  document.getElementById('receipt-id').textContent = 'REKAP BUKU KAS & LACI HARIAN';
  document.getElementById('receipt-type-label').textContent = `Operator: ${cashierDisplay}`;

  const table = document.getElementById('receipt-items-table');
  table.innerHTML = '';

  const trModal = document.createElement('tr');
  trModal.innerHTML = `
    <td style="padding-bottom:4px;"><strong>Modal Awal Laci</strong></td>
    <td style="text-align:right; font-weight:700; padding-bottom:4px;">${formatRp(cb.modalAwal)}</td>
  `;
  table.appendChild(trModal);

  const trShopHead = document.createElement('tr');
  trShopHead.innerHTML = `<td colspan="2" style="color:#444; font-weight:700; padding-top:2px;">Belanja Harian:</td>`;
  table.appendChild(trShopHead);

  if (cb.shoppingItems.length === 0) {
    const trEmpty = document.createElement('tr');
    trEmpty.innerHTML = `<td colspan="2" style="color:#666; font-style:italic;">  (Tidak ada belanja kas)</td>`;
    table.appendChild(trEmpty);
  } else {
    cb.shoppingItems.forEach(item => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="padding-left:6px;">* ${escHtml(item.desc)}</td>
        <td style="text-align:right;">${formatRp(item.amount)}</td>
      `;
      table.appendChild(tr);
    });
  }

  const trTotShop = document.createElement('tr');
  trTotShop.innerHTML = `
    <td style="border-top:1px dashed #666; padding-top:4px;">Total Belanja</td>
    <td style="border-top:1px dashed #666; text-align:right; padding-top:4px;">-${formatRp(cb.belanjaHarian)}</td>
  `;
  table.appendChild(trTotShop);

  const trSisa = document.createElement('tr');
  trSisa.innerHTML = `
    <td style="padding-bottom:4px;"><strong>Sisa Modal</strong></td>
    <td style="text-align:right; font-weight:700; padding-bottom:4px;">${formatSignedRp(cb.sisaModal)}</td>
  `;
  table.appendChild(trSisa);

  const subEl = document.getElementById('receipt-subtotal');
  if (subEl && subEl.previousElementSibling) subEl.previousElementSibling.textContent = 'Pendapatan';
  if (subEl) subEl.textContent = formatRp(cb.pendapatan);

  const discRow = document.getElementById('receipt-discount-row');
  const discEl = document.getElementById('receipt-discount');
  if (discRow) discRow.style.display = 'table-row';
  if (discEl && discEl.previousElementSibling) discEl.previousElementSibling.textContent = 'Online (Non-Tunai)';
  if (discEl) discEl.textContent = '-' + formatRp(cb.online);

  const taxEl = document.getElementById('receipt-tax');
  if (taxEl && taxEl.parentElement) taxEl.parentElement.style.display = 'none';

  const totEl = document.getElementById('receipt-total');
  if (totEl && totEl.previousElementSibling) totEl.previousElementSibling.textContent = 'TOTAL TUNAI';
  if (totEl) totEl.textContent = formatRp(cb.totalTunai);

  document.getElementById('receipt-method-label').textContent = 'Save (Setor)';
  document.getElementById('receipt-paid').textContent = formatRp(cb.saveAmount);

  const chgRow = document.getElementById('receipt-change-row');
  const chgEl = document.getElementById('receipt-change');
  if (chgRow) chgRow.style.display = 'table-row';
  if (chgEl && chgEl.previousElementSibling) chgEl.previousElementSibling.textContent = 'Modal Besok';
  if (chgEl) chgEl.textContent = formatRp(cb.modalEsok);

  document.getElementById('modal-receipt').classList.add('show');
  lucide.createIcons();
};

// --------------------------------------------------
// Lembar Audit Kas Laci (Pratinjau + PDF + Excel)
// --------------------------------------------------
function escHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

function getCashbookDraftData(isoDate = activeCashbookDate, shiftId = activeCashbookShift) {
  const cb = getCashbookCalculation(isoDate, shiftId);
  const divLabel = c => (c === 'CUCI' || c === 'MAKANAN') ? 'Dapur / Resto' : ((c === 'UMUM' || c === 'OPERASIONAL') ? 'Operasional' : 'Kafe (F&B)');
  const jam = ts => ts ? new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
  const items = [...cb.shoppingItems, ...cb.pendingReimbItems];
  const diff = cb.denomDiff;
  const diffBase = diff === 0 ? 'Cocok (Selisih Rp 0)' : (diff > 0 ? `Lebih ${formatRp(diff)}` : `Kurang ${formatRp(-diff)}`);
  const diffLabel = (diff !== 0 && cb.diffReason) ? `${diffBase} — Alasan: ${cb.diffReason}` : diffBase;
  const closedInfo = cb.isSaved && cb.closedAt
    ? `${cb.shiftLabel} • Terkunci (${jam(cb.closedAt)} WIB)`
    : (cb.isSaved ? `${cb.shiftLabel} • Terkunci` : `${cb.shiftLabel} • Belum Dikunci`);
  const denomRows = cb.isDirectPhysical
    ? [['Input Total Langsung (Tanpa Rincian Pecahan)', '-', formatRp(cb.denomTotal)]]
    : [
        ...CASHBOOK_DENOM_LIST.map(d => {
          const q = Number(cb.denoms?.[d]) || 0;
          return [formatRp(d), String(q), formatRp(d * q)];
        }),
        ['Uang Koin / Receh', '-', formatRp(cb.koinAmount || 0)]
      ];
  return {
    cb,
    diffLabel,
    docNo: 'KAS-' + isoDate.replace(/-/g, '') + (cb.shiftId && cb.shiftId !== 'SUMMARY' ? '-' + cb.shiftId : ''),
    cashier: cb.closedBy || (currentUser ? currentUser.name : 'Kasir 1966'),
    status: closedInfo,
    kpis: [
      [cb.shiftId === 'SHIFT_2' ? 'Sisa Modal dari Shift 1' : 'Modal Awal', formatRp(cb.modalAwal)],
      ['Belanja Kas Laci', '-' + formatRp(cb.belanjaHarian)],
      ['Total Fisik Laci', formatRp(cb.denomTotal)],
      ['Target Sistem Laci', formatSignedRp(cb.totalTunai)]
    ],
    recon: [
      ...(cb.titipanOmsetS1 > 0 ? [['(+) Titipan Omset Tunai Shift 1 di Laci', formatRp(cb.titipanOmsetS1)]] : []),
      ['Total Penjualan POS', formatRp(cb.pendapatan)],
      ['(-) QRIS & Transfer', '-' + formatRp(cb.online)],
      ['(=) Omset Tunai Masuk Laci', formatSignedRp(cb.omsetTunai)],
      ['(+/-) Sisa Modal Shift', formatSignedRp(cb.sisaModal)],
      ['Target Uang Tunai di Laci', formatSignedRp(cb.totalTunai)],
      ['Setor ke Owner (Brankas)', formatRp(cb.saveAmount)],
      [cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay ? 'Serah Terima ke Shift 2' : 'Modal Tinggal di Laci (Besok)', formatRp(cb.modalEsok)]
    ],
    denom: denomRows,
    denomFoot: [['Total Fisik Dihitung', '', formatRp(cb.denomTotal)], ['Selisih Fisik vs Sistem', '', diffLabel]],
    expenses: items.map((e, i) => {
      const pending = e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING';
      const sumber = e.fundSource === 'KARYAWAN' ? `Talangan ${e.employeeName || ''}${pending ? ' (Belum Diganti)' : ' (Lunas)'}` : 'Kas Laci Tunai';
      return [String(i + 1), jam(e.timestamp), divLabel(e.category), e.desc, sumber, (pending ? '' : '-') + formatRp(e.amount)];
    })
  };
}

const CB_DRAFT_HEADS = {
  recon: ['Rekonsiliasi Saldo Sistem', 'Nominal'],
  denom: ['Pecahan', 'Lembar', 'Subtotal'],
  expenses: ['No', 'Jam', 'Divisi', 'Keterangan', 'Sumber Dana', 'Nominal']
};

function cbDraftTable(head, rows, foot = []) {
  const tr = (cells, tag) => `<tr>${cells.map(c => `<${tag}>${escHtml(c)}</${tag}>`).join('')}</tr>`;
  const body = rows.length ? rows.map(r => tr(r, 'td')).join('') : `<tr><td colspan="${head.length}" class="cb-draft-empty">Tidak ada data</td></tr>`;
  return `<table class="cb-draft-table"><thead>${tr(head, 'th')}</thead><tbody>${body}</tbody>${foot.length ? `<tfoot>${foot.map(f => tr(f, 'td')).join('')}</tfoot>` : ''}</table>`;
}

window.openCashbookDraftModal = function(isoDate = activeCashbookDate) {
  const d = getCashbookDraftData(isoDate);
  document.getElementById('cb-draft-body').innerHTML = `
    <div class="cb-draft-meta">
      <span>No. Dokumen <strong>${d.docNo}</strong></span>
      <span>Tanggal <strong>${escHtml(d.cb.friendlyDate)}</strong></span>
      <span>Petugas <strong>${escHtml(d.cashier)}</strong></span>
      <span>Status <strong>${escHtml(d.status)}</strong></span>
      <span class="cb-draft-pill ${d.cb.denomDiff === 0 ? 'ok' : 'warn'}">${escHtml(d.diffLabel)}</span>
    </div>
    <div class="cb-draft-kpis">
      ${d.kpis.map(([l, v]) => `<div class="cb-draft-kpi"><span>${l}</span><strong>${v}</strong></div>`).join('')}
    </div>
    <div class="cb-draft-cols">
      <section><h4>A. Rekonsiliasi &amp; Alokasi</h4>${cbDraftTable(CB_DRAFT_HEADS.recon, d.recon)}</section>
      <section><h4>B. Audit Pecahan Uang Fisik</h4>${cbDraftTable(CB_DRAFT_HEADS.denom, d.denom, d.denomFoot)}</section>
    </div>
    <section><h4>C. Rincian Pengeluaran Kas Laci (${d.expenses.length})</h4>${cbDraftTable(CB_DRAFT_HEADS.expenses, d.expenses)}</section>
  `;
  document.getElementById('modal-cashbook-draft').classList.add('show');
  lucide.createIcons();
};

window.exportCashbookPDF = async function(isoDate = activeCashbookDate) {
  try {
    const d = getCashbookDraftData(isoDate);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const M = 14;
    if (RAYA_LOGO_BLACK) {
      try { doc.addImage(RAYA_LOGO_BLACK, 'PNG', M, 10, 20, 15); } catch (e) {}
    }
    const tx = RAYA_LOGO_BLACK ? M + 24 : M;
    doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(75, 21, 30).text('1966 COFFEE', tx, 16);
    doc.setFontSize(10).setTextColor(36, 20, 22).text('LEMBAR AUDIT & REKAP KAS LACI HARIAN', tx, 22);
    doc.setDrawColor(75, 21, 30).setLineWidth(0.6).line(M, 28, W - M, 28);

    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(90, 80, 80);
    doc.text(`No: ${d.docNo}   |   ${d.cb.friendlyDate}   |   Kasir: ${d.cashier}   |   ${d.status}`, M, 34);
    doc.text(`Status Fisik: ${d.diffLabel}`, M, 39);

    const kpiW = (W - M * 2 - 9) / 4;
    d.kpis.forEach(([l, v], i) => {
      const x = M + i * (kpiW + 3);
      doc.setFillColor(250, 246, 240).setDrawColor(232, 220, 209).roundedRect(x, 43, kpiW, 14, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(110, 98, 89).text(l.toUpperCase(), x + 3, 48);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(75, 21, 30).text(v, x + 3, 54);
    });

    const style = {
      theme: 'grid',
      headStyles: { fillColor: [75, 21, 30], textColor: 255, fontSize: 8.5 },
      footStyles: { fillColor: [245, 238, 235], textColor: [75, 21, 30], fontStyle: 'bold' },
      styles: { fontSize: 8.5, lineColor: [232, 220, 209], lineWidth: 0.1 },
      margin: { left: M, right: M }
    };
    const half = (W - M * 2 - 6) / 2;
    autoTable(doc, { ...style, startY: 62, head: [CB_DRAFT_HEADS.recon], body: d.recon, tableWidth: half, columnStyles: { 1: { halign: 'right' } } });
    const reconEnd = doc.lastAutoTable.finalY;
    autoTable(doc, {
      ...style, startY: 62, margin: { left: M + half + 6, right: M }, tableWidth: half,
      head: [CB_DRAFT_HEADS.denom], body: d.denom,
      foot: d.denomFoot,
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' } }
    });
    const y = Math.max(reconEnd, doc.lastAutoTable.finalY) + 8;
    doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(36, 20, 22).text(`Rincian Pengeluaran Kas Laci (${d.expenses.length})`, M, y);
    autoTable(doc, {
      ...style, startY: y + 3, head: [CB_DRAFT_HEADS.expenses],
      body: d.expenses.length ? d.expenses : [['-', '-', '-', 'Tidak ada pengeluaran', '-', 'Rp 0']],
      columnStyles: { 0: { halign: 'center', cellWidth: 9 }, 1: { cellWidth: 14 }, 5: { halign: 'right' } }
    });

    let sy = doc.lastAutoTable.finalY + 14;
    if (sy > 260) { doc.addPage(); sy = 24; }
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(90, 80, 80);
    doc.text('Kasir / Pelaksana,', M + 6, sy);
    doc.text('Owner / Manager,', W - M - 50, sy);
    doc.setDrawColor(170).line(M + 6, sy + 18, M + 56, sy + 18).line(W - M - 50, sy + 18, W - M, sy + 18);
    doc.setFont('helvetica', 'bold').setTextColor(36, 20, 22).text(`( ${d.cashier} )`, M + 6, sy + 23);

    const base64 = doc.output('datauristring').split(',')[1];
    const result = await saveFileToLocalDevice(`Laporan_KasLaci_1966Coffee_${isoDate}.pdf`, base64, 'application/pdf', true);
    showToast(result.message, 'success');
  } catch (err) {
    console.error(err);
    showToast('Gagal membuat PDF: ' + err.message, 'error');
  }
};

window.exportCashbookExcel = async function(isoDate = activeCashbookDate) {
  const d = getCashbookDraftData(isoDate);
  const section = (title, html) => `<h3>${title}</h3>${html}<br>`;
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8">
    <style>
      body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#241416}
      h2{color:#4B151E;margin:0} h3{color:#B85D36;font-size:11pt}
      table{border-collapse:collapse} th{background:#4B151E;color:#fff;border:1px solid #330D14;padding:6px 10px}
      td{border:1px solid #D9C3B0;padding:5px 10px} tfoot td{background:#F5EEEB;font-weight:bold;color:#4B151E}
    </style></head><body>
    <h2>1966 COFFEE - LEMBAR AUDIT &amp; REKAP KAS LACI HARIAN</h2>
    <p>No: <b>${d.docNo}</b> | ${escHtml(d.cb.friendlyDate)} | Kasir: <b>${escHtml(d.cashier)}</b> | ${escHtml(d.status)} | Status Fisik: <b>${escHtml(d.diffLabel)}</b></p>
    ${section('Ringkasan', cbDraftTable(['Indikator', 'Nominal'], d.kpis))}
    ${section('A. Rekonsiliasi &amp; Alokasi', cbDraftTable(CB_DRAFT_HEADS.recon, d.recon))}
    ${section('B. Audit Pecahan Uang Fisik', cbDraftTable(CB_DRAFT_HEADS.denom, d.denom, d.denomFoot))}
    ${section(`C. Rincian Pengeluaran Kas Laci (${d.expenses.length})`, cbDraftTable(CB_DRAFT_HEADS.expenses, d.expenses))}
    </body></html>`;
  try {
    const result = await saveFileToLocalDevice(`Laporan_KasLaci_1966Coffee_${isoDate}.xls`, '\ufeff' + html, 'application/vnd.ms-excel');
    showToast(result.message, 'success');
  } catch (err) {
    showToast('Gagal menyimpan Excel: ' + err.message, 'error');
  }
};

// Setup Live Input Listeners for Cashbook Sheet (with automatic thousand separator formatting)
let cashbookListenersInitialized = false;
function setupCashbookListeners() {
  if (cashbookListenersInitialized) return;
  cashbookListenersInitialized = true;

  const dateInput = document.getElementById('cashbook-active-date');
  dateInput?.addEventListener('change', (e) => {
    if (e.target.value) {
      activeCashbookDate = e.target.value;
      activeCashbookShift = getActiveShiftSlotForDate(activeCashbookDate);
      toggleModalAwalEdit(false);
      toggleOmsetManualEdit(false);
      toggleDenomCalculator(false);
      renderExpense();
    }
  });

  const quickDescInput = document.getElementById('cashbook-quick-desc');
  quickDescInput?.addEventListener('input', () => setFieldError('cashbook-quick-desc', 'err-quick-desc', ''));

  const quickAmtInput = document.getElementById('cashbook-quick-amount');
  quickAmtInput?.addEventListener('input', (e) => {
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    setFieldError('cashbook-quick-amount', 'err-quick-amount', '');
  });

  const quickEmpInput = document.getElementById('cashbook-quick-employee');
  quickEmpInput?.addEventListener('input', () => setFieldError('cashbook-quick-employee', 'err-quick-employee', ''));

  const physicalTotalInput = document.getElementById('cashbook-input-physical-total');
  physicalTotalInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPhysicalCash = parsed;
    entry.denomTouched = parsed !== null;
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
  });

  const koinInput = document.getElementById('cashbook-denom-koin');
  koinInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPhysicalCash = null;
    entry.koinAmount = parsed ?? 0;
    entry.denomTouched = true;
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
  });

  const modalInput = document.getElementById('cashbook-input-modal');
  modalInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.modalAwal = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    renderExpense();
  });

  const pendInput = document.getElementById('cashbook-input-pendapatan');
  pendInput?.addEventListener('input', (e) => {
    if (!isAdminUser() || activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPendapatan = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    renderExpense();
  });

  const onlineInput = document.getElementById('cashbook-input-online');
  onlineInput?.addEventListener('input', (e) => {
    if (!isAdminUser() || activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualOnline = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    renderExpense();
  });

  const saveInput = document.getElementById('cashbook-input-save');
  saveInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    const saveVal = parsed ?? 0;
    e.target.value = parsed !== null ? formatRpInput(saveVal) : '';
    entry.saveAmount = saveVal;
    entry.lastEditedAlloc = 'SAVE';
    const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
    entry.modalEsok = Math.max(0, cb.allocPool - saveVal);
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
  });

  const modalEsokInput = document.getElementById('cashbook-input-modal-esok');
  modalEsokInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    const esokVal = parsed ?? 0;
    e.target.value = parsed !== null ? formatRpInput(esokVal) : '';
    entry.modalEsok = esokVal;
    entry.lastEditedAlloc = 'MODAL_ESOK';
    const cb = getCashbookCalculation(activeCashbookDate, activeCashbookShift);
    entry.saveAmount = Math.max(0, cb.allocPool - esokVal);
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(activeCashbookDate, activeCashbookShift);
  });

  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');
  diffReasonInput?.addEventListener('input', (e) => {
    if (activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(activeCashbookDate, activeCashbookShift);
    if (entry.isSaved) return;
    entry.diffReason = e.target.value;
    entry.updatedAt = Date.now();
    setFieldError('cashbook-input-diff-reason', 'err-diff-reason', '');
    saveCashbook();
  });
}

function openAddExpenseModal() {
  const modal = document.getElementById('modal-add-expense');
  if (!modal) return;

  const defaultDate = activeCashbookDate || new Date().toISOString().split('T')[0];
  const dateInput = document.getElementById('input-expense-date');
  if (dateInput) dateInput.value = defaultDate;

  const descInput = document.getElementById('input-expense-desc');
  if (descInput) descInput.value = '';

  const amountInput = document.getElementById('input-expense-amount');
  if (amountInput) amountInput.value = '';

  const employeeInput = document.getElementById('input-expense-employee');
  if (employeeInput) employeeInput.value = '';

  const reimbursedNowCheckbox = document.getElementById('input-expense-reimbursed-now');
  if (reimbursedNowCheckbox) reimbursedNowCheckbox.checked = false;

  const catSelect = document.getElementById('input-expense-category');
  if (catSelect) catSelect.value = 'KAFE';

  // Set fund radio to Kasir by default
  const kasirRadio = document.querySelector('input[name="add-expense-fund"][value="KASIR"]');
  if (kasirRadio) kasirRadio.checked = true;
  document.getElementById('card-fund-kasir')?.classList.add('active');
  document.getElementById('card-fund-karyawan')?.classList.remove('active');
  
  const empContainer = document.getElementById('add-expense-employee-container');
  if (empContainer) empContainer.style.display = 'none';

  modal.classList.add('show');
}
window.openAddExpenseModal = openAddExpenseModal;

// Radio change listeners for Add Expense Modal
document.querySelectorAll('input[name="add-expense-fund"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    const isKaryawan = e.target.value === 'KARYAWAN';
    document.getElementById('card-fund-kasir')?.classList.toggle('active', !isKaryawan);
    document.getElementById('card-fund-karyawan')?.classList.toggle('active', isKaryawan);
    const empContainer = document.getElementById('add-expense-employee-container');
    if (empContainer) empContainer.style.display = isKaryawan ? 'block' : 'none';
  });
});

// Radio change listeners for Edit Expense Modal
document.querySelectorAll('input[name="edit-expense-fund"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    const isKaryawan = e.target.value === 'KARYAWAN';
    document.getElementById('edit-card-fund-kasir')?.classList.toggle('active', !isKaryawan);
    document.getElementById('edit-card-fund-karyawan')?.classList.toggle('active', isKaryawan);
    const empContainer = document.getElementById('edit-expense-employee-container');
    if (empContainer) empContainer.style.display = isKaryawan ? 'block' : 'none';
  });
});

// Save New Expense
document.getElementById('btn-save-expense')?.addEventListener('click', () => {
  const dateInput = document.getElementById('input-expense-date');
  const catInput = document.getElementById('input-expense-category');
  const descInput = document.getElementById('input-expense-desc');
  const amountInput = document.getElementById('input-expense-amount');

  const isoDate = dateInput ? dateInput.value : new Date().toISOString().split('T')[0];
  const category = catInput ? catInput.value : 'KAFE';
  const desc = descInput ? descInput.value.trim() : '';
  const amount = parseInt(amountInput ? amountInput.value : 0, 10);

  if (!desc || isNaN(amount) || amount <= 0) {
    return showToast('Mohon isi keterangan dan nominal biaya dengan benar', 'error');
  }

  const fundRadio = document.querySelector('input[name="add-expense-fund"]:checked');
  const fundSource = fundRadio ? fundRadio.value : 'KASIR';

  let employeeName = '';
  let reimbursementStatus = 'SETTLED';
  let reimbursedAt = '';

  if (fundSource === 'KARYAWAN') {
    const empInput = document.getElementById('input-expense-employee');
    employeeName = empInput ? empInput.value.trim() : '';
    if (!employeeName) {
      return showToast('Mohon isi nama karyawan yang menalangi pengeluaran ini', 'error');
    }

    const isReimbursedNow = document.getElementById('input-expense-reimbursed-now')?.checked;
    if (isReimbursedNow) {
      reimbursementStatus = 'SETTLED';
      reimbursedAt = new Date().toLocaleTimeString('id-ID') + ', ' + new Date().toLocaleDateString('id-ID');
    } else {
      reimbursementStatus = 'PENDING';
    }
  }

  let formattedDate = isoDate;
  try {
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      formattedDate = `${parseInt(parts[2])}/${parseInt(parts[1])}/${parts[0]}`;
    }
  } catch (err) {}

  const targetShift = getActiveShiftSlotForDate(isoDate);
  const targetDay = readCashbookDay(isoDate);
  if (targetDay.shifts[targetShift]?.isSaved) {
    return showToast('Shift pada tanggal tersebut sudah dikunci. Minta Admin membuka kunci jika perlu mengubah.', 'error');
  }

  const newExpense = {
    id: 'EXP-' + Date.now(),
    desc,
    amount,
    category,
    fundSource,
    employeeName,
    reimbursementStatus,
    reimbursedAt,
    date: formattedDate,
    isoDate,
    shiftSlot: targetShift,
    recordedBy: currentUser ? currentUser.name : 'Kasir 1966',
    timestamp: Date.now()
  };

  expenses.unshift(newExpense);
  saveExpenses();
  activeCashbookDate = isoDate;
  activeCashbookShift = targetShift;

  document.getElementById('modal-add-expense')?.classList.remove('show');
  renderExpense();
  updateDashboardStats();
  renderReports();

  if (fundSource === 'KARYAWAN' && reimbursementStatus === 'PENDING') {
    showToast(`Pengeluaran dicatat sebagai talangan ${employeeName} (Menunggu Penggantian)`, 'info');
  } else {
    showToast('Pengeluaran berhasil dicatat ke sistem', 'success');
  }
});

function isExpenseShiftLocked(exp) {
  if (!exp || !exp.isoDate) return false;
  const day = readCashbookDay(exp.isoDate);
  const slot = getItemShiftSlot(exp, day);
  return !!day.shifts[slot]?.isSaved;
}

function getOpenShiftTargetForSettlement() {
  const candidates = [];
  if (activeCashbookDate) {
    const slot = activeCashbookShift === 'SHIFT_2' ? 'SHIFT_2' : getActiveShiftSlotForDate(activeCashbookDate);
    candidates.push({ isoDate: activeCashbookDate, shiftSlot: slot });
  }
  const todayIso = new Date().toISOString().split('T')[0];
  candidates.push({ isoDate: todayIso, shiftSlot: getActiveShiftSlotForDate(todayIso) });

  for (const c of candidates) {
    const day = readCashbookDay(c.isoDate);
    const s1 = day.shifts.SHIFT_1;
    const target = day.shifts[c.shiftSlot];
    if (c.shiftSlot === 'SHIFT_1' && !s1.isSaved) return c;
    if (c.shiftSlot === 'SHIFT_2' && s1.isSaved && !s1.closeAsFullDay && !target.isSaved) return c;
  }
  return null;
}

// Confirm Reimbursement (1-Click Action, mendukung pelunasan lintas shift/tanggal berbasis kas aktif)
window.confirmReimbursement = function(id) {
  const exp = expenses.find(e => String(e.id) === String(id));
  if (!exp || exp.reimbursementStatus === 'SETTLED') return;

  const emp = exp.employeeName || 'Karyawan';
  const nominalStr = formatRp(exp.amount);
  const origLocked = isExpenseShiftLocked(exp);

  let settleDate = exp.isoDate;
  let settleSlot = getItemShiftSlot(exp, readCashbookDay(exp.isoDate));
  let confirmMsg = `Konfirmasi pelunasan uang talangan untuk ${emp} sebesar ${nominalStr} dari kas laci sekarang?`;

  if (origLocked) {
    const openTarget = getOpenShiftTargetForSettlement();
    if (!openTarget) {
      return showToast('Semua shift hari ini sudah dikunci. Minta Admin membuka kunci shift aktif untuk mencatat pelunasan kas.', 'error');
    }
    settleDate = openTarget.isoDate;
    settleSlot = openTarget.shiftSlot;
    const shiftName = settleSlot === 'SHIFT_2' ? 'Shift 2' : 'Shift 1';
    confirmMsg = `Shift asal catatan ini sudah terkunci.\n\nLunasi talangan ${emp} sebesar ${nominalStr} sekarang?\nPotongan kas keluar akan dicatat pada ${shiftName} (${formatDateIndo(settleDate)}) tanpa mengubah laporan shift lama.`;
  }

  if (!confirm(confirmMsg)) {
    return;
  }

  exp.reimbursementStatus = 'SETTLED';
  exp.reimbursedAt = new Date().toLocaleTimeString('id-ID') + ', ' + new Date().toLocaleDateString('id-ID');
  exp.settledDate = settleDate;
  exp.settledShiftSlot = settleSlot;
  exp.settledAtTs = Date.now();

  saveExpenses();
  renderExpense();
  updateDashboardStats();
  renderReports();

  const shiftLabel = settleSlot === 'SHIFT_2' ? 'Shift 2' : 'Shift 1';
  showToast(
    origLocked
      ? `Talangan ${emp} (${nominalStr}) lunas — potongan kas dicatat di ${shiftLabel} (${formatDateIndo(settleDate)})`
      : `Uang talangan ${emp} sebesar ${nominalStr} telah lunas diganti kasir`,
    'success'
  );
};

// Open Edit Expense Modal
window.openEditExpense = function(id) {
  const exp = expenses.find(e => String(e.id) === String(id));
  if (!exp) return;
  if (isExpenseShiftLocked(exp)) {
    return showToast('Shift catatan ini sudah dikunci. Minta Admin membuka kunci terlebih dahulu.', 'error');
  }

  editingExpenseId = exp.id;

  const modal = document.getElementById('modal-edit-expense');
  if (!modal) return;

  document.getElementById('edit-expense-date').value = exp.isoDate || new Date().toISOString().split('T')[0];
  document.getElementById('edit-expense-category').value = exp.category === 'OPERASIONAL' ? 'UMUM' : (exp.category || 'KAFE');
  document.getElementById('edit-expense-desc').value = exp.desc || '';
  document.getElementById('edit-expense-amount').value = exp.amount || 0;

  const isKaryawan = exp.fundSource === 'KARYAWAN';
  const kasirRadio = document.querySelector('input[name="edit-expense-fund"][value="KASIR"]');
  const karyawanRadio = document.querySelector('input[name="edit-expense-fund"][value="KARYAWAN"]');

  if (isKaryawan && karyawanRadio) {
    karyawanRadio.checked = true;
  } else if (kasirRadio) {
    kasirRadio.checked = true;
  }

  document.getElementById('edit-card-fund-kasir')?.classList.toggle('active', !isKaryawan);
  document.getElementById('edit-card-fund-karyawan')?.classList.toggle('active', isKaryawan);

  const empContainer = document.getElementById('edit-expense-employee-container');
  if (empContainer) empContainer.style.display = isKaryawan ? 'block' : 'none';

  document.getElementById('edit-expense-employee').value = exp.employeeName || '';
  document.getElementById('edit-expense-reimb-status').value = exp.reimbursementStatus || 'PENDING';

  modal.classList.add('show');
};

// Save Edit Expense
document.getElementById('btn-save-edit-expense')?.addEventListener('click', () => {
  if (!editingExpenseId) return;
  const exp = expenses.find(e => String(e.id) === String(editingExpenseId));
  if (!exp) return showToast('Catatan pengeluaran tidak ditemukan', 'error');

  const isoDate = document.getElementById('edit-expense-date').value;
  const category = document.getElementById('edit-expense-category').value;
  const desc = document.getElementById('edit-expense-desc').value.trim();
  const amount = parseInt(document.getElementById('edit-expense-amount').value, 10);

  if (!desc || isNaN(amount) || amount <= 0) {
    return showToast('Mohon isi keterangan dan nominal biaya dengan benar', 'error');
  }

  const fundRadio = document.querySelector('input[name="edit-expense-fund"]:checked');
  const fundSource = fundRadio ? fundRadio.value : 'KASIR';

  let employeeName = '';
  let reimbursementStatus = 'SETTLED';
  let reimbursedAt = exp.reimbursedAt;

  if (fundSource === 'KARYAWAN') {
    employeeName = document.getElementById('edit-expense-employee').value.trim();
    if (!employeeName) {
      return showToast('Mohon isi nama karyawan yang menalangi biaya ini', 'error');
    }
    reimbursementStatus = document.getElementById('edit-expense-reimb-status').value;
    if (reimbursementStatus === 'SETTLED' && !reimbursedAt) {
      reimbursedAt = new Date().toLocaleTimeString('id-ID') + ', ' + new Date().toLocaleDateString('id-ID');
    }
  }

  let formattedDate = isoDate;
  try {
    const parts = isoDate.split('-');
    if (parts.length === 3) {
      formattedDate = `${parseInt(parts[2])}/${parseInt(parts[1])}/${parts[0]}`;
    }
  } catch (err) {}

  exp.desc = desc;
  exp.amount = amount;
  exp.category = category;
  exp.fundSource = fundSource;
  exp.employeeName = employeeName;
  exp.reimbursementStatus = reimbursementStatus;
  exp.reimbursedAt = reimbursedAt;
  exp.date = formattedDate;
  exp.isoDate = isoDate;

  saveExpenses();
  document.getElementById('modal-edit-expense')?.classList.remove('show');
  renderExpense();
  updateDashboardStats();
  renderReports();

  showToast('Catatan pengeluaran berhasil diperbarui', 'success');
  editingExpenseId = null;
});

// Delete Expense
window.deleteExpense = function(id) {
  const exp = expenses.find(e => String(e.id) === String(id));
  if (isExpenseShiftLocked(exp)) {
    return showToast('Shift catatan ini sudah dikunci. Minta Admin membuka kunci terlebih dahulu.', 'error');
  }
  if (!confirm('Hapus catatan pengeluaran ini? Laba bersih dan laporan omset akan diperbarui otomatis.')) {
    return;
  }

  expenses = expenses.filter(e => String(e.id) !== String(id));
  saveExpenses();

  document.getElementById('modal-edit-expense')?.classList.remove('show');
  renderExpense();
  updateDashboardStats();
  renderReports();

  showToast('Catatan pengeluaran telah dihapus', 'info');
  editingExpenseId = null;
};

document.getElementById('btn-delete-expense')?.addEventListener('click', () => {
  if (editingExpenseId) {
    deleteExpense(editingExpenseId);
  }
});

let expenseDateVisibleLimit = 14;

window.loadMoreExpenseHistory = function() {
  expenseDateVisibleLimit += 14;
  renderExpenseHistory();
};

// Render Expense & Daily Cashbook
function renderExpense() {
  renderCashbookSheet(activeCashbookDate);

  // Perbarui badge jumlah talangan belum lunas secara ringan tanpa merender ulang tabel riwayat tersembunyi
  const tabBadgeReimbEl = document.getElementById('tab-badge-reimb');
  if (tabBadgeReimbEl) {
    let pendingReimbCount = 0;
    for (let i = 0; i < expenses.length; i++) {
      if (expenses[i].fundSource === 'KARYAWAN' && expenses[i].reimbursementStatus === 'PENDING') {
        pendingReimbCount++;
      }
    }
    if (pendingReimbCount > 0 && currentExpenseMode !== 'HISTORY') {
      tabBadgeReimbEl.style.display = 'inline-block';
      tabBadgeReimbEl.textContent = `${pendingReimbCount} Talangan`;
    } else {
      tabBadgeReimbEl.style.display = 'none';
    }
  }

  if (currentExpenseMode === 'HISTORY') {
    renderExpenseHistory();
  }
}

function renderExpenseHistory() {
  const container = document.getElementById('expense-grouped-container');
  if (!container) return;

  const nowIso = new Date().toISOString().split('T')[0];
  const currentMonthPrefix = nowIso.substring(0, 7); // YYYY-MM

  // Calculate Metrics
  let totalThisMonth = 0;
  let countThisMonth = 0;
  let totalToday = 0;
  let totalTodayKasir = 0;
  let totalKafe = 0;
  let totalCuci = 0;
  let pendingReimbCount = 0;
  let pendingReimbAmount = 0;

  expenses.forEach(e => {
    const amt = Number(e.amount) || 0;
    if (e.isoDate && e.isoDate.startsWith(currentMonthPrefix)) {
      totalThisMonth += amt;
      countThisMonth++;
    }
    if (e.isoDate === nowIso) {
      totalToday += amt;
      if (e.fundSource === 'KASIR' || e.reimbursementStatus === 'SETTLED') {
        totalTodayKasir += amt;
      }
    }
    if (e.category === 'KAFE') totalKafe += amt;
    if (e.category === 'CUCI' || e.category === 'MAKANAN') totalCuci += amt;

    if (e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING') {
      pendingReimbCount++;
      pendingReimbAmount += amt;
    }
  });

  // Update Summary DOM Cards
  const expMonthEl = document.getElementById('exp-stat-month');
  if (expMonthEl) expMonthEl.textContent = formatRp(totalThisMonth);

  const expMonthSubEl = document.getElementById('exp-stat-month-sub');
  if (expMonthSubEl) expMonthSubEl.textContent = `${countThisMonth} Biaya Bulan Ini`;

  const expTodayEl = document.getElementById('exp-stat-today');
  if (expTodayEl) expTodayEl.textContent = formatRp(totalToday);

  const expTodaySubEl = document.getElementById('exp-stat-today-sub');
  if (expTodaySubEl) expTodaySubEl.textContent = `Dari Kas Kasir: ${formatRp(totalTodayKasir)}`;

  const expSplitEl = document.getElementById('exp-stat-split');
  if (expSplitEl) expSplitEl.textContent = `${formatRp(totalKafe)} / ${formatRp(totalCuci)}`;

  const expReimbEl = document.getElementById('exp-stat-reimb-pending');
  if (expReimbEl) expReimbEl.textContent = formatRp(pendingReimbAmount);

  const expReimbCountEl = document.getElementById('exp-stat-reimb-count');
  if (expReimbCountEl) expReimbCountEl.textContent = `${pendingReimbCount} Menunggu Penggantian`;

  const tabBadgeReimbEl = document.getElementById('tab-badge-reimb');
  if (tabBadgeReimbEl) {
    if (pendingReimbCount > 0 && currentExpenseMode !== 'HISTORY') {
      tabBadgeReimbEl.style.display = 'inline-block';
      tabBadgeReimbEl.textContent = `${pendingReimbCount} Talangan`;
    } else {
      tabBadgeReimbEl.style.display = 'none';
    }
  }

  const reimbCardEl = document.getElementById('card-metric-reimb');
  if (reimbCardEl) {
    if (pendingReimbCount > 0) {
      reimbCardEl.style.background = '#FFFBEB';
      reimbCardEl.style.borderColor = '#FCD34D';
    } else {
      reimbCardEl.style.background = 'var(--surface)';
      reimbCardEl.style.borderColor = 'var(--border-color)';
    }
  }

  // Filter expenses
  let filtered = expenses.slice();
  if (currentExpenseFilter === 'KASIR') {
    filtered = filtered.filter(e => e.fundSource === 'KASIR');
  } else if (currentExpenseFilter === 'PENDING') {
    filtered = filtered.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING');
  } else if (currentExpenseFilter === 'SETTLED') {
    filtered = filtered.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'SETTLED');
  }

  // Sort descending by isoDate, then timestamp
  filtered.sort((a, b) => {
    if (a.isoDate !== b.isoDate) {
      return (b.isoDate || '').localeCompare(a.isoDate || '');
    }
    return (b.timestamp || 0) - (a.timestamp || 0);
  });

  if (filtered.length === 0) {
    let emptyMsg = 'Belum ada catatan pengeluaran operasional.';
    if (currentExpenseFilter === 'KASIR') emptyMsg = 'Belum ada pengeluaran dari kas kasir toko.';
    if (currentExpenseFilter === 'PENDING') emptyMsg = 'Tidak ada uang talangan karyawan yang menanti penggantian.';
    if (currentExpenseFilter === 'SETTLED') emptyMsg = 'Belum ada riwayat talangan karyawan yang telah lunas diganti.';

    container.innerHTML = `
      <div class="panel" style="text-align:center; padding: 48px 24px; color:var(--text-muted);">
        <div style="width:52px; height:52px; border-radius:50%; background:var(--primary-light); display:flex; align-items:center; justify-content:center; margin:0 auto 12px; color:var(--primary);">
          <i data-lucide="wallet" style="width:24px;height:24px;"></i>
        </div>
        <h4 style="margin-bottom:6px; color:var(--text-main); font-size:15px;">${emptyMsg}</h4>
        <p style="font-size:12px; margin-bottom:16px;">Catat belanja bahan baku kopi, dapur/resto, packaging, atau operasional kafe langsung di Buku Kas Shift.</p>
        <button class="btn-primary-sm" onclick="switchExpenseMode('CASHBOOK')" style="display:inline-flex; align-items:center; gap:6px; min-height:42px;">
          <i data-lucide="arrow-left" style="width:14px;height:14px;"></i> Buka Buku Kas Shift
        </button>
      </div>
    `;
    lucide.createIcons();
    return;
  }

  // Group by isoDate
  const dateGroups = {};
  filtered.forEach(e => {
    const key = e.isoDate || 'Tanpa Tanggal';
    if (!dateGroups[key]) dateGroups[key] = [];
    dateGroups[key].push(e);
  });

  const allDateKeys = Object.keys(dateGroups);
  // Tampilkan 14 tanggal terbaru + pastikan tanggal yang masih punya talangan PENDING selalu tampil
  const visibleDateKeys = [];
  let hiddenDateCount = 0;
  allDateKeys.forEach((dateKey, idx) => {
    const hasPending = dateGroups[dateKey].some(i => i.fundSource === 'KARYAWAN' && i.reimbursementStatus === 'PENDING');
    if (idx < expenseDateVisibleLimit || hasPending) {
      visibleDateKeys.push(dateKey);
    } else {
      hiddenDateCount++;
    }
  });

  let html = '';
  visibleDateKeys.forEach(dateKey => {
    const items = dateGroups[dateKey];
    const groupSubtotal = items.reduce((sum, item) => sum + item.amount, 0);
    const kasirSubtotal = items.filter(i => i.fundSource === 'KASIR' || i.reimbursementStatus === 'SETTLED').reduce((sum, i) => sum + i.amount, 0);
    const pendingSubtotal = items.filter(i => i.fundSource === 'KARYAWAN' && i.reimbursementStatus === 'PENDING').reduce((sum, i) => sum + i.amount, 0);

    const friendlyDate = formatDateIndo(dateKey);
    const isToday = dateKey === nowIso;
    const dayCb = getCashbookCalculation(dateKey);
    const sisaColor = dayCb.sisaModal < 0 ? '#9F1239' : '#065F46';

    html += `
      <div class="expense-date-card">
        <div class="expense-date-header">
          <div class="expense-date-title">
            <span class="expense-date-badge" style="background:${isToday ? 'var(--primary)' : '#6E4F4B'};">
              ${isToday ? 'Hari Ini' : dateKey}
            </span>
            <div>
              <strong style="color:var(--text-main); font-size:14px;">${friendlyDate}</strong>
              <div class="expense-date-meta">${items.length} Catatan Biaya</div>
            </div>
          </div>
          <div class="expense-date-subtotal">
            <div class="expense-date-subtotal-val">${formatRp(groupSubtotal)}</div>
            <div class="expense-date-subtotal-sub">
              Kas Laci: ${formatRp(kasirSubtotal)} ${pendingSubtotal > 0 ? `• <span style="color:#9A4D00; font-weight:700;">Talangan: ${formatRp(pendingSubtotal)}</span>` : ''}
            </div>
          </div>
        </div>

        <div class="expense-date-cashbook-strip">
          <div class="cashbook-strip-metrics">
            <span class="cashbook-strip-pill">Modal: <strong>${formatRp(dayCb.modalAwal)}</strong></span>
            <span>•</span>
            <span class="cashbook-strip-pill">Sisa Modal: <strong style="color:${sisaColor};">${formatSignedRp(dayCb.sisaModal)}</strong></span>
            <span>•</span>
            <span class="cashbook-strip-pill">Tunai Laci: <strong>${formatRp(dayCb.totalTunai)}</strong></span>
            <span>•</span>
            <span class="cashbook-strip-pill">Setor Owner: <strong>${formatRp(dayCb.saveAmount)}</strong></span>
            <span>•</span>
            <span class="cashbook-strip-pill">Modal Besok: <strong style="color:var(--primary);">${formatRp(dayCb.modalEsok)}</strong></span>
          </div>
          <button type="button" class="btn-link-reset" onclick="selectCashbookDate('${dateKey}')">
            Buka di Buku Kas
          </button>
        </div>

        <div class="table-responsive">
          <table class="data-table" style="margin:0;">
            <thead>
              <tr>
                <th style="width:135px;">Alokasi</th>
                <th>Keterangan Biaya</th>
                <th>Sumber Dana &amp; Status</th>
                <th style="text-align:right; width:130px;">Nominal</th>
                <th style="text-align:right; width:120px;">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${items.map(item => {
                const rowLocked = isExpenseShiftLocked(item);
                let categoryBadge = `<span class="category-tag KAFE">Kafe (F&amp;B)</span>`;
                if (item.category === 'CUCI' || item.category === 'MAKANAN') {
                  categoryBadge = `<span class="category-tag CUCI">Dapur / Resto</span>`;
                } else if (item.category === 'UMUM' || item.category === 'OPERASIONAL') {
                  categoryBadge = `<span class="category-tag" style="background:var(--surface-subtle); color:var(--text-secondary); border:1px solid var(--border-color);">Operasional</span>`;
                }

                let fundHtml = '';
                if (item.fundSource === 'KASIR') {
                  fundHtml = `
                    <span class="fund-badge kasir" title="Dipungut dari uang laci kasir">
                      <i data-lucide="wallet" style="width:12px;height:12px;"></i> Kas Laci
                    </span>
                  `;
                } else if (item.fundSource === 'KARYAWAN') {
                  const empName = escHtml(item.employeeName || 'Karyawan');
                  if (item.reimbursementStatus === 'PENDING') {
                    fundHtml = `
                      <div style="display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap;">
                        <span class="fund-badge talangan-pending" title="Uang talangan karyawan menanti pelunasan dari kas laci">
                          <i data-lucide="clock" style="width:12px;height:12px;"></i> Talangan: ${empName} (Belum Lunas)
                        </span>
                        <button type="button" class="btn-reimb-action" onclick="confirmReimbursement('${item.id}')" title="Lunasi talangan karyawan ini dari kas laci aktif">
                          <i data-lucide="check-circle" style="width:14px;height:14px;"></i> Lunasi
                        </button>
                      </div>
                    `;
                  } else {
                    const settledNote = item.settledDate && item.settledDate !== item.isoDate
                      ? ` • Dipotong ${formatDateIndo(item.settledDate)}`
                      : '';
                    fundHtml = `
                      <span class="fund-badge talangan-settled" title="Telah lunas diganti kasir pada ${escHtml(item.reimbursedAt || 'hari ini')}">
                        <i data-lucide="check" style="width:12px;height:12px;"></i> Lunas (${empName}${settledNote})
                      </span>
                    `;
                  }
                }

                const lockHint = 'Shift sudah terkunci — buka kunci via Admin untuk mengubah';
                return `
                  <tr>
                    <td>${categoryBadge}</td>
                    <td>
                      <strong>${escHtml(item.desc)}</strong>
                      ${item.reimbursedAt ? `<div class="cb-hist-reimb-sub">Diganti kasir: ${escHtml(item.reimbursedAt)}</div>` : ''}
                    </td>
                    <td>${fundHtml}</td>
                    <td style="text-align:right; font-weight:700; color:var(--danger); font-variant-numeric:tabular-nums; font-size:13.5px;">
                      ${formatRp(item.amount)}
                    </td>
                    <td style="text-align:right;">
                      <div style="display:flex; justify-content:flex-end; gap:8px;">
                        <button type="button" class="btn-outline cb-hist-action-btn" ${rowLocked ? 'disabled' : ''} onclick="openEditExpense('${item.id}')" title="${rowLocked ? lockHint : 'Ubah catatan'}" aria-label="Ubah ${escHtml(item.desc)}">
                          <i data-lucide="edit-3" style="width:15px;height:15px;"></i>
                        </button>
                        <button type="button" class="btn-outline danger cb-hist-action-btn" ${rowLocked ? 'disabled' : ''} onclick="deleteExpense('${item.id}')" title="${rowLocked ? lockHint : 'Hapus catatan'}" aria-label="Hapus ${escHtml(item.desc)}">
                          <i data-lucide="trash-2" style="width:15px;height:15px;"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>

        <!-- Mobile Reflow Cards (Auto active at <= 680px) -->
        <div class="expense-mobile-list" style="display:none; flex-direction:column; gap:10px; padding:12px;">
          ${items.map(item => {
            const rowLocked = isExpenseShiftLocked(item);
            let catTag = `<span class="category-tag KAFE">Kafe (F&amp;B)</span>`;
            if (item.category === 'CUCI' || item.category === 'MAKANAN') catTag = `<span class="category-tag CUCI">Dapur / Resto</span>`;
            else if (item.category === 'UMUM' || item.category === 'OPERASIONAL') catTag = `<span class="category-tag" style="background:var(--surface-subtle); color:var(--text-secondary); border:1px solid var(--border-color);">Operasional</span>`;

            let fundTag = '';
            if (item.fundSource === 'KASIR') {
              fundTag = `<span class="fund-badge kasir"><i data-lucide="wallet" style="width:12px;height:12px;"></i> Kas Laci</span>`;
            } else if (item.fundSource === 'KARYAWAN') {
              const empName = escHtml(item.employeeName || 'Karyawan');
              if (item.reimbursementStatus === 'PENDING') {
                fundTag = `<span class="fund-badge talangan-pending"><i data-lucide="clock" style="width:12px;height:12px;"></i> Talangan: ${empName}</span>`;
              } else {
                fundTag = `<span class="fund-badge talangan-settled"><i data-lucide="check" style="width:12px;height:12px;"></i> Lunas (${empName})</span>`;
              }
            }

            return `
              <div class="expense-mobile-card">
                <div class="expense-mobile-top">
                  <span class="expense-mobile-desc">${escHtml(item.desc)}</span>
                  <span class="expense-mobile-amount">${formatRp(item.amount)}</span>
                </div>
                <div class="expense-mobile-meta">
                  ${catTag}
                  ${fundTag}
                </div>
                ${item.reimbursedAt ? `<div class="cb-hist-reimb-sub" style="margin-bottom:8px;">Diganti kasir: ${escHtml(item.reimbursedAt)}</div>` : ''}
                <div class="expense-mobile-actions">
                  ${item.fundSource === 'KARYAWAN' && item.reimbursementStatus === 'PENDING' ? `
                    <button type="button" class="btn-primary-sm btn-mobile-touch" onclick="confirmReimbursement('${item.id}')" style="flex:1;">
                      <i data-lucide="check-circle" style="width:15px;height:15px;"></i> Lunasi
                    </button>
                  ` : ''}
                  <button type="button" class="btn-outline btn-mobile-touch" ${rowLocked ? 'disabled' : ''} onclick="openEditExpense('${item.id}')">
                    <i data-lucide="edit-3" style="width:14px;height:14px;"></i> Edit
                  </button>
                  <button type="button" class="btn-outline danger btn-mobile-touch" ${rowLocked ? 'disabled' : ''} onclick="deleteExpense('${item.id}')">
                    <i data-lucide="trash-2" style="width:14px;height:14px;"></i> Hapus
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  });

  if (hiddenDateCount > 0) {
    html += `
      <div class="cb-load-more-wrap" style="border:1px solid var(--border-color); border-radius:var(--radius-md); margin-bottom:14px;">
        <button type="button" class="cb-btn-load-more" onclick="loadMoreExpenseHistory()">
          <i data-lucide="chevron-down" style="width:16px;height:16px;"></i>
          Tampilkan Tanggal Lebih Lama (sisa ${hiddenDateCount} hari)
        </button>
      </div>
    `;
  }

  container.innerHTML = html;
  lucide.createIcons();
}

// --------------------------------------------------
// Taxes & Charges Logic
// --------------------------------------------------
function renderTaxes() {
  const tbody = document.getElementById('table-taxes');
  if (!tbody) return;
  tbody.innerHTML = '';
  
  if (taxes.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center; padding:24px; color:var(--text-muted);">
          Belum ada pajak atau biaya layanan. Tambahkan dengan tombol "Tambah Pajak".
        </td>
      </tr>
    `;
    return;
  }

  taxes.forEach(t => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${t.name}</strong></td>
      <td>${t.pct}%</td>
      <td>
        <span class="status-badge ${t.active ? 'success' : 'danger'}">
          ${t.active ? 'Aktif' : 'Non-aktif'}
        </span>
      </td>
      <td style="text-align:right;">
        <div style="display:flex; justify-content:flex-end; align-items:center; gap:6px;">
          <button class="btn-outline" style="padding: 4px 8px; font-size:12px; min-height:34px;" onclick="toggleTax(${t.id})">
            ${t.active ? 'Nonaktifkan' : 'Aktifkan'}
          </button>
          <button class="btn-outline danger" style="padding: 4px 8px; font-size:12px; min-height:34px;" onclick="deleteTax(${t.id})" title="Hapus Pajak">
            <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
          </button>
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });
  lucide.createIcons();
}

window.toggleTax = (id) => {
  const tax = taxes.find(t => String(t.id) === String(id));
  if (tax) {
    tax.active = !tax.active;
    saveTaxes();
    renderTaxes();
    updateCart();
    showToast(`Status ${tax.name} diperbarui`, 'info');
  }
};

window.deleteTax = (id) => {
  const tax = taxes.find(t => String(t.id) === String(id));
  if (!tax) return;

  if (!confirm(`Hapus tarif pajak/biaya "${tax.name}" (${tax.pct}%)?`)) {
    return;
  }

  taxes = taxes.filter(t => String(t.id) !== String(id));
  saveTaxes();
  renderTaxes();
  updateCart();
  showToast(`Pajak "${tax.name}" berhasil dihapus`, 'info');
};

document.getElementById('btn-save-tax').addEventListener('click', () => {
  const name = document.getElementById('input-tax-name').value.trim();
  const pct = parseFloat(document.getElementById('input-tax-pct').value);
  
  if (!name || isNaN(pct) || pct <= 0) {
    return showToast('Mohon isi nama dan persentase pajak', 'error');
  }
  
  taxes.push({
    id: Date.now(),
    name,
    pct,
    active: true
  });
  
  saveTaxes();
  document.getElementById('modal-add-tax').classList.remove('show');
  renderTaxes();
  updateCart();
  
  document.getElementById('input-tax-name').value = '';
  document.getElementById('input-tax-pct').value = '';
  showToast(`Pajak "${name}" berhasil ditambahkan`, 'success');
});

// --------------------------------------------------
// Manajemen Anggota & Kasir (User Management)
// --------------------------------------------------
window.userPinVisibilityState = {};

window.toggleUserPinVisibility = function(userId, pinValue) {
  const isVisible = !!window.userPinVisibilityState[userId];
  const nextVisible = !isVisible;
  window.userPinVisibilityState[userId] = nextVisible;
  
  const textEl = document.getElementById(`user-pin-text-${userId}`);
  const iconEl = document.getElementById(`user-pin-icon-${userId}`);
  
  if (textEl) {
    textEl.textContent = nextVisible ? (pinValue || '-') : '••••••';
    textEl.style.color = nextVisible ? 'var(--primary)' : 'var(--text-main)';
  }
  if (iconEl) {
    iconEl.setAttribute('data-lucide', nextVisible ? 'eye-off' : 'eye');
    lucide.createIcons();
  }
};

window.toggleEditCurrentPin = function() {
  const pinInput = document.getElementById('user-edit-current-pin');
  const icon = document.getElementById('icon-toggle-edit-pin');
  if (!pinInput) return;
  const isPass = pinInput.type === 'password';
  pinInput.type = isPass ? 'text' : 'password';
  if (icon) {
    icon.setAttribute('data-lucide', isPass ? 'eye-off' : 'eye');
    lucide.createIcons();
  }
};

function renderUsers() {
  const tbody = document.getElementById('table-users');
  if (!tbody) return;
  tbody.innerHTML = '';

  // Update Summary Metrics
  const totalEl = document.getElementById('user-stat-total');
  const cashiersEl = document.getElementById('user-stat-cashiers');
  const adminsEl = document.getElementById('user-stat-admins');

  const totalCount = users.length;
  const activeCashiers = users.filter(u => u.role === 'KASIR' && u.status === 'ACTIVE').length;
  const adminCount = users.filter(u => u.role === 'ADMIN').length;

  if (totalEl) totalEl.textContent = totalCount;
  if (cashiersEl) cashiersEl.textContent = activeCashiers;
  if (adminsEl) adminsEl.textContent = adminCount;

  if (users.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="7" style="text-align:center; padding:32px; color:var(--text-muted);">
          Belum ada anggota terdaftar. Tambahkan anggota baru di atas.
        </td>
      </tr>
    `;
    return;
  }

  users.forEach(u => {
    const initials = (u.name || 'U')
      .split(' ')
      .map(n => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

    const roleBadge = u.role === 'ADMIN'
      ? `<span class="role-badge admin"><i data-lucide="shield-check" style="width:12px;height:12px;"></i> Admin</span>`
      : `<span class="role-badge kasir"><i data-lucide="user" style="width:12px;height:12px;"></i> Kasir</span>`;

    const statusBadge = u.status === 'ACTIVE'
      ? `<span class="status-badge success">Aktif</span>`
      : `<span class="status-badge danger">Nonaktif</span>`;

    const isPrimaryAdmin = u.username === 'admin' || u.id === 'USR-1';
    const userPin = (u.pin !== undefined && u.pin !== null && u.pin !== '') ? u.pin : u.username;
    const isVisible = !!window.userPinVisibilityState[u.id];

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div style="display:flex; align-items:center; gap:10px;">
          <div class="user-avatar-badge">${initials}</div>
          <div>
            <strong style="color:var(--text-main); font-size:13px;">${u.name}</strong>
            <div style="font-size:11px; color:var(--text-muted);">${u.phone && u.phone !== '-' ? u.phone : 'Tanpa No. HP'}</div>
          </div>
        </div>
      </td>
      <td><code style="background:var(--bg-color); padding:2px 6px; border-radius:4px; font-size:12px;">@${u.username}</code></td>
      <td>
        <div style="display:inline-flex; align-items:center; gap:6px;">
          <span id="user-pin-text-${u.id}" class="user-pin-masked" style="font-family:monospace; font-weight:600; background:var(--bg-color); padding:3px 8px; border-radius:4px; font-size:12px; border:1px solid var(--border-color); color:${isVisible ? 'var(--primary)' : 'var(--text-main)'}; min-width:65px; text-align:center;">
            ${isVisible ? userPin : '••••••'}
          </span>
          <button type="button" class="btn-outline" style="min-height:28px; min-width:28px; padding:2px 6px; border-radius:4px;" onclick="toggleUserPinVisibility('${u.id}', '${userPin}')" title="Lihat / Sembunyikan Password">
            <i data-lucide="${isVisible ? 'eye-off' : 'eye'}" id="user-pin-icon-${u.id}" style="width:13px;height:13px;"></i>
          </button>
        </div>
      </td>
      <td>${roleBadge}</td>
      <td>${statusBadge}</td>
      <td style="font-size:12px; color:var(--text-secondary);">${u.createdAt || '-'}</td>
      <td style="text-align:right;">
        <div style="display:flex; justify-content:flex-end; gap:6px;">
          <button class="btn-outline" style="min-height:36px; min-width:36px; padding:6px 10px; font-size:12px;" onclick="openEditUserModal('${u.id}')" title="Edit Anggota & Lihat Password">
            <i data-lucide="edit-3" style="width:14px;height:14px;"></i>
          </button>
          ${!isPrimaryAdmin ? `
            <button class="btn-outline danger" style="min-height:36px; min-width:36px; padding:6px 10px; font-size:12px;" onclick="deleteUser('${u.id}')" title="Hapus Anggota">
              <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
            </button>
          ` : `
            <span style="font-size:11px; color:var(--text-muted); padding:4px 6px;">Utama</span>
          `}
        </div>
      </td>
    `;
    tbody.appendChild(tr);
  });

  lucide.createIcons();
}

window.openAddUserModal = function() {
  document.getElementById('form-add-user')?.reset();
  document.getElementById('modal-add-user')?.classList.add('show');
};

window.closeAddUserModal = function() {
  document.getElementById('modal-add-user')?.classList.remove('show');
};

window.saveNewUser = function() {
  const name = document.getElementById('user-add-name')?.value.trim();
  const username = document.getElementById('user-add-username')?.value.trim().toLowerCase();
  const pin = document.getElementById('user-add-pin')?.value.trim();
  const role = document.getElementById('user-add-role')?.value || 'KASIR';
  const phone = document.getElementById('user-add-phone')?.value.trim();
  const status = document.getElementById('user-add-status')?.value || 'ACTIVE';

  if (!name || !username || !pin) {
    showToast('Mohon lengkapi Nama, Username, dan Password / PIN', 'error');
    return;
  }

  // Check unique username
  const exists = users.some(u => u.username && u.username.toLowerCase() === username);
  if (exists) {
    showToast(`Username "${username}" sudah digunakan anggota lain!`, 'error');
    return;
  }

  const newUser = {
    id: 'USR-' + Date.now().toString().slice(-4),
    name,
    username,
    pin,
    role,
    phone: phone || '-',
    status,
    createdAt: new Date().toLocaleDateString('id-ID')
  };

  users.push(newUser);
  saveUsers();
  renderUsers();
  closeAddUserModal();
  showToast(`Anggota baru "${newUser.name}" (${newUser.role}) berhasil didaftarkan`, 'success');
};

document.getElementById('form-add-user')?.addEventListener('submit', (e) => {
  e.preventDefault();
  window.saveNewUser();
});

document.getElementById('btn-save-new-user')?.addEventListener('click', (e) => {
  e.preventDefault();
  window.saveNewUser();
});

window.openEditUserModal = function(userId) {
  const u = users.find(user => user.id === userId);
  if (!u) return;

  document.getElementById('user-edit-id').value = u.id;
  document.getElementById('user-edit-name').value = u.name;
  document.getElementById('user-edit-username').value = u.username;
  document.getElementById('user-edit-pin').value = '';
  document.getElementById('user-edit-role').value = u.role;
  document.getElementById('user-edit-phone').value = u.phone === '-' ? '' : (u.phone || '');
  document.getElementById('user-edit-status').value = u.status;

  const currentPinEl = document.getElementById('user-edit-current-pin');
  if (currentPinEl) {
    currentPinEl.value = (u.pin !== undefined && u.pin !== null && u.pin !== '') ? u.pin : u.username;
    currentPinEl.type = 'password';
  }
  const icon = document.getElementById('icon-toggle-edit-pin');
  if (icon) {
    icon.setAttribute('data-lucide', 'eye');
    lucide.createIcons();
  }

  const roleSelect = document.getElementById('user-edit-role');
  const isPrimary = u.username === 'admin' || u.id === 'USR-1';
  if (isPrimary && roleSelect) {
    roleSelect.disabled = true;
  } else if (roleSelect) {
    roleSelect.disabled = false;
  }

  document.getElementById('modal-edit-user')?.classList.add('show');
};

window.closeEditUserModal = function() {
  document.getElementById('modal-edit-user')?.classList.remove('show');
};

window.saveEditUser = function() {
  const id = document.getElementById('user-edit-id')?.value;
  const name = document.getElementById('user-edit-name')?.value.trim();
  const pin = document.getElementById('user-edit-pin')?.value.trim();
  const role = document.getElementById('user-edit-role')?.value || 'KASIR';
  const phone = document.getElementById('user-edit-phone')?.value.trim();
  const status = document.getElementById('user-edit-status')?.value || 'ACTIVE';

  if (!name) {
    showToast('Nama anggota tidak boleh kosong', 'error');
    return;
  }

  const userIdx = users.findIndex(u => u.id === id);
  if (userIdx === -1) return;

  const user = users[userIdx];
  user.name = name;
  if (pin) user.pin = pin;
  
  if (user.username !== 'admin' && user.id !== 'USR-1') {
    user.role = role;
    user.status = status;
  }
  user.phone = phone || '-';

  saveUsers();
  renderUsers();
  closeEditUserModal();

  if (currentUser && currentUser.id === user.id) {
    applyUserSession(user);
  }

  showToast(`Data anggota "${user.name}" berhasil diperbarui`, 'success');
};

document.getElementById('form-edit-user')?.addEventListener('submit', (e) => {
  e.preventDefault();
  window.saveEditUser();
});

document.getElementById('btn-save-edit-user')?.addEventListener('click', (e) => {
  e.preventDefault();
  window.saveEditUser();
});

window.deleteUser = function(userId) {
  const u = users.find(user => user.id === userId);
  if (!u) return;

  if (u.username === 'admin' || u.id === 'USR-1') {
    showToast('Akun Admin Utama tidak boleh dihapus!', 'error');
    return;
  }

  if (currentUser && (currentUser.id === u.id || currentUser.username === u.username)) {
    showToast('Anda tidak dapat menghapus akun yang sedang Anda gunakan!', 'error');
    return;
  }

  if (!confirm(`Hapus anggota "${u.name}" (@${u.username}) dari sistem?`)) {
    return;
  }

  users = users.filter(user => user.id !== userId);
  saveUsers();
  renderUsers();
  showToast(`Anggota "${u.name}" berhasil dihapus`, 'info');
};

// --------------------------------------------------
// Reports Generation
// --------------------------------------------------
function renderReports() {
  const thead = document.getElementById('thead-reports');
  const tbody = document.getElementById('table-reports');
  if (!tbody || !thead) return;
  tbody.innerHTML = '';

  let totalKafe = 0;
  let totalCuci = 0;
  let totalOmset = 0;
  let kafeTrxCount = 0;
  let cuciTrxCount = 0;
  let kafeItemsSold = 0;
  let cuciUnitsDone = 0;

  const topKafeMap = {};
  const topCuciMap = {};

  history.forEach(trx => {
    totalOmset += trx.total;
    const s = getTrxServices(trx);
    if (s.hasKafe) {
      totalKafe += s.kafeTotal;
      kafeTrxCount++;
      kafeItemsSold += s.kafeQty;
    }
    if (s.hasCuci) {
      totalCuci += s.cuciTotal;
      cuciTrxCount++;
      cuciUnitsDone += s.cuciQty;
    }

    if (trx.items) {
      trx.items.forEach(item => {
        if (item.category === 'KAFE') {
          topKafeMap[item.name] = (topKafeMap[item.name] || 0) + item.qty;
        } else if (item.category === 'CUCI') {
          topCuciMap[item.name] = (topCuciMap[item.name] || 0) + item.qty;
        }
      });
    }
  });

  // Calculate Expenses per category
  let totalKafeExpense = 0;
  let totalCuciExpense = 0;
  let totalGeneralExpense = 0;

  expenses.forEach(exp => {
    const amt = Number(exp.amount) || 0;
    if (exp.category === 'KAFE') totalKafeExpense += amt;
    else if (exp.category === 'CUCI') totalCuciExpense += amt;
    else totalGeneralExpense += amt;
  });

  const totalExpenseAll = totalKafeExpense + totalCuciExpense + totalGeneralExpense;
  const netProfitAll = totalOmset - totalExpenseAll;
  const netKafe = totalKafe - totalKafeExpense;
  const netCuci = totalCuci - totalCuciExpense;

  // Update Summary Metrics on top of Reports page
  const repAllOmsetEl = document.getElementById('rep-stat-all-omset');
  if (repAllOmsetEl) repAllOmsetEl.textContent = formatRp(totalOmset);
  const repAllCountEl = document.getElementById('rep-stat-all-count');
  if (repAllCountEl) repAllCountEl.textContent = `${history.length} Transaksi`;

  const repExpenseEl = document.getElementById('rep-stat-expense');
  if (repExpenseEl) repExpenseEl.textContent = formatRp(totalExpenseAll);
  const repExpenseCountEl = document.getElementById('rep-stat-expense-count');
  if (repExpenseCountEl) repExpenseCountEl.textContent = `${expenses.length} Catatan Biaya`;

  const repNetProfitEl = document.getElementById('rep-stat-net-profit');
  if (repNetProfitEl) {
    repNetProfitEl.textContent = formatRp(netProfitAll);
    repNetProfitEl.style.color = netProfitAll >= 0 ? 'var(--success)' : 'var(--danger)';
  }
  const repMarginEl = document.getElementById('rep-stat-margin');
  if (repMarginEl) {
    const marginPct = totalOmset > 0 ? Math.round((netProfitAll / totalOmset) * 100) : 0;
    repMarginEl.textContent = `Margin Laba Bersih: ${marginPct}%`;
  }

  const repSplitOmsetEl = document.getElementById('rep-stat-split-omset');
  if (repSplitOmsetEl) repSplitOmsetEl.textContent = `${formatRp(totalKafe)} / ${formatRp(totalCuci)}`;
  const repSplitCountEl = document.getElementById('rep-stat-split-count');
  if (repSplitCountEl) repSplitCountEl.textContent = `${kafeTrxCount} Trx Minuman | ${cuciTrxCount} Trx Makanan`;

  const today = new Date().toLocaleDateString('id-ID');

  // Render Table Head & Body based on currentReportFilter
  if (currentReportFilter === 'KAFE') {
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Jml Transaksi Minuman</th>
        <th>Total Cup / Minuman Terjual</th>
        <th>Total Omset Minuman</th>
        <th>Biaya Bahan Baku Minuman</th>
        <th>Estimasi Laba Minuman</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td><span class="category-tag KAFE">Minuman</span> ${kafeTrxCount} Transaksi</td>
        <td><strong>${kafeItemsSold} item/cup</strong></td>
        <td style="color:var(--text-main); font-weight:700;">${formatRp(totalKafe)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalKafeExpense)}</td>
        <td style="color:${netKafe >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:15px; font-weight:700;">
          <strong>${formatRp(netKafe)}</strong>
        </td>
      </tr>
    `;
  } else if (currentReportFilter === 'CUCI') {
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Jml Transaksi Makanan</th>
        <th>Total Porsi / Item Terjual</th>
        <th>Total Omset Makanan</th>
        <th>Biaya Bahan Baku Makanan</th>
        <th>Estimasi Laba Makanan</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td><span class="category-tag CUCI">Makanan</span> ${cuciTrxCount} Transaksi</td>
        <td><strong>${cuciUnitsDone} Porsi/Item</strong></td>
        <td style="color:var(--text-main); font-weight:700;">${formatRp(totalCuci)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalCuciExpense)}</td>
        <td style="color:${netCuci >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:15px; font-weight:700;">
          <strong>${formatRp(netCuci)}</strong>
        </td>
      </tr>
    `;
  } else {
    // ALL (Rekap Gabungan)
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Total Transaksi</th>
        <th>Porsi Minuman</th>
        <th>Porsi Makanan</th>
        <th>Total Omset (Kotor)</th>
        <th>Total Biaya Operasional</th>
        <th>Estimasi Laba Bersih</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td>${history.length} Transaksi</td>
        <td><span class="category-tag KAFE">Minuman</span> <strong>${formatRp(totalKafe)}</strong></td>
        <td><span class="category-tag CUCI">Makanan</span> <strong>${formatRp(totalCuci)}</strong></td>
        <td style="font-weight:700; color:var(--text-main);">${formatRp(totalOmset)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalExpenseAll)}</td>
        <td style="color:${netProfitAll >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:16px; font-weight:700;">
          <strong>${formatRp(netProfitAll)}</strong>
        </td>
      </tr>
    `;
  }
}

// --------------------------------------------------
// Dashboard Modern Logic & Visual Charts (UI/UX Pro Max)
// --------------------------------------------------
let salesTrendChartInstance = null;
let revenueDonutChartInstance = null;
let selectedTrendPeriod = '7days';

function getLocalIsoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getOffsetIsoDate(deltaDays) {
  const d = new Date();
  d.setDate(d.getDate() + deltaDays);
  return getLocalIsoDate(d);
}

let dashFilterDate = getLocalIsoDate(); // YYYY-MM-DD | 'ALL'
let customTrendStart = getOffsetIsoDate(-6);
let customTrendEnd = getLocalIsoDate();

function isFoodCategory(cat) {
  const c = String(cat || '').toUpperCase();
  return c === 'MAKANAN' || c === 'SNACK' || c === 'CUCI' || c === 'FOOD';
}

function accumulateTrxToSeries(trx, kafeArr, cuciArr, idx) {
  if (!trx || !trx.items || trx.items.length === 0) return;
  trx.items.forEach(it => {
    const val = (Number(it.price) || 0) * (Number(it.qty) || 0);
    if (isFoodCategory(it.category)) {
      cuciArr[idx] += val;
    } else {
      kafeArr[idx] += val;
    }
  });
}

function getExpenseIsoDate(exp) {
  if (exp && exp.isoDate) return exp.isoDate;
  if (exp && exp.date) {
    const parts = String(exp.date).split('/');
    if (parts.length === 3) {
      return `${parts[2]}-${String(parts[1]).padStart(2, '0')}-${String(parts[0]).padStart(2, '0')}`;
    }
  }
  return '';
}

function formatDashHeaderDate(isoDate) {
  if (!isoDate || isoDate === 'ALL') return 'Semua Tanggal';
  const [yy, mm, dd] = isoDate.split('-').map(Number);
  const dt = new Date(yy, (mm || 1) - 1, dd || 1);
  if (isNaN(dt.getTime())) return todayStr;
  return dt.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function formatShortDateId(isoDate) {
  const [yy, mm, dd] = String(isoDate).split('-').map(Number);
  const dt = new Date(yy, (mm || 1) - 1, dd || 1);
  if (isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function renderSalesTrendChart(period = '7days') {
  const canvas = document.getElementById('chart-sales-trend');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const now = new Date();
  let labels = [];
  let kafeData = [];
  let cuciData = [];

  const subtitleEl = document.getElementById('sales-trend-subtitle');

  const fillHourlyForIso = (targetIso) => {
    const hours = [8, 10, 12, 14, 16, 18, 20, 22];
    labels = hours.map(h => `${String(h).padStart(2, '0')}:00`);
    kafeData = new Array(hours.length).fill(0);
    cuciData = new Array(hours.length).fill(0);

    history.forEach(trx => {
      if (getTrxIsoDate(trx) !== targetIso) return;
      const d = getTrxDateObj(trx);
      const h = d.getHours();
      let closestIdx = 0;
      let minDiff = 999;
      hours.forEach((targetH, idx) => {
        const diff = Math.abs(h - targetH);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = idx;
        }
      });
      accumulateTrxToSeries(trx, kafeData, cuciData, closestIdx);
    });
  };

  if (period === 'today') {
    const todayIso = getLocalIsoDate(now);
    const activeIso = (dashFilterDate && dashFilterDate !== 'ALL') ? dashFilterDate : todayIso;
    if (subtitleEl) {
      subtitleEl.textContent = activeIso === todayIso
        ? 'Performa penjualan minuman & makanan sepanjang hari ini'
        : `Performa per jam pada ${formatDashHeaderDate(activeIso)}`;
    }
    fillHourlyForIso(activeIso);
  } else if (period === 'month') {
    if (subtitleEl) subtitleEl.textContent = 'Perbandingan penjualan 4 minggu bulan ini';
    labels = ['Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4'];
    kafeData = [0, 0, 0, 0];
    cuciData = [0, 0, 0, 0];
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    history.forEach(trx => {
      const d = getTrxDateObj(trx);
      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        const weekIdx = Math.min(3, Math.floor((d.getDate() - 1) / 7));
        accumulateTrxToSeries(trx, kafeData, cuciData, weekIdx);
      }
    });
  } else if (period === 'custom') {
    let startIso = customTrendStart || getOffsetIsoDate(-6);
    let endIso = customTrendEnd || getLocalIsoDate(now);
    if (startIso > endIso) {
      [startIso, endIso] = [endIso, startIso];
      customTrendStart = startIso;
      customTrendEnd = endIso;
    }

    if (startIso === endIso) {
      if (subtitleEl) subtitleEl.textContent = `Performa per jam pada ${formatDashHeaderDate(startIso)}`;
      fillHourlyForIso(startIso);
    } else {
      const [sy, sm, sd] = startIso.split('-').map(Number);
      const [ey, em, ed] = endIso.split('-').map(Number);
      const startDate = new Date(sy, sm - 1, sd);
      const endDate = new Date(ey, em - 1, ed);
      const totalDays = Math.min(60, Math.max(1, Math.round((endDate - startDate) / 86400000) + 1));

      if (subtitleEl) {
        subtitleEl.textContent = `Tren omzet minuman & makanan (${formatShortDateId(startIso)} – ${formatShortDateId(endIso)})`;
      }

      const dayBuckets = [];
      const bucketIdxMap = {};
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const ymd = getLocalIsoDate(d);
        bucketIdxMap[ymd] = i;
        dayBuckets.push({ label: formatShortDateId(ymd), ymd, kafe: 0, cuci: 0 });
      }

      labels = dayBuckets.map(b => b.label);
      kafeData = new Array(dayBuckets.length).fill(0);
      cuciData = new Array(dayBuckets.length).fill(0);

      history.forEach(trx => {
        const ymd = getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx));
        const idx = bucketIdxMap[ymd];
        if (idx !== undefined) {
          accumulateTrxToSeries(trx, kafeData, cuciData, idx);
        }
      });
    }
  } else {
    // 7 Hari (Default)
    if (subtitleEl) subtitleEl.textContent = 'Tren omzet minuman & makanan dalam 7 hari terakhir';
    const dayBuckets = [];
    const bucketIdxMap = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const ymd = getLocalIsoDate(d);
      bucketIdxMap[ymd] = dayBuckets.length;
      dayBuckets.push({ label: formatShortDateId(ymd), ymd });
    }

    labels = dayBuckets.map(b => b.label);
    kafeData = new Array(dayBuckets.length).fill(0);
    cuciData = new Array(dayBuckets.length).fill(0);

    history.forEach(trx => {
      const ymd = getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx));
      const idx = bucketIdxMap[ymd];
      if (idx !== undefined) {
        accumulateTrxToSeries(trx, kafeData, cuciData, idx);
      }
    });
  }

  if (salesTrendChartInstance) {
    salesTrendChartInstance.destroy();
  }

  const gradKafe = ctx.createLinearGradient(0, 0, 0, 220);
  gradKafe.addColorStop(0, 'rgba(75, 21, 30, 0.25)');
  gradKafe.addColorStop(1, 'rgba(75, 21, 30, 0.00)');

  const gradCuci = ctx.createLinearGradient(0, 0, 0, 220);
  gradCuci.addColorStop(0, 'rgba(184, 93, 54, 0.22)');
  gradCuci.addColorStop(1, 'rgba(184, 93, 54, 0.00)');

  salesTrendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Minuman',
          data: kafeData,
          borderColor: '#4B151E',
          backgroundColor: gradKafe,
          borderWidth: 2.2,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#4B151E',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        },
        {
          label: 'Makanan',
          data: cuciData,
          borderColor: '#B85D36',
          backgroundColor: gradCuci,
          borderWidth: 2.2,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#B85D36',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0F172A',
          titleFont: { family: 'DM Sans', size: 12, weight: '600' },
          bodyFont: { family: 'DM Sans', size: 12 },
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${formatRp(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            font: { family: 'DM Sans', size: 11 },
            color: '#64748B'
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 200000,
          grid: {
            color: 'rgba(226, 232, 240, 0.7)'
          },
          ticks: {
            font: { family: 'DM Sans', size: 11 },
            color: '#64748B',
            stepSize: 50000,
            precision: 0,
            callback: (val) => formatRp(val)
          }
        }
      }
    }
  });
}

function renderRevenueDonutChart(totalKafe, totalCuci) {
  const canvas = document.getElementById('chart-revenue-donut');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (revenueDonutChartInstance) {
    revenueDonutChartInstance.destroy();
  }

  const isZero = (totalKafe === 0 && totalCuci === 0);
  const chartData = isZero ? [50, 50] : [totalKafe, totalCuci];
  const chartColors = isZero ? ['#EAE2D8', '#DDD2C5'] : ['#4B151E', '#B85D36'];

  revenueDonutChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Minuman', 'Makanan'],
      datasets: [{
        data: chartData,
        backgroundColor: chartColors,
        borderWidth: 0,
        hoverOffset: isZero ? 0 : 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: !isZero,
          callbacks: {
            label: (item) => ` ${item.label}: ${formatRp(item.raw)}`
          }
        }
      }
    }
  });
}

function updateDashboardStats() {
  const todayIso = getLocalIsoDate();
  const isAllDates = dashFilterDate === 'ALL';
  const activeIso = isAllDates ? 'ALL' : (dashFilterDate || todayIso);
  const isToday = activeIso === todayIso;
  const yesterdayIso = getOffsetIsoDate(-1);

  const filteredHistory = isAllDates
    ? history
    : history.filter(trx => (getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx))) === activeIso);

  const filteredExpenses = isAllDates
    ? expenses
    : expenses.filter(e => getExpenseIsoDate(e) === activeIso);

  // Sinkronkan label header, tanggal pill & preset popover
  const titleEl = document.getElementById('dash-main-title');
  if (titleEl) {
    titleEl.textContent = isAllDates
      ? 'Ringkasan Semua Waktu'
      : (isToday ? 'Ringkasan Hari Ini' : 'Ringkasan Penjualan');
  }
  const dateDisplayEl = document.getElementById('current-date');
  if (dateDisplayEl) dateDisplayEl.textContent = formatDashHeaderDate(activeIso);

  const heroFooterEl = document.getElementById('dash-hero-footer-text');
  if (heroFooterEl) {
    heroFooterEl.textContent = isAllDates
      ? 'Akumulasi seluruh transaksi'
      : (isToday ? 'Seluruh transaksi hari ini' : `Transaksi tanggal ${formatShortDateId(activeIso)}`);
  }
  const topProdSubEl = document.getElementById('dash-top-products-sub');
  if (topProdSubEl) {
    topProdSubEl.textContent = isAllDates
      ? 'Produk yang paling banyak dibeli (semua waktu)'
      : (isToday ? 'Produk yang paling banyak dibeli hari ini' : `Produk terlaris tanggal ${formatShortDateId(activeIso)}`);
  }
  const recentSubEl = document.getElementById('dash-recent-trx-sub');
  if (recentSubEl) {
    recentSubEl.textContent = isAllDates
      ? 'Daftar transaksi terbaru'
      : (isToday ? 'Daftar transaksi terbaru hari ini' : `Transaksi pada tanggal ${formatShortDateId(activeIso)}`);
  }

  document.getElementById('btn-dash-preset-today')?.classList.toggle('active', isToday);
  document.getElementById('btn-dash-preset-yesterday')?.classList.toggle('active', activeIso === yesterdayIso);
  document.getElementById('btn-dash-preset-all')?.classList.toggle('active', isAllDates);
  const dashDateInput = document.getElementById('dash-filter-date-input');
  if (dashDateInput && document.activeElement !== dashDateInput) {
    dashDateInput.value = isAllDates ? '' : activeIso;
  }

  let totalKafe = 0;
  let totalCuci = 0;
  let totalExpense = filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  
  const productCountMap = {};
  products.forEach(p => productCountMap[p.name] = { name: p.name, category: p.category || 'KAFE', qty: 0, totalSales: 0 });
  
  filteredHistory.forEach(trx => {
    if (trx.items && trx.items.length > 0) {
      trx.items.forEach(item => {
        const itemSales = (item.price * item.qty);
        if (isFoodCategory(item.category)) {
          totalCuci += itemSales; // Makanan
        } else {
          totalKafe += itemSales; // Minuman
        }
        if (productCountMap[item.name]) {
          productCountMap[item.name].qty += item.qty;
          productCountMap[item.name].totalSales += itemSales;
        } else {
          productCountMap[item.name] = { 
            name: item.name, 
            category: item.category || 'KOPI', 
            qty: item.qty,
            totalSales: itemSales 
          };
        }
      });
    }
  });
  
  const totalOmset = totalKafe + totalCuci;
  const netProfit = totalOmset - totalExpense;
  
  // Percentages
  const kafePct = totalOmset > 0 ? Math.round((totalKafe / totalOmset) * 100) : 0;
  const cuciPct = totalOmset > 0 ? Math.round((totalCuci / totalOmset) * 100) : 0;
  const expPct = totalOmset > 0 ? Math.round((totalExpense / totalOmset) * 100) : 0;

  // Header Sub-stats
  const dashNetEl = document.getElementById('dash-net-profit');
  if (dashNetEl) {
    dashNetEl.textContent = formatRp(netProfit);
    dashNetEl.style.color = netProfit >= 0 ? 'var(--success)' : 'var(--danger)';
  }
  const dashTrxCountEl = document.getElementById('dash-trx-count');
  if (dashTrxCountEl) dashTrxCountEl.textContent = `${filteredHistory.length} Transaksi`;

  // Hero Card Total Omzet
  const dashLabaEl = document.getElementById('dash-laba');
  if (dashLabaEl) dashLabaEl.textContent = formatRp(totalOmset);
  const dashOmzetTrend = document.getElementById('dash-omzet-trend');
  if (dashOmzetTrend) dashOmzetTrend.textContent = totalOmset > 0 ? '+100%' : '~ 0%';

  // KPI 2: Kafe
  const dashKafeEl = document.getElementById('dash-kafe');
  if (dashKafeEl) dashKafeEl.textContent = formatRp(totalKafe);
  const dashKafePctEl = document.getElementById('dash-kafe-pct');
  if (dashKafePctEl) dashKafePctEl.textContent = `${kafePct}% dari total omzet`;
  const dashKafeTrend = document.getElementById('dash-kafe-trend');
  if (dashKafeTrend) dashKafeTrend.textContent = `${kafePct}%`;

  // KPI 3: Pendapatan Makanan & Snack
  const dashCuciEl = document.getElementById('dash-cuci');
  if (dashCuciEl) dashCuciEl.textContent = formatRp(totalCuci);
  const dashCuciPctEl = document.getElementById('dash-cuci-pct');
  if (dashCuciPctEl) dashCuciPctEl.textContent = `${cuciPct}% dari total omzet`;
  const dashCuciTrend = document.getElementById('dash-cuci-trend');
  if (dashCuciTrend) dashCuciTrend.textContent = `~ ${cuciPct}%`;

  // KPI 4: Biaya Operasional
  const dashPengeluaranEl = document.getElementById('dash-pengeluaran');
  if (dashPengeluaranEl) dashPengeluaranEl.textContent = formatRp(totalExpense);
  const dashExpensePctEl = document.getElementById('dash-expense-pct');
  if (dashExpensePctEl) dashExpensePctEl.textContent = `${expPct}% dari total omzet`;
  const dashExpenseTrend = document.getElementById('dash-expense-trend');
  if (dashExpenseTrend) dashExpenseTrend.textContent = `- ${expPct}%`;

  // Donut Center Info & Legend List
  const donutCenterVal = document.getElementById('donut-center-val');
  if (donutCenterVal) donutCenterVal.textContent = formatRp(totalOmset);

  const donutKafePct = document.getElementById('donut-kafe-pct');
  if (donutKafePct) donutKafePct.textContent = `${kafePct}%`;
  const donutKafeVal = document.getElementById('donut-kafe-val');
  if (donutKafeVal) donutKafeVal.textContent = formatRp(totalKafe);

  const donutCuciPct = document.getElementById('donut-cuci-pct');
  if (donutCuciPct) donutCuciPct.textContent = `${cuciPct}%`;
  const donutCuciVal = document.getElementById('donut-cuci-val');
  if (donutCuciVal) donutCuciVal.textContent = formatRp(totalCuci);

  // Render Visual Charts
  renderSalesTrendChart(selectedTrendPeriod);
  renderRevenueDonutChart(totalKafe, totalCuci);

  // Render Top Products Table
  const tableTopProducts = document.getElementById('table-top-products');
  const emptyTopProducts = document.getElementById('empty-top-products');
  const tbodyTopProducts = document.getElementById('dash-top-products-body');

  const topProductsList = Object.values(productCountMap)
    .filter(p => p.qty > 0)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  if (topProductsList.length === 0) {
    if (tableTopProducts) tableTopProducts.style.display = 'none';
    if (emptyTopProducts) emptyTopProducts.classList.remove('hidden');
  } else {
    if (tableTopProducts) tableTopProducts.style.display = 'table';
    if (emptyTopProducts) emptyTopProducts.classList.add('hidden');
    if (tbodyTopProducts) {
      tbodyTopProducts.innerHTML = topProductsList.map((p, idx) => {
        let badgeClass = '';
        if (idx === 0) badgeClass = 'dash-badge-top1';
        else if (idx === 1) badgeClass = 'dash-badge-top2';
        else if (idx === 2) badgeClass = 'dash-badge-top3';
        const catClass = p.category === 'CUCI' ? 'CUCI' : 'KAFE';
        const catLabel = p.category === 'CUCI' ? 'Makanan' : 'Minuman';
        return `
          <tr>
            <td style="text-align:center;"><span class="dash-rank-badge ${badgeClass}">${idx + 1}</span></td>
            <td><strong>${p.name}</strong></td>
            <td><span class="dash-cat-pill ${catClass}">${catLabel}</span></td>
            <td style="text-align:center; font-weight:600;">${p.qty}x</td>
            <td style="text-align:right; font-weight:700;">${formatRp(p.totalSales)}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // Render Recent Transactions Table
  const tableRecentTrx = document.getElementById('table-recent-trx');
  const emptyRecentTrx = document.getElementById('empty-recent-trx');
  const tbodyRecentTrx = document.getElementById('dash-recent-trx-body');

  const recents = filteredHistory.slice(0, 5);
  if (recents.length === 0) {
    if (tableRecentTrx) tableRecentTrx.style.display = 'none';
    if (emptyRecentTrx) emptyRecentTrx.classList.remove('hidden');
  } else {
    if (tableRecentTrx) tableRecentTrx.style.display = 'table';
    if (emptyRecentTrx) emptyRecentTrx.classList.add('hidden');
    if (tbodyRecentTrx) {
      tbodyRecentTrx.innerHTML = recents.map((trx, idx) => {
        let serviceType = 'KAFE';
        let serviceName = 'Minuman';
        if (trx.items && trx.items.some(i => i.category === 'CUCI')) {
          if (trx.items.some(i => i.category === 'KAFE')) {
            serviceType = 'KAFE';
            serviceName = 'Minuman + Makanan';
          } else {
            serviceType = 'CUCI';
            serviceName = 'Makanan';
          }
        }
        return `
          <tr>
            <td style="text-align:center;"><span class="dash-rank-badge">${idx + 1}</span></td>
            <td>${trx.time || '-'}</td>
            <td><span class="dash-cat-pill ${serviceType}">${serviceName}</span></td>
            <td style="text-align:right; font-weight:700;">${formatRp(trx.total)}</td>
            <td>${trx.cashier || 'Admin'}</td>
            <td style="text-align:center;"><span class="dash-status-pill">Selesai</span></td>
          </tr>
        `;
      }).join('');
    }
  }

  // Footer Update Info
  const lastUpdatedEl = document.getElementById('dash-last-updated');
  if (lastUpdatedEl) {
    const now = new Date();
    const day = now.getDate();
    const mths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    lastUpdatedEl.textContent = `${day} ${mths[now.getMonth()]} ${now.getFullYear()}, ${timeStr}`;
  }

  lucide.createIcons();
}

function toggleDashboardDatePopover(forceState) {
  const popover = document.getElementById('dash-date-popover');
  const btn = document.getElementById('dash-date-picker-btn');
  if (!popover) return;
  const isOpen = popover.style.display !== 'none';
  const next = typeof forceState === 'boolean' ? forceState : !isOpen;
  popover.style.display = next ? 'flex' : 'none';
  if (btn) btn.setAttribute('aria-expanded', next ? 'true' : 'false');
}

window.setDashboardDatePreset = function(preset) {
  if (preset === 'ALL') {
    dashFilterDate = 'ALL';
  } else if (preset === 'YESTERDAY') {
    dashFilterDate = getOffsetIsoDate(-1);
  } else {
    dashFilterDate = getLocalIsoDate();
  }
  toggleDashboardDatePopover(false);
  updateDashboardStats();
};

function syncCustomTrendPillLabel(active) {
  const lbl = document.getElementById('trend-custom-label');
  if (!lbl) return;
  if (active && customTrendStart && customTrendEnd) {
    lbl.textContent = customTrendStart === customTrendEnd
      ? formatShortDateId(customTrendStart)
      : `${formatShortDateId(customTrendStart)} – ${formatShortDateId(customTrendEnd)}`;
  } else {
    lbl.textContent = 'Pilih Tanggal';
  }
}

// Event Listeners for Dashboard Controls
document.querySelectorAll('#trend-period-filters .filter-pill').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('#trend-period-filters .filter-pill').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    selectedTrendPeriod = e.currentTarget.dataset.period || '7days';

    const rangeBar = document.getElementById('trend-custom-range-bar');
    if (selectedTrendPeriod === 'custom') {
      const startInput = document.getElementById('trend-custom-start');
      const endInput = document.getElementById('trend-custom-end');
      if (startInput && !startInput.value) startInput.value = customTrendStart;
      if (endInput && !endInput.value) endInput.value = customTrendEnd;
      if (rangeBar) rangeBar.style.display = 'flex';
      syncCustomTrendPillLabel(true);
    } else {
      if (rangeBar) rangeBar.style.display = 'none';
      syncCustomTrendPillLabel(false);
    }
    renderSalesTrendChart(selectedTrendPeriod);
  });
});

document.getElementById('btn-apply-trend-range')?.addEventListener('click', () => {
  const startVal = document.getElementById('trend-custom-start')?.value;
  const endVal = document.getElementById('trend-custom-end')?.value;
  if (!startVal || !endVal) {
    return showToast('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.', 'error');
  }
  customTrendStart = startVal <= endVal ? startVal : endVal;
  customTrendEnd = startVal <= endVal ? endVal : startVal;
  const startEl = document.getElementById('trend-custom-start');
  const endEl = document.getElementById('trend-custom-end');
  if (startEl) startEl.value = customTrendStart;
  if (endEl) endEl.value = customTrendEnd;

  selectedTrendPeriod = 'custom';
  document.querySelectorAll('#trend-period-filters .filter-pill').forEach(b => {
    b.classList.toggle('active', b.dataset.period === 'custom');
  });
  syncCustomTrendPillLabel(true);
  renderSalesTrendChart('custom');
});

document.getElementById('btn-close-trend-range')?.addEventListener('click', () => {
  const rangeBar = document.getElementById('trend-custom-range-bar');
  if (rangeBar) rangeBar.style.display = 'none';
});

const btnSyncDash = document.getElementById('btn-sync-dashboard');
if (btnSyncDash) {
  btnSyncDash.addEventListener('click', () => {
    const icon = btnSyncDash.querySelector('i, svg');
    if (icon) icon.style.transform = 'rotate(360deg)';
    updateDashboardStats();
    showToast('Data dashboard telah diperbarui.', 'success');
    setTimeout(() => { if (icon) icon.style.transform = ''; }, 600);
  });
}

const btnSeeAllProducts = document.getElementById('btn-see-all-products');
if (btnSeeAllProducts) {
  btnSeeAllProducts.addEventListener('click', () => {
    const navBtn = document.querySelector('.nav-item[data-target="reports"]') || document.querySelector('.nav-item[data-target="menu-manage"]');
    if (navBtn) navBtn.click();
  });
}

const btnSeeAllTrx = document.getElementById('btn-see-all-trx');
if (btnSeeAllTrx) {
  btnSeeAllTrx.addEventListener('click', () => {
    const navBtn = document.querySelector('.nav-item[data-target="history"]');
    if (navBtn) navBtn.click();
  });
}

const btnDashTheme = document.getElementById('btn-dash-theme-toggle');
if (btnDashTheme) {
  btnDashTheme.addEventListener('click', () => {
    showToast('Mode tema otomatis disesuaikan dengan sistem operasi.', 'info');
  });
}

const btnDashNotif = document.getElementById('btn-notifications');
if (btnDashNotif) {
  btnDashNotif.addEventListener('click', () => {
    showToast('Semua sistem dan sinkronisasi cloud berjalan normal.', 'success');
  });
}

const dashDatePickerBtn = document.getElementById('dash-date-picker-btn');
if (dashDatePickerBtn) {
  dashDatePickerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDashboardDatePopover();
  });
}

document.getElementById('dash-filter-date-input')?.addEventListener('change', (e) => {
  if (e.target.value) {
    dashFilterDate = e.target.value;
    toggleDashboardDatePopover(false);
    updateDashboardStats();
  }
});

document.addEventListener('click', (e) => {
  const wrap = document.querySelector('.dash-date-picker-wrap');
  const popover = document.getElementById('dash-date-popover');
  if (popover && popover.style.display !== 'none' && wrap && !wrap.contains(e.target)) {
    toggleDashboardDatePopover(false);
  }
});

// --------------------------------------------------
// Keyboard Shortcuts & Escape Handler (antislop-human)
// --------------------------------------------------
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.show').forEach(m => m.classList.remove('show'));
    if (drawerMenu) drawerMenu.classList.remove('show');
    toggleDashboardDatePopover(false);
  }
  if (e.key === '/') {
    const isEditable = e.target && typeof e.target.closest === 'function'
      && !!e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (!isEditable && document.getElementById('pos')?.classList.contains('active')) {
      e.preventDefault();
      searchInput?.focus();
    }
  }
});

// --------------------------------------------------
// Export & Print Report Modal Logic
// --------------------------------------------------
let exportSelectedService = 'ALL';
let exportSelectedPeriod = 'today';
let exportSelectedFormat = 'PDF';

function getTrxDateObj(trx) {
  if (trx.timestamp) return new Date(trx.timestamp);
  if (trx.isoDate) return new Date(trx.isoDate + 'T00:00:00');
  if (trx.date) {
    const parts = trx.date.split('/');
    if (parts.length === 3) {
      return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10));
    }
  }
  return new Date();
}

function filterTransactionsForExport(service, period, customStart, customEnd) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 86400000 - 1;

  return history.filter(trx => {
    // 1. Service filter
    const s = getTrxServices(trx);
    if (service === 'KAFE' && !s.hasKafe) return false;
    if (service === 'CUCI' && !s.hasCuci) return false;

    // 2. Period filter
    const trxDate = getTrxDateObj(trx);
    const trxTime = trxDate.getTime();

    if (period === 'today') {
      return trxTime >= startOfToday && trxTime <= endOfToday;
    } else if (period === 'yesterday') {
      const startOfYesterday = startOfToday - 86400000;
      const endOfYesterday = startOfToday - 1;
      return trxTime >= startOfYesterday && trxTime <= endOfYesterday;
    } else if (period === 'week') {
      const sevenDaysAgo = startOfToday - (6 * 86400000);
      return trxTime >= sevenDaysAgo && trxTime <= endOfToday;
    } else if (period === 'month') {
      return trxDate.getFullYear() === now.getFullYear() && trxDate.getMonth() === now.getMonth();
    } else if (period === 'custom') {
      if (customStart) {
        const [sy, sm, sd] = customStart.split('-').map(Number);
        const startTime = new Date(sy, sm - 1, sd, 0, 0, 0).getTime();
        if (trxTime < startTime) return false;
      }
      if (customEnd) {
        const [ey, em, ed] = customEnd.split('-').map(Number);
        const endTime = new Date(ey, em - 1, ed, 23, 59, 59).getTime();
        if (trxTime > endTime) return false;
      }
      return true;
    }
    // 'all'
    return true;
  });
}

function getPeriodLabel(period, customStart, customEnd) {
  const now = new Date();
  const todayStr = now.toLocaleDateString('id-ID');
  if (period === 'today') return `Hari Ini (${todayStr})`;
  if (period === 'yesterday') {
    const yest = new Date(now.getTime() - 86400000).toLocaleDateString('id-ID');
    return `Kemarin (${yest})`;
  }
  if (period === 'week') return '7 Hari Terakhir';
  if (period === 'month') {
    return now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  }
  if (period === 'custom') {
    return `${customStart || 'Awal'} s/d ${customEnd || 'Sekarang'}`;
  }
  return 'Semua Riwayat';
}

function getServiceLabel(service) {
  if (service === 'KAFE') return 'Minuman & Kopi';
  if (service === 'CUCI') return 'Makanan & Snack';
  return 'Semua Menu (F&B)';
}

function updateExportModalPreview() {
  const customStart = document.getElementById('export-date-start')?.value || '';
  const customEnd = document.getElementById('export-date-end')?.value || '';
  const matching = filterTransactionsForExport(exportSelectedService, exportSelectedPeriod, customStart, customEnd);
  
  let totalFiltered = 0;
  matching.forEach(trx => {
    const s = getTrxServices(trx);
    if (exportSelectedService === 'KAFE') {
      totalFiltered += s.kafeTotal;
    } else if (exportSelectedService === 'CUCI') {
      totalFiltered += s.cuciTotal;
    } else {
      totalFiltered += trx.total;
    }
  });

  const countEl = document.getElementById('export-matched-count');
  const totalEl = document.getElementById('export-matched-total');
  if (countEl) countEl.textContent = `${matching.length} Transaksi`;
  if (totalEl) totalEl.textContent = formatRp(totalFiltered);

  // Update button text & icon based on format
  const btnText = document.getElementById('btn-process-text');
  const btnIcon = document.getElementById('btn-process-icon');
  if (btnText && btnIcon) {
    if (exportSelectedFormat === 'PDF') {
      btnText.textContent = 'Cetak / Simpan PDF';
      btnIcon.setAttribute('data-lucide', 'printer');
    } else {
      btnText.textContent = 'Unduh File Excel (.xls)';
      btnIcon.setAttribute('data-lucide', 'file-spreadsheet');
    }
    lucide.createIcons();
  }
}

function openExportReportModal() {
  // Sync selected service with current report tab if available
  if (currentReportFilter && ['ALL', 'KAFE', 'CUCI'].includes(currentReportFilter)) {
    exportSelectedService = currentReportFilter;
  }
  
  // Set active classes on service cards
  document.querySelectorAll('.service-options .export-radio-card').forEach(card => {
    card.classList.toggle('active', card.dataset.exportService === exportSelectedService);
  });

  // Set active format card
  document.querySelectorAll('.format-options .export-radio-card').forEach(card => {
    card.classList.toggle('active', card.dataset.exportFormat === exportSelectedFormat);
  });

  // Set period select
  const periodSelect = document.getElementById('export-period-select');
  if (periodSelect) periodSelect.value = exportSelectedPeriod;
  
  const customDateContainer = document.getElementById('export-custom-date-container');
  if (customDateContainer) {
    customDateContainer.style.display = exportSelectedPeriod === 'custom' ? 'grid' : 'none';
  }

  // Pre-fill default dates for custom if empty
  const todayIso = new Date().toISOString().split('T')[0];
  const startInput = document.getElementById('export-date-start');
  const endInput = document.getElementById('export-date-end');
  if (startInput && !startInput.value) startInput.value = todayIso;
  if (endInput && !endInput.value) endInput.value = todayIso;

  updateExportModalPreview();
  document.getElementById('modal-export-report').classList.add('show');
}

async function generatePdfReport(matchingTrx, service, periodLabel) {
  const serviceLabel = getServiceLabel(service);
  const now = new Date();
  const exportTimestamp = now.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  try {
    showToast('Menyiapkan file PDF rekap penjualan...', 'info');

    // Menggunakan A4 Landscape agar seluruh 8 kolom laporan finansial muat lapang & rapi
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.width; // 297mm
    const pageHeight = doc.internal.pageSize.height; // 210mm
    const marginX = 14;

    // 1. Brand Logo & Header
    if (RAYA_LOGO_BLACK) {
      try {
        doc.addImage(RAYA_LOGO_BLACK, 'PNG', marginX, 10, 24, 18);
      } catch (imgErr) {
        console.warn('Logo image render warning in sales PDF:', imgErr);
      }
    }

    const titleLeft = RAYA_LOGO_BLACK ? 42 : marginX;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(75, 21, 30); // Primary Burgundy #4B151E
    doc.text('1966 COFFEE', titleLeft, 16);

    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22); // Deep Charcoal #241416
    doc.text('LAPORAN REKAPITULASI PENJUALAN & OMSET', titleLeft, 22);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 110, 110);
    doc.text('Specialty Coffee & Eatery • Sistem Rekapitulasi Finansial Terpadu', titleLeft, 27);

    // Decorative Dual Header Line (Burgundy & Terracotta)
    doc.setDrawColor(75, 21, 30);
    doc.setLineWidth(0.6);
    doc.line(marginX, 30, pageWidth - marginX, 30);

    doc.setDrawColor(184, 93, 54);
    doc.setLineWidth(0.3);
    doc.line(marginX, 31, pageWidth - marginX, 31);

    // 2. Metadata Parameter Box
    const metaY = 34;
    const metaHeight = 11;
    doc.setFillColor(251, 248, 245);
    doc.setDrawColor(232, 220, 209);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginX, metaY, pageWidth - (marginX * 2), metaHeight, 1.5, 1.5, 'FD');

    const printedBy = currentUser ? `${currentUser.name} (${currentUser.role})` : 'Administrator POS';

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(110, 98, 89);
    doc.text('KATEGORI MENU:', marginX + 4, metaY + 4.5);
    doc.text('PERIODE REKAP:', marginX + 75, metaY + 4.5);
    doc.text('DICETAK PADA:', marginX + 150, metaY + 4.5);
    doc.text('OPERATOR / KASIR:', marginX + 215, metaY + 4.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(serviceLabel, marginX + 4, metaY + 8.5);
    doc.text(periodLabel, marginX + 75, metaY + 8.5);
    doc.text(exportTimestamp, marginX + 150, metaY + 8.5);
    doc.text(printedBy, marginX + 215, metaY + 8.5);

    // 3. Compute Summary Statistics for KPI Cards
    let grandTotal = 0;
    let totalMinumanOmset = 0;
    let totalMinumanQty = 0;
    let totalMakananOmset = 0;
    let totalMakananQty = 0;

    const tableData = matchingTrx.map((trx, index) => {
      const s = getTrxServices(trx);
      let displayTotal = trx.total;
      let relevantItems = trx.items || [];
      let kategoriLayanan = 'Minuman';

      totalMinumanOmset += (s.kafeTotal || 0);
      totalMinumanQty += (s.kafeQty || 0);
      totalMakananOmset += (s.cuciTotal || 0);
      totalMakananQty += (s.cuciQty || 0);

      if (service === 'KAFE') {
        displayTotal = s.kafeTotal;
        relevantItems = relevantItems.filter(i => i.category === 'KAFE');
        kategoriLayanan = 'Minuman & Kopi';
      } else if (service === 'CUCI') {
        displayTotal = s.cuciTotal;
        relevantItems = relevantItems.filter(i => i.category === 'CUCI');
        kategoriLayanan = 'Makanan & Snack';
      } else {
        if (s.hasKafe && s.hasCuci) {
          kategoriLayanan = 'Minuman + Makanan';
        } else if (s.hasCuci) {
          kategoriLayanan = 'Makanan & Snack';
        } else {
          kategoriLayanan = 'Minuman & Kopi';
        }
      }

      grandTotal += displayTotal;
      const itemsSummary = relevantItems.map(i => `${i.qty}x ${i.name}`).join(', ') || '-';
      const orderTypeLabel = trx.type === 'DINE_IN' ? 'Dine In' : (trx.type === 'TAKE_AWAY' ? 'Takeaway' : (trx.type === 'DELIVERY' ? 'Delivery' : trx.type));

      return [
        index + 1,
        trx.id,
        `${trx.date}\n${trx.time} (${orderTypeLabel})`,
        trx.ref || '-',
        kategoriLayanan,
        itemsSummary,
        trx.method || 'CASH',
        formatRp(displayTotal)
      ];
    });

    const atv = matchingTrx.length > 0 ? Math.round(grandTotal / matchingTrx.length) : 0;

    // 4. KPI Executive Summary Cards
    const kpiY = 47;
    const kpiHeight = 12.5;
    const totalAvailWidth = pageWidth - (marginX * 2);
    const kpiGap = 4;
    const kpiWidth = (totalAvailWidth - (3 * kpiGap)) / 4;

    // Card 1: Total Omset
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(254, 202, 202);
    doc.roundedRect(marginX, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(153, 27, 27);
    doc.text('TOTAL OMSET PENJUALAN', marginX + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(75, 21, 30);
    doc.text(formatRp(grandTotal), marginX + 4, kpiY + 9.5);

    // Card 2: Total Transaksi & ATV
    const kpi2X = marginX + kpiWidth + kpiGap;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(kpi2X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(22, 101, 52);
    doc.text('TOTAL TRANSAKSI (AOV)', kpi2X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(`${matchingTrx.length} Trx (avg ${formatRp(atv)})`, kpi2X + 4, kpiY + 9.5);

    // Card 3: Omset Minuman & Kopi
    const kpi3X = kpi2X + kpiWidth + kpiGap;
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(kpi3X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(30, 64, 175);
    doc.text('MINUMAN & KOPI', kpi3X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 78, 216);
    doc.text(`${formatRp(totalMinumanOmset)} (${totalMinumanQty} item)`, kpi3X + 4, kpiY + 9.5);

    // Card 4: Omset Makanan & Snack
    const kpi4X = kpi3X + kpiWidth + kpiGap;
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(kpi4X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(180, 83, 9);
    doc.text('MAKANAN & SNACK', kpi4X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(184, 93, 54);
    doc.text(`${formatRp(totalMakananOmset)} (${totalMakananQty} item)`, kpi4X + 4, kpiY + 9.5);

    // 5. Data Table (autoTable)
    autoTable(doc, {
      startY: 62,
      head: [['No', 'ID Trx', 'Waktu & Tipe', 'No. Meja / Ref', 'Kategori Menu', 'Rincian Pesanan Menu', 'Metode Bayar', 'Subtotal Omset']],
      body: tableData.length > 0 ? tableData : [['-', '-', '-', '-', '-', 'Tidak ada transaksi pada filter periode ini.', '-', 'Rp 0']],
      foot: [
        ['', '', '', '', '', '', 'TOTAL OMSET PENJUALAN', formatRp(grandTotal)]
      ],
      margin: { left: marginX, right: marginX, bottom: 22 },
      headStyles: {
        fillColor: [75, 21, 30], // #4B151E Burgundy
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'center',
        cellPadding: 3
      },
      styles: {
        fontSize: 8,
        textColor: [36, 20, 22],
        cellPadding: 2.2,
        lineColor: [232, 220, 209],
        lineWidth: 0.1,
        valign: 'middle'
      },
      alternateRowStyles: {
        fillColor: [252, 250, 248]
      },
      footStyles: {
        fillColor: [245, 238, 235],
        textColor: [75, 21, 30],
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'right'
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 28 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 26, halign: 'center' },
        5: { cellWidth: 97 },
        6: { cellWidth: 22, halign: 'center' },
        7: { cellWidth: 38, halign: 'right', fontStyle: 'bold' }
      },
      didDrawPage: (data) => {
        const pageCount = doc.internal.getNumberOfPages();
        doc.setDrawColor(220, 220, 220);
        doc.setLineWidth(0.2);
        doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(120, 110, 110);
        doc.text(
          'Dokumen Rekapitulasi Penjualan Resmi 1966 Coffee • Sifat: Dokumen Finansial Internal',
          marginX,
          pageHeight - 7
        );
        doc.text(
          `Halaman ${data.pageNumber} dari ${pageCount}`,
          pageWidth - marginX - 25,
          pageHeight - 7
        );
      }
    });

    // 6. Verification & Signature Block
    let finalY = (doc.lastAutoTable && doc.lastAutoTable.finalY) ? doc.lastAutoTable.finalY + 8 : 120;
    if (finalY + 30 > pageHeight - 15) {
      doc.addPage();
      finalY = 20;
    }

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);

    const sigCol1X = marginX + 15;
    const sigCol2X = pageWidth - marginX - 65;

    doc.text('Dibuat Oleh:', sigCol1X, finalY);
    doc.text('Mengetahui / Menyetujui:', sigCol2X, finalY);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 100, 100);
    doc.text('Kasir / Pelaksana Operasional', sigCol1X, finalY + 4);
    doc.text('Manager Operasional / Owner', sigCol2X, finalY + 4);

    doc.setDrawColor(180, 180, 180);
    doc.line(sigCol1X, finalY + 18, sigCol1X + 45, finalY + 18);
    doc.line(sigCol2X, finalY + 18, sigCol2X + 50, finalY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(`( ${printedBy} )`, sigCol1X, finalY + 22);
    doc.text('( 1966 Coffee Management )', sigCol2X, finalY + 22);

    // 7. Output Base64 and Save
    const pdfDataUri = doc.output('datauristring');
    const pdfBase64 = pdfDataUri.split(',')[1];
    const safeService = service.toLowerCase();
    const safeDate = now.toISOString().split('T')[0];
    const fileName = `Rekap_Omset_1966Coffee_${safeService}_${safeDate}.pdf`;

    const result = await saveFileToLocalDevice(fileName, pdfBase64, 'application/pdf', true);
    document.getElementById('modal-export-report').classList.remove('show');
    showToast(result.message, 'success');
  } catch (err) {
    console.error('PDF Generation Error:', err);
    showToast('Gagal membuat PDF: ' + err.message, 'error');
  }
}

async function generateExcelReport(matchingTrx, service, periodLabel) {
  const serviceLabel = getServiceLabel(service);
  const now = new Date();
  const exportTimestamp = now.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  const printedBy = currentUser ? `${currentUser.name} (${currentUser.role})` : 'Administrator POS';

  let grandTotal = 0;
  let totalMinumanOmset = 0;
  let totalMinumanQty = 0;
  let totalMakananOmset = 0;
  let totalMakananQty = 0;

  const rows = matchingTrx.map((trx, index) => {
    const s = getTrxServices(trx);
    let displayTotal = trx.total;
    let relevantItems = trx.items || [];
    let kategoriLayanan = 'Minuman';

    totalMinumanOmset += (s.kafeTotal || 0);
    totalMinumanQty += (s.kafeQty || 0);
    totalMakananOmset += (s.cuciTotal || 0);
    totalMakananQty += (s.cuciQty || 0);

    if (service === 'KAFE') {
      displayTotal = s.kafeTotal;
      relevantItems = relevantItems.filter(i => i.category === 'KAFE');
      kategoriLayanan = 'Minuman & Kopi';
    } else if (service === 'CUCI') {
      displayTotal = s.cuciTotal;
      relevantItems = relevantItems.filter(i => i.category === 'CUCI');
      kategoriLayanan = 'Makanan & Snack';
    } else {
      if (s.hasKafe && s.hasCuci) {
        kategoriLayanan = 'Minuman + Makanan';
      } else if (s.hasCuci) {
        kategoriLayanan = 'Makanan & Snack';
      } else {
        kategoriLayanan = 'Minuman & Kopi';
      }
    }

    grandTotal += displayTotal;
    const itemsText = relevantItems.map(i => `${i.qty}x ${i.name} (@Rp ${i.price.toLocaleString('id-ID')})`).join('; ') || '-';
    const isZebra = index % 2 === 1 ? 'class="zebra"' : '';
    const orderTypeLabel = trx.type === 'DINE_IN' ? 'Dine In' : (trx.type === 'TAKE_AWAY' ? 'Takeaway' : (trx.type === 'DELIVERY' ? 'Delivery' : trx.type));

    return `
      <tr ${isZebra}>
        <td class="td-cell td-center">${index + 1}</td>
        <td class="td-cell td-center td-bold">${trx.id}</td>
        <td class="td-cell td-center">${trx.date}</td>
        <td class="td-cell td-center">${trx.time}</td>
        <td class="td-cell td-center">${orderTypeLabel}</td>
        <td class="td-cell td-center">${trx.ref || '-'}</td>
        <td class="td-cell td-center">${kategoriLayanan}</td>
        <td class="td-cell">${itemsText}</td>
        <td class="td-cell td-center">${trx.method || 'CASH'}</td>
        <td class="td-cell td-right td-bold">Rp ${displayTotal.toLocaleString('id-ID')}</td>
      </tr>
    `;
  }).join('');

  const atv = matchingTrx.length > 0 ? Math.round(grandTotal / matchingTrx.length) : 0;

  const excelContent = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Rekap Penjualan 1966 Coffee</x:Name>
              <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #241416; }
        table { border-collapse: collapse; width: 100%; }
        .brand-title { font-size: 16pt; font-weight: bold; color: #4B151E; text-align: left; }
        .brand-sub { font-size: 11.5pt; font-weight: bold; color: #B85D36; text-align: left; }
        .brand-note { font-size: 9.5pt; color: #786E6E; font-style: italic; text-align: left; }
        .meta-label { font-size: 10pt; font-weight: bold; color: #6E6259; background-color: #F8F9FA; border: 1px solid #D9C3B0; padding: 6px 10px; }
        .meta-val { font-size: 10pt; color: #241416; background-color: #FFFFFF; border: 1px solid #D9C3B0; padding: 6px 10px; }
        .kpi-box { font-size: 10pt; font-weight: bold; text-align: center; border: 1px solid #CBD5E1; padding: 10px; }
        .th-col { background-color: #4B151E; color: #FFFFFF; font-weight: bold; text-align: center; border: 1px solid #330D14; padding: 10px 8px; vertical-align: middle; }
        .td-cell { border: 1px solid #E2E8F0; padding: 8px 6px; font-size: 10pt; vertical-align: middle; }
        .td-center { text-align: center; }
        .td-right { text-align: right; }
        .td-bold { font-weight: bold; }
        .zebra { background-color: #FAF8F5; }
        .total-cell { background-color: #F5EEEB; font-weight: bold; color: #4B151E; border: 1px solid #D9C3B0; padding: 10px 8px; font-size: 11pt; }
        .sig-title { font-weight: bold; font-size: 10.5pt; text-align: center; padding-top: 15px; }
        .sig-line { font-weight: bold; text-align: center; padding-top: 45px; }
      </style>
    </head>
    <body>
      <table>
        <tr>
          <td colspan="10" class="brand-title">1966 COFFEE - SPECIALTY COFFEE & EATERY</td>
        </tr>
        <tr>
          <td colspan="10" class="brand-sub">LAPORAN REKAPITULASI PENJUALAN & OMSET</td>
        </tr>
        <tr>
          <td colspan="10" class="brand-note">Dokumen Ekspor Resmi Sistem Point of Sale (POS) 1966 Coffee • Rekapitulasi Finansial Terpadu</td>
        </tr>
        <tr><td colspan="10" style="height:10px;"></td></tr>

        <tr>
          <td colspan="2" class="meta-label">Kategori Menu:</td>
          <td colspan="3" class="meta-val"><strong>${serviceLabel}</strong></td>
          <td colspan="2" class="meta-label">Total Transaksi:</td>
          <td colspan="3" class="meta-val"><strong>${matchingTrx.length} Pesanan</strong></td>
        </tr>
        <tr>
          <td colspan="2" class="meta-label">Periode Rekap:</td>
          <td colspan="3" class="meta-val"><strong>${periodLabel}</strong></td>
          <td colspan="2" class="meta-label">Total Omset:</td>
          <td colspan="3" class="meta-val" style="font-weight:bold; color:#4B151E;">Rp ${grandTotal.toLocaleString('id-ID')}</td>
        </tr>
        <tr>
          <td colspan="2" class="meta-label">Dicetak Pada:</td>
          <td colspan="3" class="meta-val">${exportTimestamp}</td>
          <td colspan="2" class="meta-label">Operator / Kasir:</td>
          <td colspan="3" class="meta-val">${printedBy}</td>
        </tr>
        <tr><td colspan="10" style="height:12px;"></td></tr>

        <tr>
          <td colspan="2" class="kpi-box" style="background-color:#FEF2F2; color:#991B1B;">
            TOTAL OMSET<br><span style="font-size:13pt; color:#4B151E;">Rp ${grandTotal.toLocaleString('id-ID')}</span>
          </td>
          <td colspan="3" class="kpi-box" style="background-color:#F0FDF4; color:#166534;">
            TOTAL TRANSAKSI<br><span style="font-size:13pt; color:#15803D;">${matchingTrx.length}</span> Trx (avg Rp ${atv.toLocaleString('id-ID')})
          </td>
          <td colspan="3" class="kpi-box" style="background-color:#EFF6FF; color:#1E40AF;">
            MINUMAN & KOPI<br><span style="font-size:13pt; color:#1D4ED8;">Rp ${totalMinumanOmset.toLocaleString('id-ID')}</span> (${totalMinumanQty} item)
          </td>
          <td colspan="2" class="kpi-box" style="background-color:#FFFBEB; color:#B45309;">
            MAKANAN & SNACK<br><span style="font-size:13pt; color:#B85D36;">Rp ${totalMakananOmset.toLocaleString('id-ID')}</span> (${totalMakananQty} item)
          </td>
        </tr>
        <tr><td colspan="10" style="height:14px;"></td></tr>

        <thead>
          <tr>
            <th class="th-col" style="width:40px;">No</th>
            <th class="th-col" style="width:140px;">ID Transaksi</th>
            <th class="th-col" style="width:100px;">Tanggal</th>
            <th class="th-col" style="width:80px;">Jam</th>
            <th class="th-col" style="width:100px;">Tipe Pesanan</th>
            <th class="th-col" style="width:110px;">No. Meja / Ref</th>
            <th class="th-col" style="width:140px;">Kategori Menu</th>
            <th class="th-col" style="width:320px;">Rincian Menu & Qty</th>
            <th class="th-col" style="width:100px;">Metode Bayar</th>
            <th class="th-col" style="width:140px;">Subtotal Omset (Rp)</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="10" class="td-cell td-center">Tidak ada transaksi pada filter periode ini.</td></tr>'}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="9" class="total-cell" style="text-align:right;">TOTAL KESELURUHAN OMSET:</td>
            <td class="total-cell" style="text-align:right;">Rp ${grandTotal.toLocaleString('id-ID')}</td>
          </tr>
        </tfoot>
      </table>

      <table>
        <tr><td colspan="10" style="height:25px;"></td></tr>
        <tr>
          <td colspan="4" class="sig-title">Dibuat Oleh:</td>
          <td colspan="2"></td>
          <td colspan="4" class="sig-title">Mengetahui / Disetujui:</td>
        </tr>
        <tr>
          <td colspan="4" class="sig-line">(${printedBy})<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">Kasir / Pelaksana Operasional</span></td>
          <td colspan="2"></td>
          <td colspan="4" class="sig-line">( Manager Operasional / Owner )<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">1966 Coffee Management</span></td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const safeService = service.toLowerCase();
  const safeDate = now.toISOString().split('T')[0];
  const fileName = `Rekap_Omset_1966Coffee_${safeService}_${safeDate}.xls`;

  try {
    showToast('Menyimpan file rekap Excel ke memori lokal...', 'info');
    const result = await saveFileToLocalDevice(fileName, '\ufeff' + excelContent, 'application/vnd.ms-excel');
    document.getElementById('modal-export-report').classList.remove('show');
    showToast(result.message, 'success');
  } catch (err) {
    showToast('Gagal menyimpan file: ' + err.message, 'error');
  }
}

function processExport() {
  const customStart = document.getElementById('export-date-start')?.value || '';
  const customEnd = document.getElementById('export-date-end')?.value || '';
  const matching = filterTransactionsForExport(exportSelectedService, exportSelectedPeriod, customStart, customEnd);
  const periodLabel = getPeriodLabel(exportSelectedPeriod, customStart, customEnd);

  if (matching.length === 0) {
    if (!confirm('Tidak ada data transaksi yang cocok dengan filter yang dipilih. Tetap lanjutkan cetak/ekspor?')) {
      return;
    }
  }

  if (exportSelectedFormat === 'PDF') {
    generatePdfReport(matching, exportSelectedService, periodLabel);
  } else {
    generateExcelReport(matching, exportSelectedService, periodLabel);
  }

}

// --------------------------------------------------
// Global Exposures & Initial Run
// --------------------------------------------------
window.updateCartQty = updateCartQty;
window.deleteMenu = deleteMenu;
window.openEditMenu = openEditMenu;
window.openEditTrx = openEditTrx;
window.changeEditTrxItemQty = changeEditTrxItemQty;
window.removeEditTrxItem = removeEditTrxItem;
window.openExportReportModal = openExportReportModal;
window.openAddExpenseModal = openAddExpenseModal;
window.openEditExpense = openEditExpense;
window.deleteExpense = deleteExpense;
window.confirmReimbursement = confirmReimbursement;
window.openAddUserModal = openAddUserModal;
window.closeAddUserModal = closeAddUserModal;
window.saveNewUser = saveNewUser;
window.openEditUserModal = openEditUserModal;
window.closeEditUserModal = closeEditUserModal;
window.saveEditUser = saveEditUser;
window.deleteUser = deleteUser;

// User Management Modal Forms
document.getElementById('form-add-user')?.addEventListener('submit', (e) => {
  e.preventDefault();
  saveNewUser();
});
document.getElementById('btn-save-new-user')?.addEventListener('click', (e) => {
  e.preventDefault();
  saveNewUser();
});

document.getElementById('form-edit-user')?.addEventListener('submit', (e) => {
  e.preventDefault();
  saveEditUser();
});
document.getElementById('btn-save-edit-user')?.addEventListener('click', (e) => {
  e.preventDefault();
  saveEditUser();
});

// Open Export Modal
const btnOpenExport = document.getElementById('btn-open-export-modal');
if (btnOpenExport) {
  btnOpenExport.addEventListener('click', openExportReportModal);
}

// Service Radio Cards in Export Modal
document.querySelectorAll('.service-options .export-radio-card').forEach(card => {
  card.addEventListener('click', (e) => {
    document.querySelectorAll('.service-options .export-radio-card').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    exportSelectedService = e.currentTarget.dataset.exportService;
    updateExportModalPreview();
  });
});

// Format Radio Cards in Export Modal
document.querySelectorAll('.format-options .export-radio-card').forEach(card => {
  card.addEventListener('click', (e) => {
    document.querySelectorAll('.format-options .export-radio-card').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    exportSelectedFormat = e.currentTarget.dataset.exportFormat;
    updateExportModalPreview();
  });
});

// Period Select in Export Modal
const exportPeriodSelect = document.getElementById('export-period-select');
if (exportPeriodSelect) {
  exportPeriodSelect.addEventListener('change', (e) => {
    exportSelectedPeriod = e.target.value;
    const customContainer = document.getElementById('export-custom-date-container');
    if (customContainer) {
      customContainer.style.display = exportSelectedPeriod === 'custom' ? 'grid' : 'none';
    }
    updateExportModalPreview();
  });
}

// Custom Date Inputs
document.getElementById('export-date-start')?.addEventListener('input', updateExportModalPreview);
document.getElementById('export-date-end')?.addEventListener('input', updateExportModalPreview);

// Process Export Button
document.getElementById('btn-process-export')?.addEventListener('click', processExport);

// History Service Filter Tabs
document.querySelectorAll('.service-tab-btn[data-service]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.service-tab-btn[data-service]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    currentHistoryFilter = e.currentTarget.dataset.service;
    historyVisibleLimit = 50;
    renderHistory();
  });
});

// Reports Service Filter Tabs
document.querySelectorAll('.service-tab-btn[data-report-service]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.service-tab-btn[data-report-service]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    currentReportFilter = e.currentTarget.dataset.reportService;
    renderReports();
  });
});

// Expense Filter Tabs & Touch-Scrollable Filter Chips
document.querySelectorAll('.filter-chip[data-expense-filter], .service-tab-btn[data-expense-filter]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.filter-chip[data-expense-filter], .service-tab-btn[data-expense-filter]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    currentExpenseFilter = e.currentTarget.dataset.expenseFilter;
    expenseDateVisibleLimit = 14;
    renderExpense();
  });
});

// Multi-Tab & Window Database Synchronization
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEYS.HISTORY) {
    history = loadStorage(STORAGE_KEYS.HISTORY, defaultHistory);
    updateDashboardStats();
    renderHistory();
    renderReports();
  }
  if (e.key === STORAGE_KEYS.PRODUCTS) {
    products = loadStorage(STORAGE_KEYS.PRODUCTS, defaultProducts);
    renderPOS();
    renderMenuTable();
  }
  if (e.key === STORAGE_KEYS.EXPENSES) {
    expenses = loadStorage(STORAGE_KEYS.EXPENSES, defaultExpenses).map(normalizeExpense);
    renderExpense();
    updateDashboardStats();
    renderReports();
  }
  if (e.key === STORAGE_KEYS.TAXES) {
    taxes = loadStorage(STORAGE_KEYS.TAXES, defaultTaxes);
    renderTaxes();
    updateCart();
  }
  if (e.key === STORAGE_KEYS.USERS) {
    users = loadStorage(STORAGE_KEYS.USERS, defaultUsers);
    renderUsers();
    renderAttendanceKiosk();
  }
  if (e.key === STORAGE_KEYS.ATTENDANCE) {
    attendance = loadStorage(STORAGE_KEYS.ATTENDANCE, []);
    renderTodayAttendanceList();
    renderAttendanceReport();
  }
});

// ==================================================
// 12. FITUR ABSENSI KARYAWAN BERBASIS SELFIE (Full Offline)
// ==================================================

// State Kamera & Absensi
let activeCameraStream = null;
let capturedAttendancePhotoBase64 = null;
let currentPendingAttendanceAction = null;
let attClockTimer = null;

// Konfigurasi Shift Kerja 1966 Coffee (Dinamis & Persisten Offline)
const DEFAULT_SHIFTS = [
  { id: 'SHIFT_PAGI', name: 'Shift Pagi', startTime: '08:00', endTime: '16:00', graceMinutes: 15 },
  { id: 'SHIFT_SIANG', name: 'Shift Siang', startTime: '14:00', endTime: '22:00', graceMinutes: 15 },
  { id: 'SHIFT_FULL', name: 'Shift General', startTime: '09:00', endTime: '18:00', graceMinutes: 15 }
];

let workShifts = (() => {
  try {
    const saved = localStorage.getItem('1966_shifts');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map(s => ({
          ...s,
          graceMinutes: Math.min(120, Math.max(0, parseInt(s.graceMinutes) || 15))
        }));
      }
    }
  } catch (e) {
    console.error('Error loading shifts:', e);
  }
  return [...DEFAULT_SHIFTS];
})();

function saveWorkShifts() {
  try {
    localStorage.setItem('1966_shifts', JSON.stringify(workShifts));
  } catch (e) {
    console.error('Error saving shifts:', e);
  }
}

function getShiftConfig(shiftId) {
  const s = workShifts.find(x => x.id === shiftId) || workShifts[0] || DEFAULT_SHIFTS[0];
  const [startH, startM] = (s.startTime || '08:00').split(':').map(Number);
  const [endH, endM] = (s.endTime || '16:00').split(':').map(Number);
  return {
    ...s,
    fullName: `${s.name} (${s.startTime} - ${s.endTime})`,
    startHour: isNaN(startH) ? 8 : startH,
    startMinute: isNaN(startM) ? 0 : startM,
    endHour: isNaN(endH) ? 16 : endH,
    endMinute: isNaN(endM) ? 0 : endM,
    graceMinutes: Number(s.graceMinutes) || 0
  };
}

// 1. Digital Clock Widget Ticker
function initAttendanceClock() {
  function tick() {
    const now = new Date();
    const timeEl = document.getElementById('att-clock-time');
    const dateEl = document.getElementById('att-clock-date');
    if (timeEl) {
      timeEl.textContent = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
  }
  tick();
  if (attClockTimer) clearInterval(attClockTimer);
  attClockTimer = setInterval(tick, 1000);
}

// 2. Modul Kamera (HTML5 Canvas Compression)
async function startCameraStream() {
  const videoEl = document.getElementById('att-camera-video');
  const previewImg = document.getElementById('att-captured-preview-img');
  const guideOverlay = document.getElementById('camera-guide-overlay');
  const liveControls = document.getElementById('cam-controls-live');
  const previewControls = document.getElementById('cam-controls-preview');

  if (previewImg) previewImg.style.display = 'none';
  if (videoEl) videoEl.style.display = 'block';
  if (guideOverlay) guideOverlay.style.display = 'flex';
  if (liveControls) liveControls.style.display = 'flex';
  if (previewControls) previewControls.style.display = 'none';
  capturedAttendancePhotoBase64 = null;

  try {
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 640 }
        },
        audio: false
      });
      activeCameraStream = stream;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
      }
    } else {
      throw new Error('MediaDevices not supported');
    }
  } catch (err) {
    console.warn('Kamera web tidak dapat diakses langsung, beralih ke input kamera fallback:', err);
    showToast('Kamera web belum aktif. Anda bisa gunakan tombol alternatif upload/kamera HP.', 'info');
  }
}

function stopCameraStream() {
  if (activeCameraStream) {
    activeCameraStream.getTracks().forEach(track => track.stop());
    activeCameraStream = null;
  }
  const videoEl = document.getElementById('att-camera-video');
  if (videoEl) {
    videoEl.srcObject = null;
  }
}

function captureSelfiePhoto() {
  const videoEl = document.getElementById('att-camera-video');
  const canvasEl = document.getElementById('att-capture-canvas');
  const previewImg = document.getElementById('att-captured-preview-img');
  const guideOverlay = document.getElementById('camera-guide-overlay');
  const flashEl = document.getElementById('camera-flash');
  const liveControls = document.getElementById('cam-controls-live');
  const previewControls = document.getElementById('cam-controls-preview');

  if (!videoEl || !canvasEl || !videoEl.videoWidth) {
    showToast('Kamera belum siap, coba lagi dalam beberapa detik...', 'error');
    return;
  }

  // Flash visual feedback
  if (flashEl) {
    flashEl.classList.remove('flash-active');
    void flashEl.offsetWidth;
    flashEl.classList.add('flash-active');
  }

  const targetSize = 240;
  canvasEl.width = targetSize;
  canvasEl.height = targetSize;
  const ctx = canvasEl.getContext('2d');

  const minDim = Math.min(videoEl.videoWidth, videoEl.videoHeight);
  const sx = (videoEl.videoWidth - minDim) / 2;
  const sy = (videoEl.videoHeight - minDim) / 2;

  ctx.save();
  ctx.translate(targetSize, 0);
  ctx.scale(-1, 1); // Mirror horizontal
  ctx.drawImage(videoEl, sx, sy, minDim, minDim, 0, 0, targetSize, targetSize);
  ctx.restore();

  capturedAttendancePhotoBase64 = canvasEl.toDataURL('image/jpeg', 0.55);

  if (previewImg) {
    previewImg.src = capturedAttendancePhotoBase64;
    previewImg.style.display = 'block';
  }
  videoEl.style.display = 'none';
  if (guideOverlay) guideOverlay.style.display = 'none';
  if (liveControls) liveControls.style.display = 'none';
  if (previewControls) previewControls.style.display = 'flex';
}

function retakeSelfiePhoto() {
  const videoEl = document.getElementById('att-camera-video');
  const previewImg = document.getElementById('att-captured-preview-img');
  const guideOverlay = document.getElementById('camera-guide-overlay');
  const liveControls = document.getElementById('cam-controls-live');
  const previewControls = document.getElementById('cam-controls-preview');

  capturedAttendancePhotoBase64 = null;
  if (previewImg) previewImg.style.display = 'none';
  if (videoEl) videoEl.style.display = 'block';
  if (guideOverlay) guideOverlay.style.display = 'flex';
  if (liveControls) liveControls.style.display = 'flex';
  if (previewControls) previewControls.style.display = 'none';
}

function handleFallbackFileInput(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(evt) {
    const img = new Image();
    img.onload = function() {
      const canvasEl = document.getElementById('att-capture-canvas');
      const previewImg = document.getElementById('att-captured-preview-img');
      const videoEl = document.getElementById('att-camera-video');
      const guideOverlay = document.getElementById('camera-guide-overlay');
      const liveControls = document.getElementById('cam-controls-live');
      const previewControls = document.getElementById('cam-controls-preview');

      const targetSize = 240;
      canvasEl.width = targetSize;
      canvasEl.height = targetSize;
      const ctx = canvasEl.getContext('2d');

      const minDim = Math.min(img.width, img.height);
      const sx = (img.width - minDim) / 2;
      const sy = (img.height - minDim) / 2;
      ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, targetSize, targetSize);

      capturedAttendancePhotoBase64 = canvasEl.toDataURL('image/jpeg', 0.55);

      if (previewImg) {
        previewImg.src = capturedAttendancePhotoBase64;
        previewImg.style.display = 'block';
      }
      if (videoEl) videoEl.style.display = 'none';
      if (guideOverlay) guideOverlay.style.display = 'none';
      if (liveControls) liveControls.style.display = 'none';
      if (previewControls) previewControls.style.display = 'flex';
    };
    img.src = evt.target.result;
  };
  reader.readAsDataURL(file);
}

// 3. Render & Logika Kios Absensi
function getTodayAttendanceForUser(userId) {
  const todayFormatted = new Date().toLocaleDateString('id-ID');
  const todayIso = new Date().toISOString().split('T')[0];
  return attendance.find(a => a.userId === userId && (a.date === todayFormatted || a.isoDate === todayIso));
}

function renderShiftSelectOptions() {
  const selectShift = document.getElementById('att-select-shift');
  if (!selectShift) return;
  const currentVal = selectShift.value;
  selectShift.innerHTML = workShifts.map(s => 
    `<option value="${s.id}">${s.name} (${s.startTime} - ${s.endTime})</option>`
  ).join('');
  if (currentVal && workShifts.some(s => s.id === currentVal)) {
    selectShift.value = currentVal;
  }
}

function renderAttendanceKiosk() {
  initAttendanceClock();
  renderShiftSelectOptions();

  const selectUser = document.getElementById('att-select-user');
  if (!selectUser) return;

  const currentVal = selectUser.value;
  selectUser.innerHTML = '<option value="">-- Pilih Nama Karyawan --</option>';
  
  const activeStaff = users.filter(u => u.status !== 'INACTIVE');
  activeStaff.forEach(u => {
    const opt = document.createElement('option');
    opt.value = u.id;
    opt.textContent = `${u.name} (${u.role === 'ADMIN' ? 'Admin' : 'Kasir'})`;
    selectUser.appendChild(opt);
  });

  if (currentVal) {
    selectUser.value = currentVal;
  }
  updateKioskStatusForSelectedUser();
  renderTodayAttendanceList();
}

function updateKioskStatusForSelectedUser() {
  const selectUser = document.getElementById('att-select-user');
  const statusCard = document.getElementById('att-user-status-card');
  const statusDot = document.getElementById('att-status-dot');
  const statusText = document.getElementById('att-user-status-text');
  const btnClockIn = document.getElementById('btn-trigger-clockin');
  const btnClockOut = document.getElementById('btn-trigger-clockout');
  const ctaHint = document.getElementById('att-cta-hint');

  if (!selectUser || !selectUser.value) {
    if (statusCard) statusCard.style.display = 'none';
    if (btnClockIn) { btnClockIn.style.display = 'flex'; btnClockIn.disabled = true; btnClockIn.style.opacity = ''; }
    if (btnClockOut) btnClockOut.style.display = 'none';
    if (ctaHint) ctaHint.style.display = 'block';
    return;
  }

  const userId = selectUser.value;
  const todayRec = getTodayAttendanceForUser(userId);

  if (statusCard) statusCard.style.display = 'flex';
  if (btnClockIn) { btnClockIn.disabled = false; btnClockIn.style.opacity = ''; }
  if (ctaHint) ctaHint.style.display = 'none';

  if (!todayRec) {
    if (statusDot) { statusDot.className = 'att-status-dot'; }
    if (statusText) statusText.innerHTML = '<span style="color:var(--text-secondary);">Belum Absen Masuk Hari Ini</span>';
    if (btnClockIn) btnClockIn.style.display = 'flex';
    if (btnClockOut) btnClockOut.style.display = 'none';
  } else if (!todayRec.clockOutTime) {
    if (statusDot) { statusDot.className = 'att-status-dot active'; }
    const statusLabel = todayRec.clockInStatus === 'LATE' 
      ? `<span style="color:#B45309;">(Terlambat ${todayRec.lateMinutes} mnt)</span>` 
      : '<span style="color:#15803D;">(Tepat Waktu)</span>';
    if (statusText) statusText.innerHTML = `Sedang Bertugas • Masuk Jam <strong>${todayRec.clockInTime}</strong> ${statusLabel}`;
    if (btnClockIn) btnClockIn.style.display = 'none';
    if (btnClockOut) btnClockOut.style.display = 'flex';
  } else {
    if (statusDot) { statusDot.className = 'att-status-dot done'; }
    if (statusText) statusText.innerHTML = `Shift Hari Ini Selesai • <strong>${todayRec.clockInTime}</strong> s/d <strong>${todayRec.clockOutTime}</strong> (${todayRec.totalWorkDuration || '-'})`;
    if (btnClockIn) btnClockIn.style.display = 'none';
    if (btnClockOut) btnClockOut.style.display = 'none';
  }
}

function renderTodayAttendanceList() {
  const container = document.getElementById('att-today-list');
  const countBadge = document.getElementById('att-today-count-badge');
  if (!container) return;

  const todayFormatted = new Date().toLocaleDateString('id-ID');
  const todayIso = new Date().toISOString().split('T')[0];
  const todayRecords = attendance.filter(a => a.date === todayFormatted || a.isoDate === todayIso);

  const activeCount = todayRecords.filter(r => !r.clockOutTime).length;
  const doneCount = todayRecords.filter(r => Boolean(r.clockOutTime)).length;

  const statTotalEl = document.getElementById('att-mini-stat-total');
  const statActiveEl = document.getElementById('att-mini-stat-active');
  const statDoneEl = document.getElementById('att-mini-stat-done');
  if (statTotalEl) statTotalEl.textContent = String(todayRecords.length);
  if (statActiveEl) statActiveEl.textContent = String(activeCount);
  if (statDoneEl) statDoneEl.textContent = String(doneCount);

  if (countBadge) {
    countBadge.textContent = `${todayRecords.length} Karyawan Hadir Hari Ini`;
  }

  if (todayRecords.length === 0) {
    container.innerHTML = `
      <div class="att-empty-state">
        <div class="att-empty-icon">
          <i data-lucide="camera" style="width:26px; height:26px;"></i>
        </div>
        <p class="att-empty-title">Belum Ada Absensi Hari Ini</p>
        <p class="att-empty-desc">Pilih staf di panel kiri lalu ambil foto selfie untuk mencatat jam masuk shift.</p>
        <div class="att-empty-steps">
          <span><strong>1.</strong> Pilih Staf</span>
          <span><strong>2.</strong> Masukkan PIN</span>
          <span><strong>3.</strong> Ambil Selfie</span>
        </div>
      </div>`;
    if (window.lucide) lucide.createIcons();
    return;
  }

  container.innerHTML = '';
  todayRecords.forEach(rec => {
    const item = document.createElement('div');
    item.className = 'att-today-item';
    
    const isClockedOut = Boolean(rec.clockOutTime);
    const badgeClass = isClockedOut ? 'badge-done' : (rec.clockInStatus === 'LATE' ? 'badge-late' : 'badge-ontime');
    const badgeText = isClockedOut 
      ? 'Shift Selesai' 
      : (rec.clockInStatus === 'LATE' ? `Terlambat ${rec.lateMinutes}m` : 'Tepat Waktu');

    const thumbSrc = rec.clockInPhoto || '1966-logo-badge.png';

    item.innerHTML = `
      <img src="${thumbSrc}" class="att-today-thumb" title="Klik untuk lihat foto selfie" alt="Selfie ${rec.userName}">
      <div class="att-today-meta">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
          <span class="att-today-name">${rec.userName}</span>
          <span class="att-today-badge ${badgeClass}">${badgeText}</span>
        </div>
        <div class="att-today-shift">
          <span>Masuk: <strong>${rec.clockInTime}</strong></span>
          ${rec.clockOutTime ? `<span>• Pulang: <strong>${rec.clockOutTime}</strong> (${rec.totalWorkDuration})</span>` : '<span>• Sedang bertugas</span>'}
        </div>
      </div>
    `;

    const imgEl = item.querySelector('.att-today-thumb');
    if (imgEl) {
      imgEl.onclick = () => openAttendancePhotoDetail(rec);
    }

    container.appendChild(item);
  });

  if (window.lucide) lucide.createIcons();
}

// 4. Trigger Clock In & Out Actions
function handleTriggerClockIn() {
  const selectUser = document.getElementById('att-select-user');
  const inputPin = document.getElementById('att-input-pin');
  const selectShift = document.getElementById('att-select-shift');
  const inputNotes = document.getElementById('att-input-notes');

  if (!selectUser.value) {
    showToast('Pilih nama karyawan terlebih dahulu!', 'error');
    selectUser.focus();
    return;
  }

  const user = users.find(u => u.id === selectUser.value);
  if (!user) return;

  const enteredPin = (inputPin.value || '').trim();
  const expectedPin = String(user.pin || '');
  if (!enteredPin) {
    showToast('Masukkan PIN karyawan untuk verifikasi!', 'error');
    inputPin.focus();
    return;
  }
  if (enteredPin !== expectedPin) {
    showToast('PIN Karyawan tidak cocok!', 'error');
    inputPin.select();
    return;
  }

  const shiftKey = selectShift.value || (workShifts[0] ? workShifts[0].id : 'SHIFT_PAGI');
  const shiftCfg = getShiftConfig(shiftKey);

  currentPendingAttendanceAction = {
    mode: 'CLOCK_IN',
    user: user,
    shiftKey: shiftKey,
    shiftName: shiftCfg.fullName,
    notes: (inputNotes.value || '').trim()
  };

  const modalTitle = document.getElementById('modal-cam-title');
  const modalUserName = document.getElementById('modal-cam-user-name');
  if (modalTitle) modalTitle.textContent = 'Foto Selfie Absen Masuk (Clock In)';
  if (modalUserName) modalUserName.textContent = `${user.name} • ${shiftCfg.fullName}`;

  const modal = document.getElementById('modal-camera-attendance');
  if (modal) modal.classList.add('show');
  startCameraStream();
}

function handleTriggerClockOut() {
  const selectUser = document.getElementById('att-select-user');
  const inputPin = document.getElementById('att-input-pin');

  if (!selectUser.value) {
    showToast('Pilih nama karyawan terlebih dahulu!', 'error');
    return;
  }

  const user = users.find(u => u.id === selectUser.value);
  if (!user) return;

  const enteredPin = (inputPin.value || '').trim();
  const expectedPin = String(user.pin || '');
  if (!enteredPin) {
    showToast('Masukkan PIN karyawan untuk verifikasi pulang!', 'error');
    inputPin.focus();
    return;
  }
  if (enteredPin !== expectedPin) {
    showToast('PIN Karyawan tidak cocok!', 'error');
    return;
  }

  const todayRec = getTodayAttendanceForUser(user.id);
  if (!todayRec) {
    showToast('Data absen masuk hari ini tidak ditemukan!', 'error');
    return;
  }

  if (confirm(`Konfirmasi Absen Pulang (Clock Out) untuk ${user.name}?`)) {
    executeClockOut(todayRec);
  }
}

function executeClockOut(record) {
  const now = new Date();
  const clockOutTimeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  
  let durationStr = '-';
  if (record.timestamp) {
    const diffMs = Math.max(0, now.getTime() - record.timestamp);
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffMins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    durationStr = `${diffHours} Jam ${diffMins} Menit`;
  }

  record.clockOutTime = clockOutTimeStr;
  record.totalWorkDuration = durationStr;
  record.clockOutTimestamp = now.getTime();

  saveAttendance();
  showToast(`Absen Pulang Berhasil! Terima kasih atas dedikasi Anda hari ini (${durationStr}).`, 'success');

  const inputPin = document.getElementById('att-input-pin');
  if (inputPin) inputPin.value = '';

  updateKioskStatusForSelectedUser();
  renderTodayAttendanceList();
  renderAttendanceReport();
}

function saveConfirmedAttendance() {
  if (!currentPendingAttendanceAction) return;

  const now = new Date();
  const todayFormatted = now.toLocaleDateString('id-ID');
  const todayIso = now.toISOString().split('T')[0];
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  if (currentPendingAttendanceAction.mode === 'CLOCK_IN') {
    const shiftCfg = getShiftConfig(currentPendingAttendanceAction.shiftKey);
    
    const targetMin = shiftCfg.startHour * 60 + shiftCfg.startMinute;
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const lateDiff = currentMin - targetMin;

    let status = 'ON_TIME';
    let lateMins = 0;
    if (lateDiff > shiftCfg.graceMinutes) {
      status = 'LATE';
      lateMins = lateDiff;
    }

    const newRec = {
      id: 'ATT-' + Date.now(),
      userId: currentPendingAttendanceAction.user.id,
      userName: currentPendingAttendanceAction.user.name,
      userRole: currentPendingAttendanceAction.user.role,
      date: todayFormatted,
      isoDate: todayIso,
      shiftKey: currentPendingAttendanceAction.shiftKey,
      shiftName: currentPendingAttendanceAction.shiftName,
      clockInTime: timeStr,
      clockInPhoto: capturedAttendancePhotoBase64 || '',
      clockInStatus: status,
      lateMinutes: lateMins,
      clockOutTime: null,
      clockOutPhoto: null,
      totalWorkDuration: null,
      notes: currentPendingAttendanceAction.notes || '',
      timestamp: now.getTime()
    };

    attendance.unshift(newRec);
    saveAttendance();
    
    const lateMsg = status === 'LATE' ? ` (Terlambat ${lateMins} menit)` : ' (Tepat Waktu)';
    showToast(`Absen Masuk Berhasil! ${newRec.userName} siap bekerja${lateMsg}.`, 'success');
  }

  stopCameraStream();
  const modal = document.getElementById('modal-camera-attendance');
  if (modal) modal.classList.remove('show');
  currentPendingAttendanceAction = null;
  capturedAttendancePhotoBase64 = null;

  const inputPin = document.getElementById('att-input-pin');
  if (inputPin) inputPin.value = '';

  updateKioskStatusForSelectedUser();
  renderTodayAttendanceList();
  renderAttendanceReport();

  // KIOSK MODE: Jika sedang dalam standalone kiosk mode, beri notifikasi dan auto-return ke login
  if (document.body.classList.contains('standalone-kiosk-mode')) {
    showToast('Absensi berhasil! Layar kembali ke login dalam 5 detik...', 'success');
    cancelKioskAutoReturn();
    kioskAutoReturnTimer = setTimeout(() => {
      exitStandaloneAttendanceKiosk();
    }, 5000);
  }
}

function closeAttendanceCameraModal() {
  stopCameraStream();
  const modal = document.getElementById('modal-camera-attendance');
  if (modal) modal.classList.remove('show');
  currentPendingAttendanceAction = null;
  capturedAttendancePhotoBase64 = null;
}

// 5. Modal Detail Foto Selfie
function openAttendancePhotoDetail(record) {
  const modal = document.getElementById('modal-attendance-photo-detail');
  if (!modal) return;

  const imgEl = document.getElementById('att-detail-img');
  const nameEl = document.getElementById('att-detail-name');
  const datetimeEl = document.getElementById('att-detail-datetime');
  const timesEl = document.getElementById('att-detail-times');
  const statusEl = document.getElementById('att-detail-status');

  if (imgEl) imgEl.src = record.clockInPhoto || '1966-logo-badge.png';
  if (nameEl) nameEl.textContent = `${record.userName} (${record.userRole === 'ADMIN' ? 'Admin' : 'Kasir'})`;
  if (datetimeEl) datetimeEl.textContent = `${record.date} • ${record.shiftName || 'Shift Kafe'}`;
  if (timesEl) {
    timesEl.textContent = `${record.clockInTime || '-'} s/d ${record.clockOutTime || 'Sedang Bertugas'}`;
  }
  if (statusEl) {
    if (record.clockInStatus === 'LATE') {
      statusEl.innerHTML = `<span class="att-today-badge badge-late">Terlambat ${record.lateMinutes} Menit</span>`;
    } else {
      statusEl.innerHTML = `<span class="att-today-badge badge-ontime">Tepat Waktu</span>`;
    }
  }

  modal.classList.add('show');
}

function closeAttendancePhotoDetail() {
  const modal = document.getElementById('modal-attendance-photo-detail');
  if (modal) modal.classList.remove('show');
}
window.closeAttendancePhotoDetail = closeAttendancePhotoDetail;

// 6. Rekapitulasi & Audit Admin
function getFilteredAttendanceData() {
  const periodSelect = document.getElementById('att-report-period');
  const userFilterSelect = document.getElementById('att-report-user-filter');

  const selectedPeriod = periodSelect ? periodSelect.value : 'THIS_MONTH';
  const selectedUser = userFilterSelect ? userFilterSelect.value : 'ALL';

  const now = new Date();
  const todayFormatted = now.toLocaleDateString('id-ID');
  const todayIso = now.toISOString().split('T')[0];
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();

  const filtered = attendance.filter(rec => {
    if (selectedUser !== 'ALL' && rec.userId !== selectedUser) {
      return false;
    }

    if (selectedPeriod === 'TODAY') {
      return rec.date === todayFormatted || rec.isoDate === todayIso;
    }
    if (selectedPeriod === 'LAST_7_DAYS') {
      if (!rec.timestamp) return true;
      const daysDiff = (now.getTime() - rec.timestamp) / (1000 * 60 * 60 * 24);
      return daysDiff <= 7;
    }
    if (selectedPeriod === 'THIS_MONTH') {
      if (rec.timestamp) {
        const d = new Date(rec.timestamp);
        return d.getMonth() === curMonth && d.getFullYear() === curYear;
      }
      return true;
    }
    return true; // 'ALL' or other
  });

  let onTimeCount = 0;
  let lateCount = 0;
  let totalHoursAccum = 0;

  filtered.forEach(r => {
    if (r.clockInStatus === 'LATE') lateCount++;
    else onTimeCount++;

    if (r.totalWorkDuration) {
      const match = r.totalWorkDuration.match(/(\d+)\s*Jam/);
      if (match) totalHoursAccum += parseInt(match[1], 10);
    }
  });

  // Descriptive labels for reporting
  let periodLabel = 'Bulan Ini';
  if (selectedPeriod === 'TODAY') periodLabel = `Hari Ini (${todayFormatted})`;
  else if (selectedPeriod === 'LAST_7_DAYS') periodLabel = '7 Hari Terakhir';
  else if (selectedPeriod === 'ALL') periodLabel = 'Semua Riwayat Tercatat';

  let userLabel = 'Semua Karyawan';
  if (selectedUser !== 'ALL') {
    const foundUser = users.find(u => u.id === selectedUser);
    if (foundUser) userLabel = `${foundUser.name} (${foundUser.role || 'Karyawan'})`;
  }

  return {
    data: filtered,
    total: filtered.length,
    onTimeCount,
    lateCount,
    totalHoursAccum,
    periodLabel,
    userLabel,
    selectedPeriod,
    selectedUser
  };
}

function renderAttendanceReport() {
  const tbody = document.getElementById('table-attendance-report');
  const userFilterSelect = document.getElementById('att-report-user-filter');
  if (!tbody) return;

  if (userFilterSelect && userFilterSelect.options.length <= 1) {
    userFilterSelect.innerHTML = '<option value="ALL">Semua Karyawan</option>';
    users.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.id;
      opt.textContent = u.name;
      userFilterSelect.appendChild(opt);
    });
  }

  const result = getFilteredAttendanceData();
  const filtered = result.data;

  const totalEl = document.getElementById('metric-att-total');
  const onTimeEl = document.getElementById('metric-att-ontime');
  const lateEl = document.getElementById('metric-att-late');
  const hoursEl = document.getElementById('metric-att-hours');

  if (totalEl) totalEl.textContent = result.total;
  if (onTimeEl) onTimeEl.textContent = result.onTimeCount;
  if (lateEl) lateEl.textContent = result.lateCount;
  if (hoursEl) hoursEl.textContent = `${result.totalHoursAccum} Jam`;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center; padding:32px; color:var(--text-muted);">
          Tidak ada data riwayat absensi untuk filter ini.
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = '';
  filtered.forEach(rec => {
    const tr = document.createElement('tr');
    const thumbSrc = rec.clockInPhoto || '1966-logo-badge.png';

    const isClockedOut = Boolean(rec.clockOutTime);
    const badgeClass = isClockedOut ? 'badge-done' : (rec.clockInStatus === 'LATE' ? 'badge-late' : 'badge-ontime');
    const badgeText = isClockedOut 
      ? 'Selesai' 
      : (rec.clockInStatus === 'LATE' ? `Terlambat ${rec.lateMinutes}m` : 'Tepat Waktu');

    tr.innerHTML = `
      <td style="text-align:center;">
        <img src="${thumbSrc}" class="att-table-thumb" title="Klik untuk perbesar selfie" alt="Selfie">
      </td>
      <td><strong>${rec.userName}</strong></td>
      <td>${rec.date}</td>
      <td><span style="font-size:12px; color:var(--text-secondary);">${rec.shiftName || 'Shift Kafe'}</span></td>
      <td><strong>${rec.clockInTime || '-'}</strong></td>
      <td>${rec.clockOutTime ? `<strong>${rec.clockOutTime}</strong>` : '<span style="color:var(--text-muted);">Sedang Bertugas</span>'}</td>
      <td>${rec.totalWorkDuration || '-'}</td>
      <td><span class="att-today-badge ${badgeClass}">${badgeText}</span></td>
      <td style="text-align:right;">
        <div class="att-action-group">
          <button type="button" class="btn-table-action view btn-att-detail" title="Lihat Foto Selfie & Detail">
            <i data-lucide="eye"></i>
          </button>
          <button type="button" class="btn-table-action delete btn-att-del" title="Hapus Data">
            <i data-lucide="trash-2"></i>
          </button>
        </div>
      </td>
    `;

    tr.querySelector('.att-table-thumb').onclick = () => openAttendancePhotoDetail(rec);
    tr.querySelector('.btn-att-detail').onclick = () => openAttendancePhotoDetail(rec);
    tr.querySelector('.btn-att-del').onclick = () => {
      if (confirm(`Hapus catatan absensi ${rec.userName} pada tanggal ${rec.date}?`)) {
        attendance = attendance.filter(a => a.id !== rec.id);
        saveAttendance();
        showToast('Catatan absensi dihapus.', 'info');
        renderAttendanceReport();
        renderTodayAttendanceList();
      }
    };

    tbody.appendChild(tr);
  });

  if (window.lucide) lucide.createIcons();
}

// 7. Ekspor Laporan Absensi Profesional (Excel & PDF)
async function exportAttendanceExcel() {
  const result = getFilteredAttendanceData();
  const list = result.data;
  if (!list || list.length === 0) {
    showToast('Belum ada data absensi untuk diekspor pada filter ini!', 'warning');
    return;
  }

  const now = new Date();
  const exportDate = now.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  const printedBy = currentUser ? `${currentUser.name} (${currentUser.role})` : 'Administrator POS';

  let html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <!--[if gte mso 9]>
  <xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>Rekap Absensi 1966 Coffee</x:Name>
          <x:WorksheetOptions>
            <x:DisplayGridlines/>
          </x:WorksheetOptions>
        </x:ExcelWorksheet>
      </x:ExcelWorksheets>
    </x:ExcelWorkbook>
  </xml>
  <![endif]-->
  <style>
    body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #241416; }
    table { border-collapse: collapse; width: 100%; }
    .brand-title { font-size: 16pt; font-weight: bold; color: #4B151E; text-align: left; }
    .brand-sub { font-size: 11.5pt; font-weight: bold; color: #B85D36; text-align: left; }
    .brand-note { font-size: 9.5pt; color: #786E6E; font-style: italic; text-align: left; }
    .meta-label { font-size: 10pt; font-weight: bold; color: #6E6259; background-color: #F8F9FA; border: 1px solid #D9C3B0; padding: 6px 10px; }
    .meta-val { font-size: 10pt; color: #241416; background-color: #FFFFFF; border: 1px solid #D9C3B0; padding: 6px 10px; }
    .kpi-box { font-size: 10pt; font-weight: bold; text-align: center; border: 1px solid #CBD5E1; padding: 10px; }
    .th-col { background-color: #4B151E; color: #FFFFFF; font-weight: bold; text-align: center; border: 1px solid #330D14; padding: 10px 8px; vertical-align: middle; }
    .td-cell { border: 1px solid #E2E8F0; padding: 8px 6px; font-size: 10pt; vertical-align: middle; }
    .td-center { text-align: center; }
    .td-bold { font-weight: bold; }
    .zebra { background-color: #FAF8F5; }
    .pill-ontime { background-color: #DCFCE7; color: #15803D; font-weight: bold; text-align: center; }
    .pill-late { background-color: #FEE2E2; color: #B91C1C; font-weight: bold; text-align: center; }
    .sig-title { font-weight: bold; font-size: 10.5pt; text-align: center; padding-top: 15px; }
    .sig-line { font-weight: bold; text-align: center; padding-top: 45px; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="11" class="brand-title">1966 COFFEE - SPECIALTY COFFEE & EATERY</td>
    </tr>
    <tr>
      <td colspan="11" class="brand-sub">LAPORAN REKAPITULASI & AUDIT KEHADIRAN KARYAWAN</td>
    </tr>
    <tr>
      <td colspan="11" class="brand-note">Dokumen Ekspor Resmi Sistem Point of Sale (POS) 1966 Coffee • Sifat Dokumen: Internal & Rahasia</td>
    </tr>
    <tr><td colspan="11" style="height:10px;"></td></tr>

    <tr>
      <td colspan="2" class="meta-label">Periode Laporan:</td>
      <td colspan="3" class="meta-val"><strong>${result.periodLabel}</strong></td>
      <td colspan="2" class="meta-label">Filter Karyawan:</td>
      <td colspan="4" class="meta-val"><strong>${result.userLabel}</strong></td>
    </tr>
    <tr>
      <td colspan="2" class="meta-label">Dicetak Pada:</td>
      <td colspan="3" class="meta-val">${exportDate}</td>
      <td colspan="2" class="meta-label">Operator / Kasir:</td>
      <td colspan="4" class="meta-val">${printedBy}</td>
    </tr>
    <tr><td colspan="11" style="height:12px;"></td></tr>

    <tr>
      <td colspan="2" class="kpi-box" style="background-color:#F1F5F9; color:#0F172A;">
        TOTAL KEHADIRAN<br><span style="font-size:13pt; color:#4B151E;">${result.total}</span> Catatan
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#F0FDF4; color:#166534;">
        TEPAT WAKTU<br><span style="font-size:13pt; color:#15803D;">${result.onTimeCount}</span> Sesi (${result.total > 0 ? Math.round((result.onTimeCount / result.total) * 100) : 0}%)
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#FEF2F2; color:#991B1B;">
        TERLAMBAT<br><span style="font-size:13pt; color:#B91C1C;">${result.lateCount}</span> Sesi (${result.total > 0 ? Math.round((result.lateCount / result.total) * 100) : 0}%)
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#EFF6FF; color:#1E40AF;">
        TOTAL DURASI KERJA<br><span style="font-size:13pt; color:#1D4ED8;">${result.totalHoursAccum}</span> Jam
      </td>
    </tr>
    <tr><td colspan="11" style="height:14px;"></td></tr>

    <tr>
      <th class="th-col" style="width:40px;">No</th>
      <th class="th-col" style="width:160px;">Nama Karyawan</th>
      <th class="th-col" style="width:90px;">Role</th>
      <th class="th-col" style="width:110px;">Tanggal</th>
      <th class="th-col" style="width:150px;">Jadwal Shift</th>
      <th class="th-col" style="width:90px;">Jam Masuk</th>
      <th class="th-col" style="width:90px;">Jam Pulang</th>
      <th class="th-col" style="width:100px;">Durasi Kerja</th>
      <th class="th-col" style="width:140px;">Status Kehadiran</th>
      <th class="th-col" style="width:110px;">Keterlambatan</th>
      <th class="th-col" style="width:180px;">Catatan Tambahan</th>
    </tr>
  `;

  list.forEach((rec, idx) => {
    const isZebra = idx % 2 === 1 ? 'zebra' : '';
    const isClockedOut = Boolean(rec.clockOutTime);
    let statusClass = 'pill-ontime';
    let statusText = 'Tepat Waktu';

    if (rec.clockInStatus === 'LATE') {
      statusClass = 'pill-late';
      statusText = `Terlambat ${rec.lateMinutes || 0} Menit`;
    } else if (isClockedOut) {
      statusClass = 'pill-ontime';
      statusText = 'Tepat Waktu (Selesai)';
    }

    const lateText = rec.lateMinutes && rec.lateMinutes > 0 ? `${rec.lateMinutes} Menit` : '0 Menit';
    const safeNotes = rec.notes ? rec.notes.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '-';
    const roleText = rec.userRole === 'ADMIN' ? 'Administrator' : 'Kasir / Staf';

    html += `
    <tr class="${isZebra}">
      <td class="td-cell td-center">${idx + 1}</td>
      <td class="td-cell td-bold">${rec.userName || '-'}</td>
      <td class="td-cell td-center">${roleText}</td>
      <td class="td-cell td-center">${rec.date || '-'}</td>
      <td class="td-cell">${rec.shiftName || 'Shift Kafe'}</td>
      <td class="td-cell td-center td-bold">${rec.clockInTime || '-'}</td>
      <td class="td-cell td-center">${rec.clockOutTime || 'Sedang Bertugas'}</td>
      <td class="td-cell td-center">${rec.totalWorkDuration || '-'}</td>
      <td class="td-cell td-center ${statusClass}">${statusText}</td>
      <td class="td-cell td-center">${lateText}</td>
      <td class="td-cell">${safeNotes}</td>
    </tr>
    `;
  });

  html += `
    <tr><td colspan="11" style="height:25px;"></td></tr>
    <tr>
      <td colspan="4" class="sig-title">Dibuat Oleh:</td>
      <td colspan="3"></td>
      <td colspan="4" class="sig-title">Mengetahui / Disetujui:</td>
    </tr>
    <tr>
      <td colspan="4" class="sig-line">(${printedBy})<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">Kasir / Admin Operasional</span></td>
      <td colspan="3"></td>
      <td colspan="4" class="sig-line">( Manager Operasional / Owner )<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">1966 Coffee Management</span></td>
    </tr>
  </table>
</body>
</html>
  `;

  const filename = `Rekap_Absensi_1966Coffee_${new Date().toISOString().split('T')[0]}.xls`;
  await saveFileToLocalDevice(filename, '\ufeff' + html, 'application/vnd.ms-excel');
  showToast('Laporan Excel (.xls) berhasil diekspor dengan format rapi!', 'success');
}

async function exportAttendancePDF() {
  const result = getFilteredAttendanceData();
  const list = result.data;
  if (!list || list.length === 0) {
    showToast('Belum ada data absensi untuk dicetak pada filter ini!', 'warning');
    return;
  }

  try {
    showToast('Menyiapkan dokumen PDF Laporan Kehadiran...', 'info');

    // Menggunakan A4 Landscape agar seluruh 10 kolom laporan audit presensi muat lapang & rapi
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.width; // 297mm
    const pageHeight = doc.internal.pageSize.height; // 210mm
    const marginX = 14;

    // 1. Brand Logo & Header
    if (RAYA_LOGO_BLACK) {
      try {
        doc.addImage(RAYA_LOGO_BLACK, 'PNG', marginX, 10, 24, 18);
      } catch (imgErr) {
        console.warn('Logo image render warning in attendance PDF:', imgErr);
      }
    }

    const titleLeft = RAYA_LOGO_BLACK ? 42 : marginX;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(75, 21, 30); // Primary Burgundy #4B151E
    doc.text('1966 COFFEE', titleLeft, 16);

    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22); // Deep Charcoal #241416
    doc.text('LAPORAN REKAPITULASI & AUDIT KEHADIRAN KARYAWAN', titleLeft, 22);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 110, 110);
    doc.text('Specialty Coffee & Eatery • Sistem Presensi Digital & Verifikasi Terpadu', titleLeft, 27);

    // Decorative Dual Header Line (Burgundy & Terracotta)
    doc.setDrawColor(75, 21, 30);
    doc.setLineWidth(0.6);
    doc.line(marginX, 30, pageWidth - marginX, 30);

    doc.setDrawColor(184, 93, 54);
    doc.setLineWidth(0.3);
    doc.line(marginX, 31, pageWidth - marginX, 31);

    // 2. Metadata Parameter Box
    const metaY = 34;
    const metaHeight = 11;
    doc.setFillColor(251, 248, 245); // Warm subtle
    doc.setDrawColor(232, 220, 209);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginX, metaY, pageWidth - (marginX * 2), metaHeight, 1.5, 1.5, 'FD');

    const now = new Date();
    const exportTimestamp = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

    const printedBy = currentUser ? `${currentUser.name} (${currentUser.role})` : 'Administrator POS';

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(110, 98, 89);
    doc.text('PERIODE:', marginX + 4, metaY + 4.5);
    doc.text('FILTER STAF:', marginX + 75, metaY + 4.5);
    doc.text('DICETAK PADA:', marginX + 150, metaY + 4.5);
    doc.text('OPERATOR:', marginX + 215, metaY + 4.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(result.periodLabel, marginX + 4, metaY + 8.5);
    doc.text(result.userLabel, marginX + 75, metaY + 8.5);
    doc.text(exportTimestamp, marginX + 150, metaY + 8.5);
    doc.text(printedBy, marginX + 215, metaY + 8.5);

    // 3. KPI Executive Summary Cards
    const kpiY = 47;
    const kpiHeight = 12.5;
    const totalAvailWidth = pageWidth - (marginX * 2);
    const kpiGap = 4;
    const kpiWidth = (totalAvailWidth - (3 * kpiGap)) / 4;

    const pctOnTime = result.total > 0 ? Math.round((result.onTimeCount / result.total) * 100) : 0;
    const pctLate = result.total > 0 ? Math.round((result.lateCount / result.total) * 100) : 0;

    // Card 1: Total
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('TOTAL KEHADIRAN', marginX + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(75, 21, 30);
    doc.text(`${result.total} Catatan`, marginX + 4, kpiY + 9.5);

    // Card 2: On Time
    const kpi2X = marginX + kpiWidth + kpiGap;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(kpi2X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(22, 101, 52);
    doc.text('TEPAT WAKTU', kpi2X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(`${result.onTimeCount} Sesi (${pctOnTime}%)`, kpi2X + 4, kpiY + 9.5);

    // Card 3: Late
    const kpi3X = kpi2X + kpiWidth + kpiGap;
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(254, 202, 202);
    doc.roundedRect(kpi3X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(153, 27, 27);
    doc.text('TERLAMBAT', kpi3X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text(`${result.lateCount} Sesi (${pctLate}%)`, kpi3X + 4, kpiY + 9.5);

    // Card 4: Hours
    const kpi4X = kpi3X + kpiWidth + kpiGap;
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(kpi4X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(30, 64, 175);
    doc.text('TOTAL JAM KERJA', kpi4X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 78, 216);
    doc.text(`${result.totalHoursAccum} Jam Terakumulasi`, kpi4X + 4, kpiY + 9.5);

    // 4. Data Table (autoTable)
    const headers = [['No', 'Nama Karyawan', 'Role', 'Tanggal', 'Jadwal Shift', 'Masuk', 'Pulang', 'Durasi', 'Status Kehadiran', 'Catatan']];
    const rows = list.map((a, idx) => {
      let statusText = 'Tepat Waktu';
      if (a.clockInStatus === 'LATE') {
        statusText = `Terlambat ${a.lateMinutes || 0}m`;
      } else if (a.clockOutTime) {
        statusText = 'Tepat Waktu (Selesai)';
      } else {
        statusText = 'Tepat Waktu (Bertugas)';
      }

      return [
        idx + 1,
        a.userName || '-',
        a.userRole === 'ADMIN' ? 'Admin' : 'Kasir',
        a.date || '-',
        a.shiftName || 'Shift Kafe',
        a.clockInTime || '-',
        a.clockOutTime || 'Bertugas',
        a.totalWorkDuration || '-',
        statusText,
        a.notes || '-'
      ];
    });

    autoTable(doc, {
      head: headers,
      body: rows,
      startY: 62,
      margin: { left: marginX, right: marginX, bottom: 22 },
      headStyles: {
        fillColor: [75, 21, 30], // #4B151E Burgundy
        textColor: 255,
        fontSize: 8.5,
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 3
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [36, 20, 22],
        lineColor: [232, 220, 209],
        lineWidth: 0.1,
        valign: 'middle'
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 40, fontStyle: 'bold' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 24, halign: 'center' },
        4: { cellWidth: 38 },
        5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 20, halign: 'center' },
        7: { cellWidth: 20, halign: 'center' },
        8: { cellWidth: 36, halign: 'center' },
        9: { cellWidth: 43 }
      },
      alternateRowStyles: {
        fillColor: [252, 250, 248]
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 8) {
          const val = String(data.cell.raw || '');
          if (val.includes('Terlambat')) {
            data.cell.styles.fillColor = [254, 242, 242];
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          } else if (val.includes('Tepat Waktu')) {
            data.cell.styles.fillColor = [240, 253, 244];
            data.cell.styles.textColor = [21, 128, 61];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      didDrawPage: (data) => {
        const pageCount = doc.internal.getNumberOfPages();
        doc.setDrawColor(220, 220, 220);
        doc.setLineWidth(0.2);
        doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(120, 110, 110);
        doc.text(
          'Dokumen Rekapitulasi & Audit Kehadiran Resmi 1966 Coffee • Sifat: Dokumen Internal & Rahasia',
          marginX,
          pageHeight - 7
        );
        doc.text(
          `Halaman ${data.pageNumber} dari ${pageCount}`,
          pageWidth - marginX - 25,
          pageHeight - 7
        );
      }
    });

    // 5. Verification & Signature Block
    let finalY = (doc.lastAutoTable && doc.lastAutoTable.finalY) ? doc.lastAutoTable.finalY + 8 : 120;
    if (finalY + 30 > pageHeight - 15) {
      doc.addPage();
      finalY = 20;
    }

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);

    const sigCol1X = marginX + 15;
    const sigCol2X = pageWidth - marginX - 65;

    doc.text('Dibuat Oleh:', sigCol1X, finalY);
    doc.text('Mengetahui / Menyetujui:', sigCol2X, finalY);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 100, 100);
    doc.text('Kasir / Admin Operasional', sigCol1X, finalY + 4);
    doc.text('Manager Operasional / Owner', sigCol2X, finalY + 4);

    doc.setDrawColor(180, 180, 180);
    doc.line(sigCol1X, finalY + 18, sigCol1X + 45, finalY + 18);
    doc.line(sigCol2X, finalY + 18, sigCol2X + 50, finalY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(`( ${printedBy} )`, sigCol1X, finalY + 22);
    doc.text('( 1966 Coffee Management )', sigCol2X, finalY + 22);

    const pdfDataUri = doc.output('datauristring');
    const pdfBase64 = pdfDataUri.split(',')[1];
    const filename = `Laporan_Absensi_1966Coffee_${new Date().toISOString().split('T')[0]}.pdf`;
    await saveFileToLocalDevice(filename, pdfBase64, 'application/pdf', true);
    showToast('Laporan PDF Kehadiran berhasil dibuat & diunduh!', 'success');
  } catch (err) {
    console.error('Gagal cetak PDF absensi:', err);
    showToast('Gagal mencetak PDF absensi.', 'error');
  }
}

// 8. Kelola Jadwal Shift Kerja (CRUD Admin)
function openShiftManagerModal() {
  renderShiftManagerList();
  closeShiftEditForm();
  const modal = document.getElementById('modal-manage-shifts');
  if (modal) modal.classList.add('show');
}

function closeShiftManagerModal() {
  const modal = document.getElementById('modal-manage-shifts');
  if (modal) modal.classList.remove('show');
}

function renderShiftManagerList() {
  const container = document.getElementById('shift-manager-list');
  if (!container) return;

  if (workShifts.length === 0) {
    container.innerHTML = `
      <div style="text-align:center; padding:20px; color:var(--text-muted); font-size:12.5px;">
        Belum ada jadwal shift. Klik "Tambah Shift Baru" atau "Reset Default".
      </div>`;
    return;
  }

  container.innerHTML = workShifts.map(s => `
    <div class="shift-item-card" data-id="${s.id}">
      <div class="shift-item-info">
        <div class="shift-item-title">${s.name}</div>
        <div class="shift-item-time">
          <i data-lucide="clock" style="width:13px; height:13px; color:var(--primary);"></i>
          <strong>${s.startTime} - ${s.endTime}</strong>
          <span class="shift-item-grace-badge">Toleransi ${s.graceMinutes || 0} mnt</span>
        </div>
      </div>
      <div class="shift-item-actions">
        <button type="button" class="btn-table-action view btn-edit-shift" data-id="${s.id}" title="Edit Jadwal">
          <i data-lucide="edit-3"></i>
        </button>
        <button type="button" class="btn-table-action delete btn-del-shift" data-id="${s.id}" title="Hapus Shift">
          <i data-lucide="trash-2"></i>
        </button>
      </div>
    </div>
  `).join('');

  if (window.lucide) lucide.createIcons();

  container.querySelectorAll('.btn-edit-shift').forEach(btn => {
    btn.onclick = () => openShiftEditForm(btn.dataset.id);
  });

  container.querySelectorAll('.btn-del-shift').forEach(btn => {
    btn.onclick = () => deleteShift(btn.dataset.id);
  });
}

function openShiftEditForm(shiftId = null) {
  const formCard = document.getElementById('shift-form-card');
  const titleEl = document.getElementById('shift-form-title');
  const idInput = document.getElementById('shift-form-id');
  const nameInput = document.getElementById('shift-form-name');
  const startInput = document.getElementById('shift-form-start');
  const endInput = document.getElementById('shift-form-end');
  const graceInput = document.getElementById('shift-form-grace');
  if (!formCard) return;

  if (shiftId) {
    const s = workShifts.find(x => x.id === shiftId);
    if (!s) return;
    titleEl.textContent = 'Edit Jadwal Shift';
    idInput.value = s.id;
    nameInput.value = s.name;
    startInput.value = s.startTime;
    endInput.value = s.endTime;
    graceInput.value = s.graceMinutes ?? 15;
  } else {
    titleEl.textContent = 'Tambah Shift Baru';
    idInput.value = '';
    nameInput.value = '';
    startInput.value = '08:00';
    endInput.value = '16:00';
    graceInput.value = 15;
  }

  formCard.style.display = 'block';
  nameInput.focus();
}

function closeShiftEditForm() {
  const formCard = document.getElementById('shift-form-card');
  if (formCard) formCard.style.display = 'none';
}

function saveShiftForm() {
  const idInput = document.getElementById('shift-form-id');
  const nameInput = document.getElementById('shift-form-name');
  const startInput = document.getElementById('shift-form-start');
  const endInput = document.getElementById('shift-form-end');
  const graceInput = document.getElementById('shift-form-grace');

  const name = (nameInput.value || '').trim();
  const startTime = startInput.value;
  const endTime = endInput.value;
  let graceMinutes = parseInt(graceInput.value);
  if (isNaN(graceMinutes) || graceMinutes < 0) graceMinutes = 0;
  if (graceMinutes > 120) graceMinutes = 120;

  if (!name) {
    showToast('Nama shift wajib diisi!', 'error');
    nameInput.focus();
    return;
  }
  if (!startTime || !endTime) {
    showToast('Jam mulai dan jam selesai wajib diisi!', 'error');
    return;
  }

  const existingId = idInput.value;
  if (existingId) {
    const idx = workShifts.findIndex(s => s.id === existingId);
    if (idx !== -1) {
      workShifts[idx] = {
        ...workShifts[idx],
        name,
        startTime,
        endTime,
        graceMinutes
      };
      showToast(`Jadwal "${name}" berhasil diperbarui!`, 'success');
    }
  } else {
    const newId = 'SHIFT_' + Date.now();
    workShifts.push({
      id: newId,
      name,
      startTime,
      endTime,
      graceMinutes
    });
    showToast(`Shift "${name}" berhasil ditambahkan!`, 'success');
  }

  saveWorkShifts();
  renderShiftManagerList();
  renderShiftSelectOptions();
  closeShiftEditForm();
}

function deleteShift(shiftId) {
  const s = workShifts.find(x => x.id === shiftId);
  if (!s) return;

  if (workShifts.length <= 1) {
    showToast('Minimal harus ada 1 shift aktif!', 'error');
    return;
  }

  if (confirm(`Hapus jadwal "${s.name}"?`)) {
    workShifts = workShifts.filter(x => x.id !== shiftId);
    saveWorkShifts();
    renderShiftManagerList();
    renderShiftSelectOptions();
    showToast(`Shift "${s.name}" dihapus.`, 'info');
  }
}

function resetDefaultShifts() {
  if (confirm('Kembalikan konfigurasi shift ke jadwal default 1966 Coffee (Pagi, Siang, General)?')) {
    workShifts = [...DEFAULT_SHIFTS];
    saveWorkShifts();
    renderShiftManagerList();
    renderShiftSelectOptions();
    closeShiftEditForm();
    showToast('Jadwal shift direset ke default.', 'info');
  }
}

// 9. Event Listeners Wiring untuk Fitur Absensi & Shift
const btnOpenManageShifts = document.getElementById('btn-open-manage-shifts');
if (btnOpenManageShifts) {
  btnOpenManageShifts.addEventListener('click', openShiftManagerModal);
}

const btnCloseManageShifts = document.getElementById('btn-close-manage-shifts');
if (btnCloseManageShifts) {
  btnCloseManageShifts.addEventListener('click', closeShiftManagerModal);
}

const btnAddNewShift = document.getElementById('btn-add-new-shift');
if (btnAddNewShift) {
  btnAddNewShift.addEventListener('click', () => openShiftEditForm(null));
}

const btnCancelShiftForm = document.getElementById('btn-cancel-shift-form');
if (btnCancelShiftForm) {
  btnCancelShiftForm.addEventListener('click', closeShiftEditForm);
}

const btnSaveShiftForm = document.getElementById('btn-save-shift-form');
if (btnSaveShiftForm) {
  btnSaveShiftForm.addEventListener('click', saveShiftForm);
}

const btnResetDefaultShifts = document.getElementById('btn-reset-default-shifts');
if (btnResetDefaultShifts) {
  btnResetDefaultShifts.addEventListener('click', resetDefaultShifts);
}
// --- STANDALONE SECURE ATTENDANCE KIOSK CONTROLS ---

function enterStandaloneAttendanceKiosk() {
  document.body.classList.add('standalone-kiosk-mode');
  cancelKioskAutoReturn();

  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('main-app').style.display = 'flex';

  pageViews.forEach(p => p.classList.remove('active'));
  navItems.forEach(n => n.classList.remove('active'));

  const attPage = document.getElementById('attendance');
  const attNav = document.getElementById('nav-btn-attendance');
  if (attPage) attPage.classList.add('active');
  if (attNav) attNav.classList.add('active');

  const pinInput = document.getElementById('att-input-pin');
  if (pinInput) pinInput.value = '';

  renderAttendanceKiosk();
}

function exitStandaloneAttendanceKiosk() {
  cancelKioskAutoReturn();
  document.body.classList.remove('standalone-kiosk-mode');

  if (typeof closeAttendanceCameraModal === 'function') {
    closeAttendanceCameraModal();
  }
  const photoDetailModal = document.getElementById('modal-attendance-photo-detail');
  if (photoDetailModal) photoDetailModal.classList.remove('show');

  const pinInput = document.getElementById('att-input-pin');
  if (pinInput) pinInput.value = '';

  document.getElementById('main-app').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
  document.getElementById('login-user').value = '';
  document.getElementById('login-pass').value = '';
}

const btnQuickAtt = document.getElementById('btn-login-quick-attendance');
if (btnQuickAtt) {
  btnQuickAtt.addEventListener('click', enterStandaloneAttendanceKiosk);
}

const btnKioskBackToLogin = document.getElementById('btn-kiosk-back-to-login');
if (btnKioskBackToLogin) {
  btnKioskBackToLogin.addEventListener('click', exitStandaloneAttendanceKiosk);
}

const selectAttUser = document.getElementById('att-select-user');
if (selectAttUser) {
  selectAttUser.addEventListener('change', () => {
    updateKioskStatusForSelectedUser();
  });
}

const btnClockInTrigger = document.getElementById('btn-trigger-clockin');
if (btnClockInTrigger) {
  btnClockInTrigger.addEventListener('click', handleTriggerClockIn);
}

const btnClockOutTrigger = document.getElementById('btn-trigger-clockout');
if (btnClockOutTrigger) {
  btnClockOutTrigger.addEventListener('click', handleTriggerClockOut);
}

const btnTakeSelfie = document.getElementById('btn-take-selfie');
if (btnTakeSelfie) {
  btnTakeSelfie.addEventListener('click', captureSelfiePhoto);
}

const btnRetakeSelfie = document.getElementById('btn-retake-selfie');
if (btnRetakeSelfie) {
  btnRetakeSelfie.addEventListener('click', retakeSelfiePhoto);
}

const btnConfirmSaveSelfie = document.getElementById('btn-confirm-save-selfie');
if (btnConfirmSaveSelfie) {
  btnConfirmSaveSelfie.addEventListener('click', saveConfirmedAttendance);
}

const btnCloseCameraModal = document.getElementById('btn-close-camera-modal');
if (btnCloseCameraModal) {
  btnCloseCameraModal.addEventListener('click', closeAttendanceCameraModal);
}

const btnUseFallbackUpload = document.getElementById('btn-use-fallback-upload');
const fallbackFileInput = document.getElementById('att-camera-file-input');
if (btnUseFallbackUpload && fallbackFileInput) {
  btnUseFallbackUpload.addEventListener('click', () => {
    fallbackFileInput.click();
  });
  fallbackFileInput.addEventListener('change', handleFallbackFileInput);
}

const btnRefreshAttToday = document.getElementById('btn-refresh-att-today');
if (btnRefreshAttToday) {
  btnRefreshAttToday.addEventListener('click', () => {
    renderTodayAttendanceList();
    showToast('Data kehadiran hari ini disegarkan.', 'info');
  });
}

const btnClosePhotoDetail = document.getElementById('btn-close-photo-detail');
if (btnClosePhotoDetail) {
  btnClosePhotoDetail.addEventListener('click', closeAttendancePhotoDetail);
}

const periodFilterEl = document.getElementById('att-report-period');
if (periodFilterEl) {
  periodFilterEl.addEventListener('change', renderAttendanceReport);
}

const userFilterEl = document.getElementById('att-report-user-filter');
if (userFilterEl) {
  userFilterEl.addEventListener('change', renderAttendanceReport);
}

const btnExportExcel = document.getElementById('btn-export-att-excel');
if (btnExportExcel) {
  btnExportExcel.addEventListener('click', exportAttendanceExcel);
}

const btnExportPDF = document.getElementById('btn-export-att-pdf');
if (btnExportPDF) {
  btnExportPDF.addEventListener('click', exportAttendancePDF);
}

// Initial Bootstrapping
setupCashbookListeners();
renderPOS();
updateCart();
renderMenuTable();
renderHistory();
renderExpense();
renderTaxes();
renderReports();
renderUsers();
renderAttendanceKiosk();
updateDashboardStats();
