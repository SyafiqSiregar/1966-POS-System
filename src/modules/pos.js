import { lucide } from '../icons.js';
import { connectBluetoothPrinter, printDirectBluetooth, printViaRawBtIntent } from '../../thermal-printer.js';
import { formatRp, showToast } from '../core/utils.js';
import { state, hooks, saveHistory, generateNextTrxId } from '../core/store.js';
import { getActiveShiftSlotForDate } from './cashbook-calc.js';

const posGrid = document.getElementById('pos-grid');
const cartItemsContainer = document.getElementById('cart-items');
const cartSubtotalEl = document.getElementById('cart-subtotal');
const cartDiscountEl = document.getElementById('cart-discount');
const cartTaxEl = document.getElementById('cart-tax');
const cartTotalEl = document.getElementById('cart-total');
const searchInput = document.getElementById('pos-search');
const filterBtns = document.querySelectorAll('.filter-btn');
const orderRefInput = document.getElementById('order-reference');

// --------------------------------------------------
// POS Logic & Rendering
// --------------------------------------------------
export function renderPOS(filter = 'all', search = '') {
  posGrid.innerHTML = '';
  
  const filtered = state.products.filter(p => {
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

// --------------------------------------------------
export function addToCart(id) {
  const product = state.products.find(p => p.id === id);
  if (!product) return;
  
  const existing = state.cart.find(c => c.id === id);
  if (existing) {
    existing.qty++;
  } else {
    state.cart.push({ ...product, qty: 1, notes: '' });
  }
  updateCart();
}

export const openNotes = (id) => {
  const item = state.cart.find(c => c.id === id);
  if (!item) return;
  document.getElementById('input-notes-id').value = id;
  document.getElementById('input-notes-text').value = item.notes || '';
  document.getElementById('modal-notes').classList.add('show');
};


export function updateCartQty(id, delta) {
  const item = state.cart.find(c => c.id === id);
  if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) {
    state.cart = state.cart.filter(c => c.id !== id);
  }
  updateCart();
}

export function updateCart() {
  cartItemsContainer.innerHTML = '';
  
  if (state.cart.length === 0) {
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
  state.cart.forEach(item => {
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
  if (state.currentDiscountType === 'PERCENT') {
    discountNominal = subtotal * (state.currentDiscountVal / 100);
  } else {
    discountNominal = state.currentDiscountVal;
  }
  if (discountNominal > subtotal) discountNominal = subtotal;

  const afterDiscount = subtotal - discountNominal;
  
  // Calculate Active Taxes
  let totalTaxPct = state.taxes.filter(t => t.active).reduce((sum, t) => sum + t.pct, 0);
  const taxNominal = Math.round(afterDiscount * (totalTaxPct / 100));
  const grandTotal = Math.round(afterDiscount + taxNominal);
  
  cartSubtotalEl.textContent = formatRp(subtotal);
  if (cartDiscountEl) cartDiscountEl.textContent = '-Rp ' + discountNominal.toLocaleString('id-ID');
  if (cartTaxEl) cartTaxEl.textContent = formatRp(taxNominal);
  cartTotalEl.textContent = formatRp(grandTotal);
}


// --------------------------------------------------
let currentTotal = 0;
let paymentMethod = 'TUNAI';
let cashInputValue = '';


export function appendNumpad(val) {
  if (cashInputValue === '0' || cashInputValue === currentTotal.toString()) {
    cashInputValue = val;
  } else {
    cashInputValue += val;
  }
  updateCashDisplay();
};

export function clearNumpad() {
  cashInputValue = '0';
  updateCashDisplay();
};

export function backspaceNumpad() {
  cashInputValue = cashInputValue.slice(0, -1);
  if (cashInputValue === '') cashInputValue = '0';
  updateCashDisplay();
};

export function setExactCash() {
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


// --------------------------------------------------
window.currentReceiptTrx = null;
window.receiptPaperWidth = 32; // 32 chars for 58mm, 48 chars for 80mm

export function setReceiptPaperWidth(width) {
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

export async function handlePrintBluetooth() {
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

export function handlePrintRawBt() {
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

export async function handleScanBluetoothPrinter() {
  try {
    showToast('Mencari printer thermal Bluetooth di sekitar...', 'info');
    const deviceName = await connectBluetoothPrinter();
    showToast(`Printer Bluetooth terhubung: ${deviceName}`, 'success');
  } catch (err) {
    showToast(err.message || 'Pencarian printer dibatalkan', 'error');
  }
};

export function openReceiptModal(param) {
  const trx = typeof param === 'string' ? state.history.find(t => t.id === param) : param;
  if (!trx) return;
  window.currentReceiptTrx = trx;

  const cashierDisplay = trx.cashierName || (state.currentUser ? state.currentUser.name : 'Kasir 1966');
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

let posBound = false;
export function initPOS() {
  if (posBound) return;
  posBound = true;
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
document.getElementById('btn-save-notes').addEventListener('click', () => {
  const id = parseInt(document.getElementById('input-notes-id').value);
  const text = document.getElementById('input-notes-text').value.trim();
  const item = state.cart.find(c => c.id === id);
  if (item) item.notes = text;
  document.getElementById('modal-notes').classList.remove('show');
  updateCart();
});

document.getElementById('btn-apply-discount').addEventListener('click', () => {
  state.currentDiscountType = document.getElementById('input-disc-type').value;
  state.currentDiscountVal = parseFloat(document.getElementById('input-disc-val').value) || 0;
  document.getElementById('modal-discount').classList.remove('show');
  updateCart();
});

document.getElementById('btn-clear-cart').addEventListener('click', () => {
  if (state.cart.length > 0) {
    state.cart = [];
    state.currentDiscountVal = 0;
    orderRefInput.value = '';
    updateCart();
    showToast('Pesanan direset', 'info');
  }
});

// --------------------------------------------------
// Checkout & Payment Logic (Tablet Touch Numpad)
document.getElementById('btn-checkout').addEventListener('click', () => {
  if (state.cart.length === 0) return showToast('Pilih menu terlebih dahulu!', 'error');
  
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
  if (state.currentOrderType === 'TAKE_AWAY') typeText = 'Takeaway';
  if (state.currentOrderType === 'DELIVERY' || state.currentOrderType === 'CARWASH') typeText = 'Delivery';
  
  const refText = orderRefInput.value.trim() || '-';

  // Subtotal & discount & tax
  const subtotalStr = document.getElementById('cart-subtotal').textContent.replace(/[Rp\s.]/g, '');
  const subtotal = parseInt(subtotalStr) || 0;
  const discountStr = document.getElementById('cart-discount').textContent.replace(/[-Rp\s.]/g, '');
  const discount = parseInt(discountStr) || 0;
  const taxStr = document.getElementById('cart-tax').textContent.replace(/[Rp\s.]/g, '');
  const tax = parseInt(taxStr) || 0;

  const cashierName = state.currentUser ? state.currentUser.name : 'Kasir 1966';
  const cashierId = state.currentUser ? state.currentUser.id : 'USR-1';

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
    items: JSON.parse(JSON.stringify(state.cart)),
    subtotal,
    discount,
    tax,
    total: currentTotal,
    paid: cash,
    change: cash > currentTotal ? cash - currentTotal : 0,
    method: paymentMethod,
    status: 'Selesai'
  };
  
  state.history.unshift(newTrx);
  saveHistory(); // Simpan ke database lokal permanen
  
  hooks.onUpdateDashboardStats();
  hooks.onRenderHistory();
  hooks.onRenderExpense();
  hooks.onRenderReports();
  
  document.getElementById('modal-payment').classList.remove('show');
  
  // Clear Active Cart
  state.cart = [];
  state.currentDiscountVal = 0;
  orderRefInput.value = '';
  updateCart();
  
  showToast(`Transaksi ${newTrx.id} Berhasil (${paymentMethod})`, 'success');
  
  // Auto-open thermal receipt preview
  openReceiptModal(newTrx);
});

// --------------------------------------------------
// Thermal Receipt Modal & Print
}
