// 1966 Coffee POS — Thin Entry Orchestrator (Strict 4-Layer ES Module DAG)
import { refreshIcons } from './src/icons.js';
import { showToast, todayStr } from './src/core/utils.js';
import {
  STORAGE_KEYS,
  defaultProducts,
  defaultHistory,
  defaultExpenses,
  defaultCashbook,
  defaultTaxes,
  defaultUsers,
  normalizeExpense,
  loadStorage,
  state,
  registerHooks,
  syncViewsForStorageKey,
} from './src/core/store.js';

import { getActiveShiftSlotForDate, verifyCashbookMath } from './src/modules/cashbook-calc.js';
import { applyUserSession, initAuth } from './src/modules/auth.js';
import {
  renderPOS,
  updateCart,
  updateCartQty,
  openNotes,
  appendNumpad,
  clearNumpad,
  backspaceNumpad,
  setExactCash,
  setReceiptPaperWidth,
  handlePrintBluetooth,
  handlePrintRawBt,
  handleScanBluetoothPrinter,
  openReceiptModal,
  initPOS,
} from './src/modules/pos.js';
import {
  renderHistory,
  setHistoryPeriod,
  loadMoreHistory,
  openEditTrx,
  changeEditTrxItemQty,
  removeEditTrxItem,
  initHistory,
} from './src/modules/history.js';
import {
  renderCashbookSheet,
  toggleModalAwalEdit,
  toggleOmsetManualEdit,
} from './src/modules/cashbook-render.js';
import {
  setupCashbookListeners,
  switchCashbookShift,
  toggleShift1FullDay,
  switchExpenseMode,
  toggleExpenseHistoryView,
  selectCashbookDivisi,
  selectCashbookFundSource,
  toggleDenomCalculator,
  updateCashbookDenom,
  resetCashbookDenominations,
  toggleBlindCountMode,
  setQuickModalAwal,
  applyQuickSplit,
  shiftCashbookDate,
  setCashbookToday,
  selectCashbookDate,
  resetCashbookModalToCarryOver,
  resetCashbookOmsetToPos,
  handleQuickAddExpense,
  requestCloseShiftConfirmation,
  closeConfirmShiftModal,
  unlockCurrentCashbook,
  saveCurrentCashbook,
  openCashbookReceiptModal,
} from './src/modules/cashbook-actions.js';
// Lazy-loaded heavy exporters (splits jsPDF, AutoTable, html2canvas & logo-data out of initial bundle)
const openCashbookDraftModal = (...args) =>
  import('./src/modules/cashbook-export.js').then(m => m.openCashbookDraftModal(...args));
const exportCashbookPDF = (...args) =>
  import('./src/modules/cashbook-export.js').then(m => m.exportCashbookPDF(...args));
const exportCashbookExcel = (...args) =>
  import('./src/modules/cashbook-export.js').then(m => m.exportCashbookExcel(...args));
const openExportReportModal = (...args) =>
  import('./src/modules/reports-export.js').then(m => {
    m.initReportsExport();
    return m.openExportReportModal(...args);
  });
import {
  renderExpense,
  renderExpenseHistory,
  openAddExpenseModal,
  confirmReimbursement,
  openEditExpense,
  deleteExpense,
  loadMoreExpenseHistory,
  initExpenses,
} from './src/modules/expenses.js';
import {
  renderMenuTable,
  deleteMenu,
  openEditMenu,
  renderTaxes,
  toggleTax,
  deleteTax,
  userPinVisibilityState,
  toggleUserPinVisibility,
  toggleEditCurrentPin,
  renderUsers,
  openAddUserModal,
  closeAddUserModal,
  saveNewUser,
  openEditUserModal,
  closeEditUserModal,
  saveEditUser,
  deleteUser,
  initAdmin,
} from './src/modules/admin.js';
import {
  renderReports,
  updateDashboardStats,
  toggleDashboardDatePopover,
  setDashboardDatePreset,
  initDashboard,
} from './src/modules/dashboard.js';
import {
  renderAttendanceKiosk,
  renderTodayAttendanceList,
  renderAttendanceReport,
  exitStandaloneAttendanceKiosk,
  closeAttendancePhotoDetail,
  initAttendance,
} from './src/modules/attendance.js';

// 1. Initialize Offline Lucide Icons & Header Date
refreshIcons(true);
const todayEl = document.getElementById('current-date');
if (todayEl) todayEl.textContent = todayStr;

// 2. Wire Cross-Module Refresh Hooks (Zero Circular Dependencies)
registerHooks({
  onRenderPOS: () => renderPOS(),
  onUpdateCart: () => updateCart(),
  onRenderMenuTable: () => renderMenuTable(),
  onRenderTaxes: () => renderTaxes(),
  onRenderHistory: () => renderHistory(),
  onRenderExpense: () => renderExpense(),
  onRenderCashbookSheet: () => renderCashbookSheet(),
  onRenderExpenseHistory: () => renderExpenseHistory(),
  onRenderReports: () => renderReports(),
  onUpdateDashboardStats: () => updateDashboardStats(),
  onRenderUsers: () => renderUsers(),
  onRenderAttendanceKiosk: () => renderAttendanceKiosk(),
  onRenderTodayAttendanceList: () => renderTodayAttendanceList(),
  onRenderAttendanceReport: () => renderAttendanceReport(),
  onApplyUserSession: (user) => applyUserSession(user),
  onExitStandaloneKiosk: () => exitStandaloneAttendanceKiosk(),
});

// 3. Explicit Global Handler Bridge for Inline HTML & Template Handlers
Object.assign(window, {
  showToast,
  verifyCashbookMath,
  // POS & Receipt
  openNotes,
  updateCartQty,
  appendNumpad,
  clearNumpad,
  backspaceNumpad,
  setExactCash,
  setReceiptPaperWidth,
  handlePrintBluetooth,
  handlePrintRawBt,
  handleScanBluetoothPrinter,
  openReceiptModal,
  // History
  setHistoryPeriod,
  loadMoreHistory,
  openEditTrx,
  changeEditTrxItemQty,
  removeEditTrxItem,
  // Cashbook & Export
  switchCashbookShift,
  toggleShift1FullDay,
  switchExpenseMode,
  toggleExpenseHistoryView,
  toggleModalAwalEdit,
  toggleOmsetManualEdit,
  selectCashbookDivisi,
  selectCashbookFundSource,
  toggleDenomCalculator,
  updateCashbookDenom,
  resetCashbookDenominations,
  toggleBlindCountMode,
  setQuickModalAwal,
  applyQuickSplit,
  shiftCashbookDate,
  setCashbookToday,
  selectCashbookDate,
  resetCashbookModalToCarryOver,
  resetCashbookOmsetToPos,
  handleQuickAddExpense,
  requestCloseShiftConfirmation,
  closeConfirmShiftModal,
  unlockCurrentCashbook,
  saveCurrentCashbook,
  openCashbookReceiptModal,
  openCashbookDraftModal,
  exportCashbookPDF,
  exportCashbookExcel,
  // Expenses
  openAddExpenseModal,
  confirmReimbursement,
  openEditExpense,
  deleteExpense,
  loadMoreExpenseHistory,
  // Admin (Menu, Taxes, Users)
  deleteMenu,
  openEditMenu,
  toggleTax,
  deleteTax,
  userPinVisibilityState,
  toggleUserPinVisibility,
  toggleEditCurrentPin,
  openAddUserModal,
  closeAddUserModal,
  saveNewUser,
  openEditUserModal,
  closeEditUserModal,
  saveEditUser,
  deleteUser,
  // Dashboard & Reports Export
  setDashboardDatePreset,
  openExportReportModal,
  // Attendance
  closeAttendancePhotoDetail,
});

// 4. Global Keyboard Shortcuts (Escape closes overlays, "/" focuses POS search)
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.show').forEach(m => m.classList.remove('show'));
    const drawerMenu = document.getElementById('drawer-menu');
    if (drawerMenu) drawerMenu.classList.remove('show');
    toggleDashboardDatePopover(false);
  }
  if (e.key === '/') {
    const isEditable = e.target && typeof e.target.closest === 'function'
      && !!e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (!isEditable && document.getElementById('pos')?.classList.contains('active')) {
      e.preventDefault();
      document.getElementById('pos-search')?.focus();
    }
  }
});

// 5. Multi-Tab & Window Database Synchronization (reuses store.js syncViewsForStorageKey)
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEYS.HISTORY) {
    state.history = loadStorage(STORAGE_KEYS.HISTORY, defaultHistory);
  } else if (e.key === STORAGE_KEYS.PRODUCTS) {
    state.products = loadStorage(STORAGE_KEYS.PRODUCTS, defaultProducts);
  } else if (e.key === STORAGE_KEYS.EXPENSES) {
    state.expenses = loadStorage(STORAGE_KEYS.EXPENSES, defaultExpenses).map(normalizeExpense);
  } else if (e.key === STORAGE_KEYS.CASHBOOK) {
    state.cashbook = loadStorage(STORAGE_KEYS.CASHBOOK, defaultCashbook);
  } else if (e.key === STORAGE_KEYS.TAXES) {
    state.taxes = loadStorage(STORAGE_KEYS.TAXES, defaultTaxes);
  } else if (e.key === STORAGE_KEYS.USERS) {
    state.users = loadStorage(STORAGE_KEYS.USERS, defaultUsers);
  } else if (e.key === STORAGE_KEYS.ATTENDANCE) {
    state.attendance = loadStorage(STORAGE_KEYS.ATTENDANCE, []);
  } else {
    return;
  }
  syncViewsForStorageKey(e.key);
});

// 6. Initialize Active Shift, Bind Module Event Listeners & Boot Render
state.activeCashbookShift = getActiveShiftSlotForDate(state.activeCashbookDate);
verifyCashbookMath();

initAuth();
initPOS();
initHistory();
setupCashbookListeners();
initExpenses();
initAdmin();
initDashboard();
document.getElementById('btn-open-export-modal')?.addEventListener('click', openExportReportModal);
initAttendance();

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
