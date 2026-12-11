import { lucide } from '../icons.js';
import { showToast, todayIso, todayFormatted } from '../core/utils.js';
import { state, saveAttendance, cancelKioskAutoReturn } from '../core/store.js';
import { exportAttendanceExcel, exportAttendancePDF } from './attendance-export.js';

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
  return state.attendance.find(a => a.userId === userId && (a.date === todayFormatted || a.isoDate === todayIso));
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

export function renderAttendanceKiosk() {
  initAttendanceClock();
  renderShiftSelectOptions();

  const selectUser = document.getElementById('att-select-user');
  if (!selectUser) return;

  const currentVal = selectUser.value;
  selectUser.innerHTML = '<option value="">-- Pilih Nama Karyawan --</option>';
  
  const activeStaff = state.users.filter(u => u.status !== 'INACTIVE');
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

export function renderTodayAttendanceList() {
  const container = document.getElementById('att-today-list');
  const countBadge = document.getElementById('att-today-count-badge');
  if (!container) return;

  const todayFormatted = new Date().toLocaleDateString('id-ID');
  const todayIso = new Date().toISOString().split('T')[0];
  const todayRecords = state.attendance.filter(a => a.date === todayFormatted || a.isoDate === todayIso);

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

  const user = state.users.find(u => u.id === selectUser.value);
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

  const user = state.users.find(u => u.id === selectUser.value);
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

    state.attendance.unshift(newRec);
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
    state.kioskAutoReturnTimer = setTimeout(() => {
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

export function closeAttendancePhotoDetail() {
  const modal = document.getElementById('modal-attendance-photo-detail');
  if (modal) modal.classList.remove('show');
}


// 6. Rekapitulasi & Audit Admin
export function getFilteredAttendanceData() {
  const periodSelect = document.getElementById('att-report-period');
  const userFilterSelect = document.getElementById('att-report-user-filter');

  const selectedPeriod = periodSelect ? periodSelect.value : 'THIS_MONTH';
  const selectedUser = userFilterSelect ? userFilterSelect.value : 'ALL';

  const now = new Date();
  const todayFormatted = now.toLocaleDateString('id-ID');
  const todayIso = now.toISOString().split('T')[0];
  const curMonth = now.getMonth();
  const curYear = now.getFullYear();

  const filtered = state.attendance.filter(rec => {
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
    const foundUser = state.users.find(u => u.id === selectedUser);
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

export function renderAttendanceReport() {
  const tbody = document.getElementById('table-attendance-report');
  const userFilterSelect = document.getElementById('att-report-user-filter');
  if (!tbody) return;

  if (userFilterSelect && userFilterSelect.options.length <= 1) {
    userFilterSelect.innerHTML = '<option value="ALL">Semua Karyawan</option>';
    state.users.forEach(u => {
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
        state.attendance = state.attendance.filter(a => a.id !== rec.id);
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


// --- STANDALONE SECURE ATTENDANCE KIOSK CONTROLS ---

export function enterStandaloneAttendanceKiosk() {
  document.body.classList.add('standalone-kiosk-mode');
  cancelKioskAutoReturn();

  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('main-app').style.display = 'flex';

  document.querySelectorAll('.page-view').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item[data-target]').forEach(n => n.classList.remove('active'));

  const attPage = document.getElementById('attendance');
  const attNav = document.getElementById('nav-btn-attendance');
  if (attPage) attPage.classList.add('active');
  if (attNav) attNav.classList.add('active');

  const pinInput = document.getElementById('att-input-pin');
  if (pinInput) pinInput.value = '';

  renderAttendanceKiosk();
}

export function exitStandaloneAttendanceKiosk() {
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

let attendanceListenersBound = false;
export function initAttendance() {
  if (attendanceListenersBound) return;
  attendanceListenersBound = true;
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
  btnExportExcel.addEventListener('click', () => exportAttendanceExcel(getFilteredAttendanceData()));
}

const btnExportPDF = document.getElementById('btn-export-att-pdf');
if (btnExportPDF) {
  btnExportPDF.addEventListener('click', () => exportAttendancePDF(getFilteredAttendanceData()));
}
}
