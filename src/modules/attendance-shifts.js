import { lucide } from '../icons.js';
import { showToast } from '../core/utils.js';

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

export function saveWorkShifts() {
  try {
    localStorage.setItem('1966_shifts', JSON.stringify(workShifts));
  } catch (e) {
    console.error('Error saving shifts:', e);
  }
}

export function getShiftConfig(shiftId) {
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


export function renderShiftSelectOptions() {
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

// 8. Kelola Jadwal Shift Kerja (CRUD Admin)
export function openShiftManagerModal() {
  renderShiftManagerList();
  closeShiftEditForm();
  const modal = document.getElementById('modal-manage-shifts');
  if (modal) modal.classList.add('show');
}

export function closeShiftManagerModal() {
  const modal = document.getElementById('modal-manage-shifts');
  if (modal) modal.classList.remove('show');
}

export function renderShiftManagerList() {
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

export function openShiftEditForm(shiftId = null) {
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

export function closeShiftEditForm() {
  const formCard = document.getElementById('shift-form-card');
  if (formCard) formCard.style.display = 'none';
}

export function saveShiftForm() {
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

export function deleteShift(shiftId) {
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

export function resetDefaultShifts() {
  if (confirm('Kembalikan konfigurasi shift ke jadwal default 1966 Coffee (Pagi, Siang, General)?')) {
    workShifts = [...DEFAULT_SHIFTS];
    saveWorkShifts();
    renderShiftManagerList();
    renderShiftSelectOptions();
    closeShiftEditForm();
    showToast('Jadwal shift direset ke default.', 'info');
  }
}


// --- STANDALONE SECURE ATTENDANCE KIOSK CONTROLS ---

let shiftListenersBound = false;
export function initAttendanceShifts() {
  if (shiftListenersBound) return;
  shiftListenersBound = true;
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
}
