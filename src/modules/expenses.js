import { lucide } from '../icons.js';
import { formatRp, formatSignedRp, formatDateIndo, escHtml, todayIso, showToast } from '../core/utils.js';
import { state, hooks, isAdminUser, saveExpenses } from '../core/store.js';
import {
  readCashbookDay, getActiveShiftSlotForDate, getItemShiftSlot,
  getCashbookCalculation, isExpenseShiftLocked, getOpenShiftTargetForSettlement
} from './cashbook-calc.js';

export function openAddExpenseModal() {
  const modal = document.getElementById('modal-add-expense');
  if (!modal) return;

  const defaultDate = state.activeCashbookDate || new Date().toISOString().split('T')[0];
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

// Confirm Reimbursement (1-Click Action, mendukung pelunasan lintas shift/tanggal berbasis kas aktif)
export function confirmReimbursement(id) {
  const exp = state.expenses.find(e => String(e.id) === String(id));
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
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  const shiftLabel = settleSlot === 'SHIFT_2' ? 'Shift 2' : 'Shift 1';
  showToast(
    origLocked
      ? `Talangan ${emp} (${nominalStr}) lunas — potongan kas dicatat di ${shiftLabel} (${formatDateIndo(settleDate)})`
      : `Uang talangan ${emp} sebesar ${nominalStr} telah lunas diganti kasir`,
    'success'
  );
};

// Open Edit Expense Modal
export function openEditExpense(id) {
  const exp = state.expenses.find(e => String(e.id) === String(id));
  if (!exp) return;
  if (isExpenseShiftLocked(exp)) {
    return showToast('Shift catatan ini sudah dikunci. Minta Admin membuka kunci terlebih dahulu.', 'error');
  }

  state.editingExpenseId = exp.id;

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


export function deleteExpense(id) {
  const exp = state.expenses.find(e => String(e.id) === String(id));
  if (isExpenseShiftLocked(exp)) {
    return showToast('Shift catatan ini sudah dikunci. Minta Admin membuka kunci terlebih dahulu.', 'error');
  }
  if (!confirm('Hapus catatan pengeluaran ini? Laba bersih dan laporan omset akan diperbarui otomatis.')) {
    return;
  }

  state.expenses = state.expenses.filter(e => String(e.id) !== String(id));
  saveExpenses();

  document.getElementById('modal-edit-expense')?.classList.remove('show');
  renderExpense();
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  showToast('Catatan pengeluaran telah dihapus', 'info');
  state.editingExpenseId = null;
};

export function loadMoreExpenseHistory() {
  state.expenseDateVisibleLimit += 14;
  renderExpenseHistory();
};

// Render Expense & Daily Cashbook
export function renderExpense() {
  hooks.onRenderCashbookSheet(state.activeCashbookDate);

  // Perbarui badge jumlah talangan belum lunas secara ringan tanpa merender ulang tabel riwayat tersembunyi
  const tabBadgeReimbEl = document.getElementById('tab-badge-reimb');
  if (tabBadgeReimbEl) {
    let pendingReimbCount = 0;
    for (let i = 0; i < state.expenses.length; i++) {
      if (state.expenses[i].fundSource === 'KARYAWAN' && state.expenses[i].reimbursementStatus === 'PENDING') {
        pendingReimbCount++;
      }
    }
    if (pendingReimbCount > 0 && state.currentExpenseMode !== 'HISTORY') {
      tabBadgeReimbEl.style.display = 'inline-block';
      tabBadgeReimbEl.textContent = `${pendingReimbCount} Talangan`;
    } else {
      tabBadgeReimbEl.style.display = 'none';
    }
  }

  if (state.currentExpenseMode === 'HISTORY') {
    renderExpenseHistory();
  }
}

export function renderExpenseHistory() {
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

  state.expenses.forEach(e => {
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
    if (pendingReimbCount > 0 && state.currentExpenseMode !== 'HISTORY') {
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
  let filtered = state.expenses.slice();
  if (state.currentExpenseFilter === 'KASIR') {
    filtered = filtered.filter(e => e.fundSource === 'KASIR');
  } else if (state.currentExpenseFilter === 'PENDING') {
    filtered = filtered.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING');
  } else if (state.currentExpenseFilter === 'SETTLED') {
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
    if (state.currentExpenseFilter === 'KASIR') emptyMsg = 'Belum ada pengeluaran dari kas kasir toko.';
    if (state.currentExpenseFilter === 'PENDING') emptyMsg = 'Tidak ada uang talangan karyawan yang menanti penggantian.';
    if (state.currentExpenseFilter === 'SETTLED') emptyMsg = 'Belum ada riwayat talangan karyawan yang telah lunas diganti.';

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
    if (idx < state.expenseDateVisibleLimit || hasPending) {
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


let expensesBound = false;
export function initExpenses() {
  if (expensesBound) return;
  expensesBound = true;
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
    recordedBy: state.currentUser ? state.currentUser.name : 'Kasir 1966',
    timestamp: Date.now()
  };

  state.expenses.unshift(newExpense);
  saveExpenses();
  state.activeCashbookDate = isoDate;
  state.activeCashbookShift = targetShift;

  document.getElementById('modal-add-expense')?.classList.remove('show');
  renderExpense();
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  if (fundSource === 'KARYAWAN' && reimbursementStatus === 'PENDING') {
    showToast(`Pengeluaran dicatat sebagai talangan ${employeeName} (Menunggu Penggantian)`, 'info');
  } else {
    showToast('Pengeluaran berhasil dicatat ke sistem', 'success');
  }
});
document.getElementById('btn-save-edit-expense')?.addEventListener('click', () => {
  if (!state.editingExpenseId) return;
  const exp = state.expenses.find(e => String(e.id) === String(state.editingExpenseId));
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
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  showToast('Catatan pengeluaran berhasil diperbarui', 'success');
  state.editingExpenseId = null;
});

document.getElementById('btn-delete-expense')?.addEventListener('click', () => {
  if (state.editingExpenseId) {
    deleteExpense(state.editingExpenseId);
  }
});

// Expense Filter Tabs & Touch-Scrollable Filter Chips
document.querySelectorAll('.filter-chip[data-expense-filter], .service-tab-btn[data-expense-filter]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.filter-chip[data-expense-filter], .service-tab-btn[data-expense-filter]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.currentExpenseFilter = e.currentTarget.dataset.expenseFilter;
    state.expenseDateVisibleLimit = 14;
    renderExpense();
  });
});
}
