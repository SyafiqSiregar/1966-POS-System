import { lucide } from '../icons.js';
import {
  formatRp, formatSignedRp, formatDateIndo, parseRpInput, formatRpInput, escHtml, showToast
} from '../core/utils.js';
import { state, hooks, isAdminUser, saveCashbook, saveExpenses } from '../core/store.js';
import {
  CASHBOOK_DENOM_LIST, createEmptyDenominations, readCashbookDay, ensureCashbookDay,
  ensureCashbookEntry, getActiveShiftSlotForDate, getCarryOverModalForDate,
  calcDenomTotal, getCashbookCalculation, getDailyCashbookSummary, getOpenShiftTargetForSettlement
} from './cashbook-calc.js';
import {
  setFieldError, clearQuickExpenseErrors, toggleModalAwalEdit, toggleOmsetManualEdit,
  ensureDenomGridBuilt, syncCashbookDenomAndStep3, renderDailySummaryPanel, renderCashbookSheet
} from './cashbook-render.js';

let activeQuickFundSource = 'KASIR';


export function switchCashbookShift(shiftId) {
  state.activeCashbookShift = (shiftId === 'SHIFT_2' || shiftId === 'SUMMARY') ? shiftId : 'SHIFT_1';
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  clearQuickExpenseErrors();
  renderCashbookSheet(state.activeCashbookDate);
};

export function toggleShift1FullDay(checked) {
  if (state.activeCashbookShift !== 'SHIFT_1') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, 'SHIFT_1');
  if (entry.isSaved) {
    showToast('Shift 1 sudah dikunci.', 'error');
    renderCashbookSheet(state.activeCashbookDate);
    return;
  }
  entry.closeAsFullDay = !!checked;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(state.activeCashbookDate);
};

export function switchExpenseMode(mode) {
  state.currentExpenseMode = mode === 'HISTORY' ? 'HISTORY' : 'CASHBOOK';
  const isHistory = state.currentExpenseMode === 'HISTORY';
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
    printTopBtn.style.display = (isHistory || state.activeCashbookShift === 'SUMMARY') ? 'none' : 'inline-flex';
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
    const pendingCount = state.expenses.filter(e => e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING').length;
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
    state.expenseDateVisibleLimit = 14;
    hooks.onRenderExpenseHistory();
  }
  lucide.createIcons();
};

export function toggleExpenseHistoryView() {
  switchExpenseMode(state.currentExpenseMode === 'CASHBOOK' ? 'HISTORY' : 'CASHBOOK');
};

export function selectCashbookDivisi(divisi) {
  const catSelect = document.getElementById('cashbook-quick-cat');
  if (catSelect) catSelect.value = divisi;
  document.querySelectorAll('.cb-divisi-grid .cb-divisi-btn').forEach(btn => {
    const isSelected = btn.getAttribute('data-divisi') === divisi;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
  });
};

export function selectCashbookFundSource(source) {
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

export function toggleDenomCalculator(forceState) {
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
    syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
    drawer.scrollIntoView({ behavior: 'instant', block: 'start' });
  }
};

export function updateCashbookDenom(denom, delta, exactVal = null) {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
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
  syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
};

export function resetCashbookDenominations() {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.manualPhysicalCash = null;
  entry.denominations = createEmptyDenominations();
  entry.koinAmount = 0;
  entry.denomTouched = false;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(state.activeCashbookDate);
  showToast('Hitungan uang fisik direset ke 0', 'info');
};

export function toggleBlindCountMode() {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  if (entry.isSaved) return;
  entry.systemPreviewOpen = !entry.systemPreviewOpen;
  entry.updatedAt = Date.now();
  saveCashbook();
  renderCashbookSheet(state.activeCashbookDate);
};

export function setQuickModalAwal(amount) {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.modalAwal = Math.max(0, Number(amount) || 0);
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleModalAwalEdit(false);
  hooks.onRenderExpense();
  showToast(`Modal Awal Shift diatur ke ${formatRp(entry.modalAwal)}`, 'info');
};

export function applyQuickSplit(saveVal, modalEsokVal) {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  if (entry.isSaved) return showToast('Shift sudah dikunci.', 'error');
  entry.saveAmount = Math.max(0, Number(saveVal) || 0);
  entry.modalEsok = Math.max(0, Number(modalEsokVal) || 0);
  entry.lastEditedAlloc = 'SAVE';
  entry.updatedAt = Date.now();
  saveCashbook();
  syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
  showToast(`Dibagi: Setor ${formatRp(entry.saveAmount)} & Modal Besok ${formatRp(entry.modalEsok)}`, 'success');
};

export function shiftCashbookDate(deltaDays) {
  try {
    const parts = (state.activeCashbookDate || new Date().toISOString().split('T')[0]).split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    d.setDate(d.getDate() + deltaDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    state.activeCashbookDate = `${yyyy}-${mm}-${dd}`;
    state.activeCashbookShift = getActiveShiftSlotForDate(state.activeCashbookDate);
    toggleModalAwalEdit(false);
    toggleOmsetManualEdit(false);
    toggleDenomCalculator(false);
    hooks.onRenderExpense();
  } catch (err) {
    console.error(err);
  }
};

export function setCashbookToday() {
  state.activeCashbookDate = new Date().toISOString().split('T')[0];
  state.activeCashbookShift = getActiveShiftSlotForDate(state.activeCashbookDate);
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  hooks.onRenderExpense();
};

export function selectCashbookDate(isoDate) {
  if (!isoDate) return;
  state.activeCashbookDate = isoDate;
  state.activeCashbookShift = getActiveShiftSlotForDate(isoDate);
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);
  switchExpenseMode('CASHBOOK');
  hooks.onRenderExpense();
  const sheet = document.getElementById('cashbook-sheet');
  if (sheet) sheet.scrollIntoView({ behavior: 'smooth', block: 'start' });
};

export function resetCashbookModalToCarryOver() {
  if (!isAdminUser()) return showToast('Hanya Admin/Owner yang dapat mengubah Modal Awal.', 'error');
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  entry.modalAwal = null;
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleModalAwalEdit(false);
  hooks.onRenderExpense();
  showToast('Modal Awal dikembalikan ke nilai estafet otomatis', 'info');
};

export function resetCashbookOmsetToPos() {
  if (!isAdminUser()) return showToast('Hanya Admin/Owner yang dapat mengubah omset manual.', 'error');
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  entry.manualPendapatan = null;
  entry.manualOnline = null;
  entry.updatedAt = Date.now();
  saveCashbook();
  toggleOmsetManualEdit(false);
  hooks.onRenderExpense();
  showToast('Penjualan & Non-Tunai dikembalikan ke data transaksi POS otomatis', 'info');
};

export function handleQuickAddExpense() {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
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

  const isoDate = state.activeCashbookDate || new Date().toISOString().split('T')[0];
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
    shiftSlot: state.activeCashbookShift === 'SHIFT_2' ? 'SHIFT_2' : 'SHIFT_1',
    recordedBy: state.currentUser ? state.currentUser.name : 'Kasir 1966',
    timestamp: Date.now()
  };

  state.expenses.unshift(newExpense);
  saveExpenses();

  if (descInput) {
    descInput.value = '';
    descInput.focus();
  }
  if (amtInput) amtInput.value = '';
  if (empInput) empInput.value = '';
  clearQuickExpenseErrors();

  hooks.onRenderExpense();
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();
  if (fundSource === 'KARYAWAN') {
    showToast(`Talangan "${desc}" (${formatRp(amount)}) oleh ${employeeName} berhasil dicatat`, 'info');
  } else {
    showToast(`Pengeluaran laci "${desc}" (${formatRp(amount)}) berhasil dicatat`, 'success');
  }
};

export function requestCloseShiftConfirmation() {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  if (entry.isSaved) return;

  const cbPre = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
  if (cbPre.shift1PendingHandover || cbPre.shift1ClosedFullDay) {
    showToast('Selesaikan serah terima Shift 1 terlebih dahulu.', 'error');
    return;
  }

  // Pastikan ringkasan saldo sistem terbuka saat konfirmasi tutup shift
  if (!entry.systemPreviewOpen) {
    entry.systemPreviewOpen = true;
    saveCashbook();
    renderCashbookSheet(state.activeCashbookDate);
  }

  const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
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

  const cashierName = state.currentUser ? state.currentUser.name : 'Admin Utama';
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

export function closeConfirmShiftModal() {
  document.getElementById('modal-confirm-close-shift')?.classList.remove('show');
};

export function unlockCurrentCashbook() {
  if (!isAdminUser()) {
    return showToast('Hanya Admin/Owner yang berwenang membuka kunci shift.', 'error');
  }
  if (state.activeCashbookShift === 'SUMMARY') return;
  const label = state.activeCashbookShift === 'SHIFT_1' ? 'Shift 1 (Pagi–Siang)' : 'Shift 2 (Siang–Malam)';
  if (!confirm(`Buka kembali kunci ${label} tanggal ${formatDateIndo(state.activeCashbookDate)} untuk koreksi data?`)) {
    return;
  }
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  entry.isSaved = false;
  entry.updatedAt = Date.now();
  saveCashbook();
  hooks.onRenderExpense();
  showToast(`Kunci ${label} dibuka kembali oleh Admin.`, 'info');
};

export function saveCurrentCashbook(showNotif = true) {
  if (state.activeCashbookShift === 'SUMMARY') return;
  const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');
  if (diffReasonInput) {
    entry.diffReason = diffReasonInput.value.trim();
  }

  const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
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
  entry.closedBy = state.currentUser ? state.currentUser.name : 'Admin Utama';
  entry.closedAt = Date.now();
  entry.updatedAt = Date.now();

  saveCashbook();
  closeConfirmShiftModal();
  toggleModalAwalEdit(false);
  toggleOmsetManualEdit(false);
  toggleDenomCalculator(false);

  if (cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay) {
    state.activeCashbookShift = 'SHIFT_2';
  }
  hooks.onRenderExpense();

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

export function openCashbookReceiptModal(isoDate = state.activeCashbookDate, shiftId = state.activeCashbookShift) {
  const cb = getCashbookCalculation(isoDate, shiftId);
  const cashierDisplay = cb.closedBy || (state.currentUser ? state.currentUser.name : 'Kasir 1966');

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


// Setup Live Input Listeners for Cashbook Sheet (with automatic thousand separator formatting)
let cashbookListenersInitialized = false;
export function setupCashbookListeners() {
  if (cashbookListenersInitialized) return;
  cashbookListenersInitialized = true;

  const dateInput = document.getElementById('cashbook-active-date');
  dateInput?.addEventListener('change', (e) => {
    if (e.target.value) {
      state.activeCashbookDate = e.target.value;
      state.activeCashbookShift = getActiveShiftSlotForDate(state.activeCashbookDate);
      toggleModalAwalEdit(false);
      toggleOmsetManualEdit(false);
      toggleDenomCalculator(false);
      hooks.onRenderExpense();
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
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPhysicalCash = parsed;
    entry.denomTouched = parsed !== null;
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
  });

  const koinInput = document.getElementById('cashbook-denom-koin');
  koinInput?.addEventListener('input', (e) => {
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPhysicalCash = null;
    entry.koinAmount = parsed ?? 0;
    entry.denomTouched = true;
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
  });

  const modalInput = document.getElementById('cashbook-input-modal');
  modalInput?.addEventListener('input', (e) => {
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.modalAwal = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    hooks.onRenderExpense();
  });

  const pendInput = document.getElementById('cashbook-input-pendapatan');
  pendInput?.addEventListener('input', (e) => {
    if (!isAdminUser() || state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualPendapatan = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    hooks.onRenderExpense();
  });

  const onlineInput = document.getElementById('cashbook-input-online');
  onlineInput?.addEventListener('input', (e) => {
    if (!isAdminUser() || state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    e.target.value = parsed !== null ? formatRpInput(parsed) : '';
    entry.manualOnline = parsed;
    entry.updatedAt = Date.now();
    saveCashbook();
    hooks.onRenderExpense();
  });

  const saveInput = document.getElementById('cashbook-input-save');
  saveInput?.addEventListener('input', (e) => {
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    const saveVal = parsed ?? 0;
    e.target.value = parsed !== null ? formatRpInput(saveVal) : '';
    entry.saveAmount = saveVal;
    entry.lastEditedAlloc = 'SAVE';
    const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
    entry.modalEsok = Math.max(0, cb.allocPool - saveVal);
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
  });

  const modalEsokInput = document.getElementById('cashbook-input-modal-esok');
  modalEsokInput?.addEventListener('input', (e) => {
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    const parsed = parseRpInput(e.target.value);
    const esokVal = parsed ?? 0;
    e.target.value = parsed !== null ? formatRpInput(esokVal) : '';
    entry.modalEsok = esokVal;
    entry.lastEditedAlloc = 'MODAL_ESOK';
    const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
    entry.saveAmount = Math.max(0, cb.allocPool - esokVal);
    entry.updatedAt = Date.now();
    saveCashbook();
    syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);
  });

  const diffReasonInput = document.getElementById('cashbook-input-diff-reason');
  diffReasonInput?.addEventListener('input', (e) => {
    if (state.activeCashbookShift === 'SUMMARY') return;
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return;
    entry.diffReason = e.target.value;
    entry.updatedAt = Date.now();
    setFieldError('cashbook-input-diff-reason', 'err-diff-reason', '');
    saveCashbook();
  });
}

