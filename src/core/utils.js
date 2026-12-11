// @ts-check
import { lucide } from '../icons.js';

// --- Toast Notifications ---
/** @param {string} msg @param {'info'|'success'|'error'|'warning'} [type] */
export function showToast(msg, type = 'info') {
  if (typeof document === 'undefined') return;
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
}

// Format Currency Utilities
export const formatRp = (num) => `Rp ${(num || 0).toLocaleString('id-ID')}`;

export function formatSignedRp(num) {
  const n = Number(num) || 0;
  if (n < 0) return `-Rp ${Math.abs(n).toLocaleString('id-ID')}`;
  if (n > 0) return `+Rp ${n.toLocaleString('id-ID')}`;
  return 'Rp 0';
}

export function parseRpInput(rawVal) {
  const digits = String(rawVal ?? '').replace(/\D+/g, '');
  if (!digits) return null;
  return Math.max(0, parseInt(digits, 10) || 0);
}

export function formatRpInput(numVal) {
  if (numVal === null || numVal === undefined || numVal === '') return '';
  const n = Math.max(0, Number(numVal) || 0);
  return n.toLocaleString('id-ID');
}

/** @param {number} mins @param {boolean} [short] */
export function formatDurationMinutes(mins, short = false) {
  const total = Math.max(0, Math.round(Number(mins) || 0));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const mUnit = short ? 'mnt' : 'menit';
  if (h === 0) return `${m} ${mUnit}`;
  if (m === 0) return `${h} jam`;
  return `${h} jam ${m} ${mUnit}`;
}

// HTML Escape Utility
export function escHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// Date Utilities
export const todayStr = new Date().toLocaleDateString('id-ID', {
  weekday: 'long',
  year: 'numeric',
  month: 'long',
  day: 'numeric'
});

export const todayIso = new Date().toISOString().split('T')[0];
export const todayFormatted = new Date().toLocaleDateString('id-ID');

export function getLocalIsoDate(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getOffsetIsoDate(deltaDays) {
  const d = new Date();
  d.setDate(d.getDate() + deltaDays);
  return getLocalIsoDate(d);
}

export function formatDateIndo(isoStr) {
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

export function formatDashHeaderDate(isoDate) {
  if (!isoDate || isoDate === 'ALL') return 'Semua Tanggal';
  const [yy, mm, dd] = isoDate.split('-').map(Number);
  const dt = new Date(yy, (mm || 1) - 1, dd || 1);
  if (isNaN(dt.getTime())) return todayStr;
  return dt.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function formatShortDateId(isoDate) {
  const [yy, mm, dd] = String(isoDate).split('-').map(Number);
  const dt = new Date(yy, (mm || 1) - 1, dd || 1);
  if (isNaN(dt.getTime())) return isoDate;
  return dt.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

export function getTrxIsoDate(trx) {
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

export function getTrxDateObj(trx) {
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

export function getExpenseIsoDate(exp) {
  if (exp && exp.isoDate) return exp.isoDate;
  if (exp && exp.date) {
    const parts = String(exp.date).split('/');
    if (parts.length === 3) {
      return `${parts[2]}-${String(parts[1]).padStart(2, '0')}-${String(parts[0]).padStart(2, '0')}`;
    }
  }
  return '';
}

// Product / Transaction Classification Utilities
export function isFoodCategory(cat) {
  const c = String(cat || '').toUpperCase();
  return c === 'MAKANAN' || c === 'SNACK' || c === 'CUCI' || c === 'FOOD';
}

export function getTrxServices(trx) {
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
