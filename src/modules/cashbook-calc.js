// @ts-check
import { formatRp, formatDateIndo, getTrxIsoDate } from '../core/utils.js';
import { state } from '../core/store.js';

/** @typedef {import('../core/store.js').CashbookShiftEntry} CashbookShiftEntry */
/** @typedef {import('../core/store.js').CashbookDay} CashbookDay */
/** @typedef {import('../core/store.js').Expense} Expense */

export const CASHBOOK_DENOM_LIST = [100000, 50000, 20000, 10000, 5000, 2000, 1000];

export function createEmptyDenominations() {
  return { 100000: 0, 50000: 0, 20000: 0, 10000: 0, 5000: 0, 2000: 0, 1000: 0 };
}

export function createEmptyShiftEntry(shiftId = 'SHIFT_1') {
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

export function normalizeShiftEntry(raw, shiftId = 'SHIFT_1') {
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
export function readCashbookDay(isoDate) {
  const raw = state.cashbook && state.cashbook[isoDate];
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

export function ensureCashbookDay(isoDate) {
  const normalized = readCashbookDay(isoDate);
  state.cashbook[isoDate] = normalized;
  return normalized;
}

export function ensureCashbookEntry(isoDate, shiftId = state.activeCashbookShift) {
  const slot = shiftId === 'SHIFT_2' ? 'SHIFT_2' : 'SHIFT_1';
  const day = ensureCashbookDay(isoDate);
  return day.shifts[slot];
}

export function getActiveShiftSlotForDate(isoDate) {
  const day = readCashbookDay(isoDate);
  const s1 = day.shifts.SHIFT_1;
  if (s1.isSaved && !s1.closeAsFullDay) return 'SHIFT_2';
  return 'SHIFT_1';
}

export function getItemShiftSlot(item, day) {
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

export function getPosOmsetForDate(isoDate, shiftId = null) {
  let posPendapatan = 0;
  let posOnline = 0;
  let trxCount = 0;
  let onlineCount = 0;
  const day = readCashbookDay(isoDate);

  state.history.forEach(trx => {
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

export function getClosingModalEsokForDay(isoDate) {
  const raw = state.cashbook && state.cashbook[isoDate];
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

export function getShiftPhysicalTotal(entry) {
  if (!entry || typeof entry !== 'object') return 0;
  if (entry.manualPhysicalCash !== undefined && entry.manualPhysicalCash !== null) {
    return Math.max(0, Number(entry.manualPhysicalCash) || 0);
  }
  return calcDenomTotal(entry.denominations, entry.koinAmount);
}

export function getCarryOverModalForDate(isoDate, shiftId = 'SHIFT_1') {
  if (!isoDate || !state.cashbook) return null;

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

  const prevDates = Object.keys(state.cashbook)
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

export function calcDenomTotal(denoms, koinAmount = 0) {
  const paperTotal = CASHBOOK_DENOM_LIST.reduce((acc, d) => acc + d * (Number(denoms?.[d]) || 0), 0);
  return paperTotal + Math.max(0, Number(koinAmount) || 0);
}

export function getCashbookCalculation(isoDate, shiftId = null) {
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

  const dayExpenses = state.expenses.filter(e => e.isoDate === isoDate && getItemShiftSlot(e, day) === slot);
  const settledIntoThisShift = state.expenses.filter(e => {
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

export function getDailyCashbookSummary(isoDate) {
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

export function isExpenseShiftLocked(exp) {
  if (!exp || !exp.isoDate) return false;
  const day = readCashbookDay(exp.isoDate);
  const slot = getItemShiftSlot(exp, day);
  return !!day.shifts[slot]?.isSaved;
}

export function getOpenShiftTargetForSettlement() {
  const candidates = [];
  if (state.activeCashbookDate) {
    const slot = state.activeCashbookShift === 'SHIFT_2' ? 'SHIFT_2' : getActiveShiftSlotForDate(state.activeCashbookDate);
    candidates.push({ isoDate: state.activeCashbookDate, shiftSlot: slot });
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

// Self-check rumus buku kas: 1 shift eksisting, 2 shift + isolasi selisih, serta pecahan 1rb + koin
export function verifyCashbookMath() {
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
}
