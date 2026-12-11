import { lucide } from '../icons.js';
import { formatRp, escHtml, getTrxIsoDate, getTrxServices, showToast } from '../core/utils.js';
import { state, hooks, saveHistory } from '../core/store.js';

export function setHistoryPeriod(period) {
  state.currentHistoryPeriod = period === 'ALL' ? 'ALL' : '30D';
  state.historyVisibleLimit = 50;
  document.getElementById('btn-hist-period-30d')?.classList.toggle('active', state.currentHistoryPeriod === '30D');
  document.getElementById('btn-hist-period-all')?.classList.toggle('active', state.currentHistoryPeriod === 'ALL');
  renderHistory();
};

export function loadMoreHistory() {
  state.historyVisibleLimit += 50;
  renderHistory();
};

export function renderHistory() {
  const tbody = document.getElementById('table-history');
  if (!tbody) return;
  tbody.innerHTML = '';

  const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const periodPool = state.currentHistoryPeriod === '30D'
    ? state.history.filter(trx => {
        if (trx.timestamp) return Number(trx.timestamp) >= cutoffMs;
        const iso = getTrxIsoDate(trx);
        if (iso) {
          const parsed = Date.parse(iso + 'T00:00:00');
          if (!isNaN(parsed)) return parsed >= cutoffMs;
        }
        return true;
      })
    : state.history;
  
  // Calculate summary metrics for selected period
  let allOmset = 0;
  let kafeOmset = 0;
  let cuciOmset = 0;
  let kafeTrxCount = 0;
  let cuciTrxCount = 0;
  let kafeItemCount = 0;
  let cuciUnitCount = 0;

  periodPool.forEach(trx => {
    allOmset += trx.total;
    const s = getTrxServices(trx);
    if (s.hasKafe) {
      kafeOmset += s.kafeTotal;
      kafeTrxCount++;
      kafeItemCount += s.kafeQty;
    }
    if (s.hasCuci) {
      cuciOmset += s.cuciTotal;
      cuciTrxCount++;
      cuciUnitCount += s.cuciQty;
    }
  });

  const histAllOmsetEl = document.getElementById('hist-stat-all-omset');
  if (histAllOmsetEl) histAllOmsetEl.textContent = formatRp(allOmset);
  const histAllCountEl = document.getElementById('hist-stat-all-count');
  if (histAllCountEl) histAllCountEl.textContent = `${periodPool.length} Transaksi`;

  const histKafeOmsetEl = document.getElementById('hist-stat-kafe-omset');
  if (histKafeOmsetEl) histKafeOmsetEl.textContent = formatRp(kafeOmset);
  const histKafeCountEl = document.getElementById('hist-stat-kafe-count');
  if (histKafeCountEl) histKafeCountEl.textContent = `${kafeTrxCount} Trx (${kafeItemCount} item)`;

  const histWashOmsetEl = document.getElementById('hist-stat-wash-omset');
  if (histWashOmsetEl) histWashOmsetEl.textContent = formatRp(cuciOmset);
  const histWashCountEl = document.getElementById('hist-stat-wash-count');
  if (histWashCountEl) histWashCountEl.textContent = `${cuciTrxCount} Trx (${cuciUnitCount} unit)`;

  // Filter based on active service tab
  let filtered = periodPool;
  if (state.currentHistoryFilter === 'KAFE') {
    filtered = periodPool.filter(h => getTrxServices(h).hasKafe);
  } else if (state.currentHistoryFilter === 'CUCI') {
    filtered = periodPool.filter(h => getTrxServices(h).hasCuci);
  }

  const loadMoreWrap = document.getElementById('history-load-more-wrap');

  if (filtered.length === 0) {
    const filterName = state.currentHistoryFilter === 'KAFE' ? 'Minuman' : (state.currentHistoryFilter === 'CUCI' ? 'Makanan' : 'semua pesanan');
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:24px;">Belum ada riwayat transaksi untuk ${filterName}${state.currentHistoryPeriod === '30D' ? ' dalam 30 hari terakhir' : ''}.</td></tr>`;
    if (loadMoreWrap) { loadMoreWrap.style.display = 'none'; loadMoreWrap.innerHTML = ''; }
    return;
  }

  const visibleRows = filtered.slice(0, state.historyVisibleLimit);
  const remaining = Math.max(0, filtered.length - visibleRows.length);
  const frag = document.createDocumentFragment();
  
  visibleRows.forEach(h => {
    const s = getTrxServices(h);
    let serviceBadge = '';
    if (s.hasKafe && s.hasCuci) {
      serviceBadge = `<span class="category-tag KAFE">Minuman</span> <span class="category-tag CUCI" style="margin-left:2px; background:var(--carwash-light); color:var(--secondary); border-color:var(--carwash-border);">Makanan</span>`;
    } else if (s.hasKafe) {
      serviceBadge = `<span class="category-tag KAFE">Minuman</span>`;
    } else {
      serviceBadge = `<span class="category-tag CUCI" style="background:var(--carwash-light); color:var(--secondary); border-color:var(--carwash-border);">Makanan</span>`;
    }

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><strong>${escHtml(h.id)}</strong></td>
      <td>${escHtml(h.time)} WIB</td>
      <td>${serviceBadge}</td>
      <td>${escHtml(h.type || '-')} <small style="color:var(--text-muted);">(${escHtml(h.ref || '-')})</small></td>
      <td><strong>${formatRp(h.total)}</strong></td>
      <td><span class="status-badge" style="background:var(--surface-subtle); color:var(--text-secondary); border:1px solid var(--border-color);">${escHtml(h.method)}</span></td>
      <td style="text-align:right; white-space:nowrap;">
        <button class="btn-outline" style="padding:4px 8px; font-size:12px; min-height:36px; display:inline-flex; align-items:center; gap:4px;" onclick='openReceiptModal("${escHtml(h.id)}")' title="Lihat Struk">
          <i data-lucide="receipt" style="width:13px;height:13px;"></i> Struk
        </button>
        <button class="btn-outline" style="padding:4px 8px; font-size:12px; min-height:36px; display:inline-flex; align-items:center; gap:4px; margin-left:4px; color:var(--primary); border-color:var(--primary-border);" onclick='openEditTrx("${escHtml(h.id)}")' title="Edit Transaksi">
          <i data-lucide="edit-3" style="width:13px;height:13px;"></i> Edit
        </button>
      </td>
    `;
    frag.appendChild(tr);
  });
  tbody.appendChild(frag);

  if (loadMoreWrap) {
    if (remaining > 0) {
      loadMoreWrap.style.display = 'flex';
      loadMoreWrap.innerHTML = `
        <button type="button" class="cb-btn-load-more" onclick="loadMoreHistory()">
          <i data-lucide="chevron-down" style="width:16px;height:16px;"></i>
          Muat ${Math.min(50, remaining)} Transaksi Lagi (sisa ${remaining})
        </button>
      `;
    } else {
      loadMoreWrap.style.display = 'none';
      loadMoreWrap.innerHTML = '';
    }
  }
  lucide.createIcons();
}

// --- Edit Transaction State & Logic ---
let editingTrxId = null;
let editingTrxItems = [];

export function openEditTrx(id) {
  const trx = state.history.find(t => t.id === id);
  if (!trx) return showToast('Transaksi tidak ditemukan', 'error');

  editingTrxId = id;
  editingTrxItems = JSON.parse(JSON.stringify(trx.items || []));

  document.getElementById('edit-trx-badge').textContent = trx.id;
  document.getElementById('edit-trx-time').value = trx.time || '';
  document.getElementById('edit-trx-method').value = trx.method || 'TUNAI';
  document.getElementById('edit-trx-type').value = trx.type || 'Dine In';
  document.getElementById('edit-trx-ref').value = trx.ref || '';
  document.getElementById('edit-trx-discount').value = trx.discount || 0;
  document.getElementById('edit-trx-tax').value = trx.tax || 0;

  // Populate Add Product Select
  const select = document.getElementById('edit-trx-add-product-select');
  if (select) {
    select.innerHTML = state.products.map(p => `
      <option value="${p.id}">${p.name} (${p.category}) - ${formatRp(p.price)}</option>
    `).join('');
  }

  renderEditTrxItems();
  calcEditTrxTotal();

  document.getElementById('modal-edit-trx').classList.add('show');
  lucide.createIcons();
};

function renderEditTrxItems() {
  const container = document.getElementById('edit-trx-items-container');
  if (!container) return;
  container.innerHTML = '';

  if (editingTrxItems.length === 0) {
    container.innerHTML = `<div style="text-align:center; padding:16px; color:var(--text-muted); font-size:12px;">Tidak ada item. Tambahkan item di bawah.</div>`;
    document.getElementById('edit-trx-item-count').textContent = '0 item';
    calcEditTrxTotal();
    return;
  }

  document.getElementById('edit-trx-item-count').textContent = `${editingTrxItems.length} item`;

  editingTrxItems.forEach((item, idx) => {
    const row = document.createElement('div');
    row.className = 'edit-trx-item-row';
    row.innerHTML = `
      <div class="edit-trx-item-info">
        <div class="edit-trx-item-name">${item.name}</div>
        <div class="edit-trx-item-price">${formatRp(item.price)} × ${item.qty} = <strong>${formatRp(item.price * item.qty)}</strong></div>
      </div>
      <div class="edit-trx-qty-ctrl">
        <button type="button" class="btn-qty-mini" onclick="changeEditTrxItemQty(${idx}, -1)">−</button>
        <span class="qty-mini-val">${item.qty}</span>
        <button type="button" class="btn-qty-mini" onclick="changeEditTrxItemQty(${idx}, 1)">+</button>
        <button type="button" class="btn-remove-item" onclick="removeEditTrxItem(${idx})" title="Hapus item">
          <i data-lucide="trash-2" style="width:13px;height:13px;"></i>
        </button>
      </div>
    `;
    container.appendChild(row);
  });
  lucide.createIcons();
  calcEditTrxTotal();
}

export function changeEditTrxItemQty(idx, delta) {
  if (!editingTrxItems[idx]) return;
  editingTrxItems[idx].qty += delta;
  if (editingTrxItems[idx].qty <= 0) {
    editingTrxItems.splice(idx, 1);
  }
  renderEditTrxItems();
};

export function removeEditTrxItem(idx) {
  if (!editingTrxItems[idx]) return;
  editingTrxItems.splice(idx, 1);
  renderEditTrxItems();
};


export function calcEditTrxTotal() {
  const subtotal = editingTrxItems.reduce((sum, item) => sum + (item.price * item.qty), 0);
  const discountInput = document.getElementById('edit-trx-discount');
  const taxInput = document.getElementById('edit-trx-tax');
  const discount = Math.max(0, parseInt(discountInput ? discountInput.value : 0) || 0);
  const tax = Math.max(0, parseInt(taxInput ? taxInput.value : 0) || 0);
  const total = Math.max(0, subtotal - discount + tax);

  const previewEl = document.getElementById('edit-trx-total-preview');
  if (previewEl) previewEl.textContent = formatRp(total);
  return { subtotal, discount, tax, total };
}

let historyBound = false;
export function initHistory() {
  if (historyBound) return;
  historyBound = true;
document.getElementById('btn-edit-trx-add-item').addEventListener('click', () => {
  const select = document.getElementById('edit-trx-add-product-select');
  if (!select) return;
  const prodId = parseInt(select.value);
  const prod = state.products.find(p => p.id === prodId);
  if (!prod) return;

  const existing = editingTrxItems.find(i => i.id === prod.id || i.name === prod.name);
  if (existing) {
    existing.qty += 1;
  } else {
    editingTrxItems.push({
      id: prod.id,
      name: prod.name,
      price: prod.price,
      category: prod.category,
      qty: 1
    });
  }
  renderEditTrxItems();
});
document.getElementById('edit-trx-discount').addEventListener('input', calcEditTrxTotal);
document.getElementById('edit-trx-tax').addEventListener('input', calcEditTrxTotal);

document.getElementById('btn-save-edit-trx').addEventListener('click', () => {
  if (!editingTrxId) return;
  const trx = state.history.find(t => t.id === editingTrxId);
  if (!trx) return showToast('Transaksi tidak ditemukan', 'error');

  if (editingTrxItems.length === 0) {
    return showToast('Transaksi harus memiliki minimal 1 item pesanan', 'error');
  }

  const timeVal = document.getElementById('edit-trx-time').value.trim() || trx.time;
  const methodVal = document.getElementById('edit-trx-method').value;
  const typeVal = document.getElementById('edit-trx-type').value;
  const refVal = document.getElementById('edit-trx-ref').value.trim();

  const { subtotal, discount, tax, total } = calcEditTrxTotal();

  trx.time = timeVal;
  trx.method = methodVal;
  trx.type = typeVal;
  trx.ref = refVal;
  trx.items = JSON.parse(JSON.stringify(editingTrxItems));
  trx.subtotal = subtotal;
  trx.discount = discount;
  trx.tax = tax;
  trx.total = total;
  trx.paid = trx.paid >= total ? trx.paid : total;
  trx.change = trx.paid > total ? trx.paid - total : 0;

  saveHistory();
  document.getElementById('modal-edit-trx').classList.remove('show');
  renderHistory();
  hooks.onRenderExpense();
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  showToast(`Transaksi ${trx.id} berhasil diperbarui`, 'success');
  editingTrxId = null;
});

document.getElementById('btn-delete-trx').addEventListener('click', () => {
  if (!editingTrxId) return;
  if (!confirm(`Hapus transaksi ${editingTrxId} dari riwayat? Total omset dan laporan akan diperbarui otomatis.`)) {
    return;
  }

  const deletedId = editingTrxId;
  state.history = state.history.filter(t => t.id !== deletedId);
  saveHistory();
  document.getElementById('modal-edit-trx').classList.remove('show');
  renderHistory();
  hooks.onRenderExpense();
  hooks.onUpdateDashboardStats();
  hooks.onRenderReports();

  showToast(`Transaksi ${deletedId} telah dihapus`, 'info');
  editingTrxId = null;
});
// History Service Filter Tabs
document.querySelectorAll('.service-tab-btn[data-service]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.service-tab-btn[data-service]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.currentHistoryFilter = e.currentTarget.dataset.service;
    state.historyVisibleLimit = 50;
    renderHistory();
  });
});
}
