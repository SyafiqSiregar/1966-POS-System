import { showToast, escHtml } from '../core/utils.js';
import { state, hooks, STORAGE_KEYS, saveStorage, saveUsers, cancelKioskAutoReturn } from '../core/store.js';

const navItems = document.querySelectorAll('.nav-item[data-target]');
const pageViews = document.querySelectorAll('.page-view');
const drawerMenu = document.getElementById('drawer-menu');
const orderRefInput = document.getElementById('order-reference');

// --- Auth / Login Logic with Role-Based Access ---
export function applyUserSession(user) {
  state.currentUser = user;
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

export function handleLogin() {
  const usernameInput = document.getElementById('login-user').value.trim().toLowerCase();
  const passwordInput = document.getElementById('login-pass').value.trim();

  if (!usernameInput) {
    showToast('Masukkan username Anda!', 'error');
    return;
  }

  let foundUser = state.users.find(u => u.username && u.username.toLowerCase() === usernameInput);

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
    state.users.unshift(foundUser);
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

let authBound = false;
export function initAuth() {
  if (authBound) return;
  authBound = true;
document.getElementById('btn-login').addEventListener('click', handleLogin);
document.getElementById('login-pass')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleLogin();
});
document.getElementById('login-user')?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') handleLogin();
});

document.getElementById('btn-logout').addEventListener('click', () => {
  state.currentUser = null;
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
if (state.currentUser && state.currentUser.username) {
  const freshUser = state.users.find(u => u.id === state.currentUser.id || u.username === state.currentUser.username);
  if (freshUser && freshUser.status === 'ACTIVE') {
    applyUserSession(freshUser);
  } else {
    state.currentUser = null;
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
    if (!state.currentUser) {
      showToast('Akses ditolak: Silakan login terlebih dahulu!', 'error');
      if (typeof hooks.onExitStandaloneKiosk === 'function') {
        hooks.onExitStandaloneKiosk();
      }
      return;
    }

    // Role-based protection: Kasir tidak boleh akses menu admin-only
    if (state.currentUser.role === 'KASIR' && e.currentTarget.classList.contains('admin-only')) {
      showToast('Akses dibatasi hanya untuk Administrator!', 'error');
      return;
    }
    
    navItems.forEach(n => n.classList.remove('active'));
    e.currentTarget.classList.add('active');
    
    pageViews.forEach(p => p.classList.remove('active'));
    const targetPage = document.getElementById(target);
    if (targetPage) targetPage.classList.add('active');

    if (target === 'users') {
      hooks.onRenderUsers();
    } else if (target === 'expense') {
      hooks.onRenderExpense();
    } else if (target === 'reports') {
      hooks.onRenderReports();
    } else if (target === 'dashboard') {
      hooks.onUpdateDashboardStats();
    } else if (target === 'attendance') {
      hooks.onRenderAttendanceKiosk();
    } else if (target === 'attendance-report') {
      hooks.onRenderAttendanceReport();
    }
    
    drawerMenu.classList.remove('show');
  });
});

// --- Order Type Selector for Tablets ---
document.querySelectorAll('.order-type-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.order-type-btn').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.currentOrderType = e.currentTarget.dataset.type;
    
    if (state.currentOrderType === 'DINE_IN') orderRefInput.placeholder = 'No. Meja...';
    else if (state.currentOrderType === 'TAKE_AWAY') orderRefInput.placeholder = 'Nama Pelanggan...';
    else if (state.currentOrderType === 'DELIVERY' || state.currentOrderType === 'CARWASH') orderRefInput.placeholder = 'Catatan Ojol / Delivery...';
  });
});
}
