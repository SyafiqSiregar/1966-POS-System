import { lucide } from '../icons.js';
import {
  formatRp, formatSignedRp, formatDateIndo, formatRpInput, escHtml, showToast
} from '../core/utils.js';
import { state, isAdminUser, saveCashbook } from '../core/store.js';
import {
  CASHBOOK_DENOM_LIST, readCashbookDay, ensureCashbookEntry,
  getCashbookCalculation, getDailyCashbookSummary
} from './cashbook-calc.js';

export function setFieldError(inputId, errorId, message = '') {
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

export function clearQuickExpenseErrors() {
  setFieldError('cashbook-quick-desc', 'err-quick-desc', '');
  setFieldError('cashbook-quick-amount', 'err-quick-amount', '');
  setFieldError('cashbook-quick-employee', 'err-quick-employee', '');
}


export function toggleModalAwalEdit(forceState) {
  const drawer = document.getElementById('cashbook-modal-edit-drawer');
  const btn = document.getElementById('btn-toggle-modal-edit');
  const verifiedTag = document.getElementById('cashbook-verified-tag');
  if (!drawer) return;

  const isOpen = drawer.style.display !== 'none';
  const nextState = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (nextState) {
    const cb = getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
    if (cb.isSaved) return showToast('Shift sudah dikunci.', 'error');
    const canEditModal = isAdminUser() || (!cb.carryOver && cb.modalAwal === 0 && state.activeCashbookShift === 'SHIFT_1');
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

export function toggleOmsetManualEdit(forceState) {
  const drawer = document.getElementById('cashbook-omset-edit-drawer');
  const btn = document.getElementById('btn-toggle-omset-edit');
  if (!drawer) return;

  const isOpen = drawer.style.display !== 'none';
  const nextState = typeof forceState === 'boolean' ? forceState : !isOpen;
  if (nextState) {
    if (!isAdminUser()) return showToast('Input Omset Manual hanya tersedia untuk Admin/Owner.', 'error');
    const entry = ensureCashbookEntry(state.activeCashbookDate, state.activeCashbookShift);
    if (entry.isSaved) return showToast('Shift sudah dikunci. Buka kunci terlebih dahulu.', 'error');
    if (!entry.systemPreviewOpen) {
      entry.systemPreviewOpen = true;
      saveCashbook();
      renderCashbookSheet(state.activeCashbookDate);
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

export function ensureDenomGridBuilt() {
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

export function syncCashbookDenomAndStep3(isoDate = state.activeCashbookDate, shiftId = state.activeCashbookShift) {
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

export function renderDailySummaryPanel(isoDate) {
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

export function renderCashbookSheet(isoDate = state.activeCashbookDate) {
  const sheetEl = document.getElementById('cashbook-sheet');
  if (!sheetEl) return;

  state.activeCashbookDate = isoDate || new Date().toISOString().split('T')[0];
  const nowIso = new Date().toISOString().split('T')[0];
  const isAdmin = isAdminUser();
  const s1Calc = getCashbookCalculation(state.activeCashbookDate, 'SHIFT_1');
  const s2Calc = getCashbookCalculation(state.activeCashbookDate, 'SHIFT_2');
  const isSummaryTab = state.activeCashbookShift === 'SUMMARY';
  const cb = isSummaryTab ? getDailyCashbookSummary(state.activeCashbookDate) : getCashbookCalculation(state.activeCashbookDate, state.activeCashbookShift);
  const cashierName = state.currentUser ? state.currentUser.name : 'Kasir 1966';

  // Topbar Date
  const dateInput = document.getElementById('cashbook-active-date');
  if (dateInput && document.activeElement !== dateInput) {
    dateInput.value = state.activeCashbookDate;
  }
  const friendlyEl = document.getElementById('cashbook-date-friendly');
  if (friendlyEl) {
    const [yy, mm, dd] = state.activeCashbookDate.split('-').map(Number);
    const dt = new Date(yy, (mm || 1) - 1, dd || 1);
    friendlyEl.textContent = isNaN(dt.getTime())
      ? cb.friendlyDate
      : dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  const todayBtn = document.getElementById('btn-cashbook-today');
  if (todayBtn) {
    todayBtn.classList.toggle('is-today', state.activeCashbookDate === nowIso);
  }

  // Shift Switcher Tabs & Dots
  const tab1 = document.getElementById('cb-shift-tab-1');
  const tab2 = document.getElementById('cb-shift-tab-2');
  const tabSum = document.getElementById('cb-shift-tab-summary');
  const dot1 = document.getElementById('cb-shift-dot-1');
  const dot2 = document.getElementById('cb-shift-dot-2');

  if (tab1) {
    tab1.classList.toggle('active', state.activeCashbookShift === 'SHIFT_1');
    tab1.setAttribute('aria-selected', state.activeCashbookShift === 'SHIFT_1' ? 'true' : 'false');
  }
  if (tab2) {
    tab2.classList.toggle('active', state.activeCashbookShift === 'SHIFT_2');
    tab2.setAttribute('aria-selected', state.activeCashbookShift === 'SHIFT_2' ? 'true' : 'false');
  }
  if (tabSum) {
    tabSum.classList.toggle('active', state.activeCashbookShift === 'SUMMARY');
    tabSum.setAttribute('aria-selected', state.activeCashbookShift === 'SUMMARY' ? 'true' : 'false');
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
    printTopBtn.style.display = (state.currentExpenseMode === 'HISTORY' || isSummaryTab) ? 'none' : 'inline-flex';
  }

  if (isSummaryTab) {
    sheetEl.style.display = 'none';
    if (gateBanner) gateBanner.style.display = 'none';
    if (summaryPanel) {
      summaryPanel.style.display = 'block';
      renderDailySummaryPanel(state.activeCashbookDate);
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
  syncCashbookDenomAndStep3(state.activeCashbookDate, state.activeCashbookShift);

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

