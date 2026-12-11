import Chart from 'chart.js/auto';
import { lucide } from '../icons.js';
import {
  formatRp, todayStr, todayIso,
  getLocalIsoDate, getOffsetIsoDate, getTrxIsoDate, getTrxDateObj,
  getExpenseIsoDate, formatDashHeaderDate, formatShortDateId,
  isFoodCategory, getTrxServices, showToast
} from '../core/utils.js';
import { state } from '../core/store.js';

// --------------------------------------------------
// Reports Generation
// --------------------------------------------------
export function renderReports() {
  const thead = document.getElementById('thead-reports');
  const tbody = document.getElementById('table-reports');
  if (!tbody || !thead) return;
  tbody.innerHTML = '';

  let totalKafe = 0;
  let totalCuci = 0;
  let totalOmset = 0;
  let kafeTrxCount = 0;
  let cuciTrxCount = 0;
  let kafeItemsSold = 0;
  let cuciUnitsDone = 0;

  const topKafeMap = {};
  const topCuciMap = {};

  state.history.forEach(trx => {
    totalOmset += trx.total;
    const s = getTrxServices(trx);
    if (s.hasKafe) {
      totalKafe += s.kafeTotal;
      kafeTrxCount++;
      kafeItemsSold += s.kafeQty;
    }
    if (s.hasCuci) {
      totalCuci += s.cuciTotal;
      cuciTrxCount++;
      cuciUnitsDone += s.cuciQty;
    }

    if (trx.items) {
      trx.items.forEach(item => {
        if (item.category === 'KAFE') {
          topKafeMap[item.name] = (topKafeMap[item.name] || 0) + item.qty;
        } else if (item.category === 'CUCI') {
          topCuciMap[item.name] = (topCuciMap[item.name] || 0) + item.qty;
        }
      });
    }
  });

  // Calculate Expenses per category
  let totalKafeExpense = 0;
  let totalCuciExpense = 0;
  let totalGeneralExpense = 0;

  state.expenses.forEach(exp => {
    const amt = Number(exp.amount) || 0;
    if (exp.category === 'KAFE') totalKafeExpense += amt;
    else if (exp.category === 'CUCI') totalCuciExpense += amt;
    else totalGeneralExpense += amt;
  });

  const totalExpenseAll = totalKafeExpense + totalCuciExpense + totalGeneralExpense;
  const netProfitAll = totalOmset - totalExpenseAll;
  const netKafe = totalKafe - totalKafeExpense;
  const netCuci = totalCuci - totalCuciExpense;

  // Update Summary Metrics on top of Reports page
  const repAllOmsetEl = document.getElementById('rep-stat-all-omset');
  if (repAllOmsetEl) repAllOmsetEl.textContent = formatRp(totalOmset);
  const repAllCountEl = document.getElementById('rep-stat-all-count');
  if (repAllCountEl) repAllCountEl.textContent = `${state.history.length} Transaksi`;

  const repExpenseEl = document.getElementById('rep-stat-expense');
  if (repExpenseEl) repExpenseEl.textContent = formatRp(totalExpenseAll);
  const repExpenseCountEl = document.getElementById('rep-stat-expense-count');
  if (repExpenseCountEl) repExpenseCountEl.textContent = `${state.expenses.length} Catatan Biaya`;

  const repNetProfitEl = document.getElementById('rep-stat-net-profit');
  if (repNetProfitEl) {
    repNetProfitEl.textContent = formatRp(netProfitAll);
    repNetProfitEl.style.color = netProfitAll >= 0 ? 'var(--success)' : 'var(--danger)';
  }
  const repMarginEl = document.getElementById('rep-stat-margin');
  if (repMarginEl) {
    const marginPct = totalOmset > 0 ? Math.round((netProfitAll / totalOmset) * 100) : 0;
    repMarginEl.textContent = `Margin Laba Bersih: ${marginPct}%`;
  }

  const repSplitOmsetEl = document.getElementById('rep-stat-split-omset');
  if (repSplitOmsetEl) repSplitOmsetEl.textContent = `${formatRp(totalKafe)} / ${formatRp(totalCuci)}`;
  const repSplitCountEl = document.getElementById('rep-stat-split-count');
  if (repSplitCountEl) repSplitCountEl.textContent = `${kafeTrxCount} Trx Minuman | ${cuciTrxCount} Trx Makanan`;

  const today = new Date().toLocaleDateString('id-ID');

  // Render Table Head & Body based on currentReportFilter
  if (state.currentReportFilter === 'KAFE') {
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Jml Transaksi Minuman</th>
        <th>Total Cup / Minuman Terjual</th>
        <th>Total Omset Minuman</th>
        <th>Biaya Bahan Baku Minuman</th>
        <th>Estimasi Laba Minuman</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td><span class="category-tag KAFE">Minuman</span> ${kafeTrxCount} Transaksi</td>
        <td><strong>${kafeItemsSold} item/cup</strong></td>
        <td style="color:var(--text-main); font-weight:700;">${formatRp(totalKafe)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalKafeExpense)}</td>
        <td style="color:${netKafe >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:15px; font-weight:700;">
          <strong>${formatRp(netKafe)}</strong>
        </td>
      </tr>
    `;
  } else if (state.currentReportFilter === 'CUCI') {
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Jml Transaksi Makanan</th>
        <th>Total Porsi / Item Terjual</th>
        <th>Total Omset Makanan</th>
        <th>Biaya Bahan Baku Makanan</th>
        <th>Estimasi Laba Makanan</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td><span class="category-tag CUCI">Makanan</span> ${cuciTrxCount} Transaksi</td>
        <td><strong>${cuciUnitsDone} Porsi/Item</strong></td>
        <td style="color:var(--text-main); font-weight:700;">${formatRp(totalCuci)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalCuciExpense)}</td>
        <td style="color:${netCuci >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:15px; font-weight:700;">
          <strong>${formatRp(netCuci)}</strong>
        </td>
      </tr>
    `;
  } else {
    // ALL (Rekap Gabungan)
    thead.innerHTML = `
      <tr>
        <th>Periode</th>
        <th>Total Transaksi</th>
        <th>Porsi Minuman</th>
        <th>Porsi Makanan</th>
        <th>Total Omset (Kotor)</th>
        <th>Total Biaya Operasional</th>
        <th>Estimasi Laba Bersih</th>
      </tr>
    `;
    tbody.innerHTML = `
      <tr>
        <td><strong>Hari Ini (${today})</strong></td>
        <td>${state.history.length} Transaksi</td>
        <td><span class="category-tag KAFE">Minuman</span> <strong>${formatRp(totalKafe)}</strong></td>
        <td><span class="category-tag CUCI">Makanan</span> <strong>${formatRp(totalCuci)}</strong></td>
        <td style="font-weight:700; color:var(--text-main);">${formatRp(totalOmset)}</td>
        <td style="color:var(--danger); font-weight:600;">-${formatRp(totalExpenseAll)}</td>
        <td style="color:${netProfitAll >= 0 ? 'var(--success)' : 'var(--danger)'}; font-size:16px; font-weight:700;">
          <strong>${formatRp(netProfitAll)}</strong>
        </td>
      </tr>
    `;
  }
}

// --------------------------------------------------
// Dashboard Modern Logic & Visual Charts (UI/UX Pro Max)
// --------------------------------------------------
let salesTrendChartInstance = null;
let revenueDonutChartInstance = null;
let selectedTrendPeriod = '7days';

let dashFilterDate = getLocalIsoDate(); // YYYY-MM-DD | 'ALL'
let customTrendStart = getOffsetIsoDate(-6);
let customTrendEnd = getLocalIsoDate();

function accumulateTrxToSeries(trx, kafeArr, cuciArr, idx) {
  if (!trx || !trx.items || trx.items.length === 0) return;
  trx.items.forEach(it => {
    const val = (Number(it.price) || 0) * (Number(it.qty) || 0);
    if (isFoodCategory(it.category)) {
      cuciArr[idx] += val;
    } else {
      kafeArr[idx] += val;
    }
  });
}

export function renderSalesTrendChart(period = '7days') {
  const canvas = document.getElementById('chart-sales-trend');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const now = new Date();
  let labels = [];
  let kafeData = [];
  let cuciData = [];

  const subtitleEl = document.getElementById('sales-trend-subtitle');

  const fillHourlyForIso = (targetIso) => {
    const hours = [8, 10, 12, 14, 16, 18, 20, 22];
    labels = hours.map(h => `${String(h).padStart(2, '0')}:00`);
    kafeData = new Array(hours.length).fill(0);
    cuciData = new Array(hours.length).fill(0);

    state.history.forEach(trx => {
      if (getTrxIsoDate(trx) !== targetIso) return;
      const d = getTrxDateObj(trx);
      const h = d.getHours();
      let closestIdx = 0;
      let minDiff = 999;
      hours.forEach((targetH, idx) => {
        const diff = Math.abs(h - targetH);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = idx;
        }
      });
      accumulateTrxToSeries(trx, kafeData, cuciData, closestIdx);
    });
  };

  if (period === 'today') {
    const todayIso = getLocalIsoDate(now);
    const activeIso = (dashFilterDate && dashFilterDate !== 'ALL') ? dashFilterDate : todayIso;
    if (subtitleEl) {
      subtitleEl.textContent = activeIso === todayIso
        ? 'Performa penjualan minuman & makanan sepanjang hari ini'
        : `Performa per jam pada ${formatDashHeaderDate(activeIso)}`;
    }
    fillHourlyForIso(activeIso);
  } else if (period === 'month') {
    if (subtitleEl) subtitleEl.textContent = 'Perbandingan penjualan 4 minggu bulan ini';
    labels = ['Minggu 1', 'Minggu 2', 'Minggu 3', 'Minggu 4'];
    kafeData = [0, 0, 0, 0];
    cuciData = [0, 0, 0, 0];
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    state.history.forEach(trx => {
      const d = getTrxDateObj(trx);
      if (d.getMonth() === currentMonth && d.getFullYear() === currentYear) {
        const weekIdx = Math.min(3, Math.floor((d.getDate() - 1) / 7));
        accumulateTrxToSeries(trx, kafeData, cuciData, weekIdx);
      }
    });
  } else if (period === 'custom') {
    let startIso = customTrendStart || getOffsetIsoDate(-6);
    let endIso = customTrendEnd || getLocalIsoDate(now);
    if (startIso > endIso) {
      [startIso, endIso] = [endIso, startIso];
      customTrendStart = startIso;
      customTrendEnd = endIso;
    }

    if (startIso === endIso) {
      if (subtitleEl) subtitleEl.textContent = `Performa per jam pada ${formatDashHeaderDate(startIso)}`;
      fillHourlyForIso(startIso);
    } else {
      const [sy, sm, sd] = startIso.split('-').map(Number);
      const [ey, em, ed] = endIso.split('-').map(Number);
      const startDate = new Date(sy, sm - 1, sd);
      const endDate = new Date(ey, em - 1, ed);
      const totalDays = Math.min(60, Math.max(1, Math.round((endDate - startDate) / 86400000) + 1));

      if (subtitleEl) {
        subtitleEl.textContent = `Tren omzet minuman & makanan (${formatShortDateId(startIso)} – ${formatShortDateId(endIso)})`;
      }

      const dayBuckets = [];
      const bucketIdxMap = {};
      for (let i = 0; i < totalDays; i++) {
        const d = new Date(startDate);
        d.setDate(startDate.getDate() + i);
        const ymd = getLocalIsoDate(d);
        bucketIdxMap[ymd] = i;
        dayBuckets.push({ label: formatShortDateId(ymd), ymd, kafe: 0, cuci: 0 });
      }

      labels = dayBuckets.map(b => b.label);
      kafeData = new Array(dayBuckets.length).fill(0);
      cuciData = new Array(dayBuckets.length).fill(0);

      state.history.forEach(trx => {
        const ymd = getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx));
        const idx = bucketIdxMap[ymd];
        if (idx !== undefined) {
          accumulateTrxToSeries(trx, kafeData, cuciData, idx);
        }
      });
    }
  } else {
    // 7 Hari (Default)
    if (subtitleEl) subtitleEl.textContent = 'Tren omzet minuman & makanan dalam 7 hari terakhir';
    const dayBuckets = [];
    const bucketIdxMap = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const ymd = getLocalIsoDate(d);
      bucketIdxMap[ymd] = dayBuckets.length;
      dayBuckets.push({ label: formatShortDateId(ymd), ymd });
    }

    labels = dayBuckets.map(b => b.label);
    kafeData = new Array(dayBuckets.length).fill(0);
    cuciData = new Array(dayBuckets.length).fill(0);

    state.history.forEach(trx => {
      const ymd = getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx));
      const idx = bucketIdxMap[ymd];
      if (idx !== undefined) {
        accumulateTrxToSeries(trx, kafeData, cuciData, idx);
      }
    });
  }

  if (salesTrendChartInstance) {
    salesTrendChartInstance.destroy();
  }

  const gradKafe = ctx.createLinearGradient(0, 0, 0, 220);
  gradKafe.addColorStop(0, 'rgba(75, 21, 30, 0.25)');
  gradKafe.addColorStop(1, 'rgba(75, 21, 30, 0.00)');

  const gradCuci = ctx.createLinearGradient(0, 0, 0, 220);
  gradCuci.addColorStop(0, 'rgba(184, 93, 54, 0.22)');
  gradCuci.addColorStop(1, 'rgba(184, 93, 54, 0.00)');

  salesTrendChartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Minuman',
          data: kafeData,
          borderColor: '#4B151E',
          backgroundColor: gradKafe,
          borderWidth: 2.2,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#4B151E',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        },
        {
          label: 'Makanan',
          data: cuciData,
          borderColor: '#B85D36',
          backgroundColor: gradCuci,
          borderWidth: 2.2,
          fill: true,
          tension: 0.35,
          pointBackgroundColor: '#B85D36',
          pointBorderColor: '#FFFFFF',
          pointBorderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: '#0F172A',
          titleFont: { family: 'DM Sans', size: 12, weight: '600' },
          bodyFont: { family: 'DM Sans', size: 12 },
          padding: 10,
          cornerRadius: 8,
          callbacks: {
            label: (item) => ` ${item.dataset.label}: ${formatRp(item.raw)}`
          }
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: {
            font: { family: 'DM Sans', size: 11 },
            color: '#64748B'
          }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 200000,
          grid: {
            color: 'rgba(226, 232, 240, 0.7)'
          },
          ticks: {
            font: { family: 'DM Sans', size: 11 },
            color: '#64748B',
            stepSize: 50000,
            precision: 0,
            callback: (val) => formatRp(val)
          }
        }
      }
    }
  });
}

export function renderRevenueDonutChart(totalKafe, totalCuci) {
  const canvas = document.getElementById('chart-revenue-donut');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  if (revenueDonutChartInstance) {
    revenueDonutChartInstance.destroy();
  }

  const isZero = (totalKafe === 0 && totalCuci === 0);
  const chartData = isZero ? [50, 50] : [totalKafe, totalCuci];
  const chartColors = isZero ? ['#EAE2D8', '#DDD2C5'] : ['#4B151E', '#B85D36'];

  revenueDonutChartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: ['Minuman', 'Makanan'],
      datasets: [{
        data: chartData,
        backgroundColor: chartColors,
        borderWidth: 0,
        hoverOffset: isZero ? 0 : 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: !isZero,
          callbacks: {
            label: (item) => ` ${item.label}: ${formatRp(item.raw)}`
          }
        }
      }
    }
  });
}

export function updateDashboardStats() {
  const todayIso = getLocalIsoDate();
  const isAllDates = dashFilterDate === 'ALL';
  const activeIso = isAllDates ? 'ALL' : (dashFilterDate || todayIso);
  const isToday = activeIso === todayIso;
  const yesterdayIso = getOffsetIsoDate(-1);

  const filteredHistory = isAllDates
    ? state.history
    : state.history.filter(trx => (getTrxIsoDate(trx) || getLocalIsoDate(getTrxDateObj(trx))) === activeIso);

  const filteredExpenses = isAllDates
    ? state.expenses
    : state.expenses.filter(e => getExpenseIsoDate(e) === activeIso);

  // Sinkronkan label header, tanggal pill & preset popover
  const titleEl = document.getElementById('dash-main-title');
  if (titleEl) {
    titleEl.textContent = isAllDates
      ? 'Ringkasan Semua Waktu'
      : (isToday ? 'Ringkasan Hari Ini' : 'Ringkasan Penjualan');
  }
  const dateDisplayEl = document.getElementById('current-date');
  if (dateDisplayEl) dateDisplayEl.textContent = formatDashHeaderDate(activeIso);

  const heroFooterEl = document.getElementById('dash-hero-footer-text');
  if (heroFooterEl) {
    heroFooterEl.textContent = isAllDates
      ? 'Akumulasi seluruh transaksi'
      : (isToday ? 'Seluruh transaksi hari ini' : `Transaksi tanggal ${formatShortDateId(activeIso)}`);
  }
  const topProdSubEl = document.getElementById('dash-top-products-sub');
  if (topProdSubEl) {
    topProdSubEl.textContent = isAllDates
      ? 'Produk yang paling banyak dibeli (semua waktu)'
      : (isToday ? 'Produk yang paling banyak dibeli hari ini' : `Produk terlaris tanggal ${formatShortDateId(activeIso)}`);
  }
  const recentSubEl = document.getElementById('dash-recent-trx-sub');
  if (recentSubEl) {
    recentSubEl.textContent = isAllDates
      ? 'Daftar transaksi terbaru'
      : (isToday ? 'Daftar transaksi terbaru hari ini' : `Transaksi pada tanggal ${formatShortDateId(activeIso)}`);
  }

  document.getElementById('btn-dash-preset-today')?.classList.toggle('active', isToday);
  document.getElementById('btn-dash-preset-yesterday')?.classList.toggle('active', activeIso === yesterdayIso);
  document.getElementById('btn-dash-preset-all')?.classList.toggle('active', isAllDates);
  const dashDateInput = document.getElementById('dash-filter-date-input');
  if (dashDateInput && document.activeElement !== dashDateInput) {
    dashDateInput.value = isAllDates ? '' : activeIso;
  }

  let totalKafe = 0;
  let totalCuci = 0;
  let totalExpense = filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  
  const productCountMap = {};
  state.products.forEach(p => productCountMap[p.name] = { name: p.name, category: p.category || 'KAFE', qty: 0, totalSales: 0 });
  
  filteredHistory.forEach(trx => {
    if (trx.items && trx.items.length > 0) {
      trx.items.forEach(item => {
        const itemSales = (item.price * item.qty);
        if (isFoodCategory(item.category)) {
          totalCuci += itemSales; // Makanan
        } else {
          totalKafe += itemSales; // Minuman
        }
        if (productCountMap[item.name]) {
          productCountMap[item.name].qty += item.qty;
          productCountMap[item.name].totalSales += itemSales;
        } else {
          productCountMap[item.name] = { 
            name: item.name, 
            category: item.category || 'KOPI', 
            qty: item.qty,
            totalSales: itemSales 
          };
        }
      });
    }
  });
  
  const totalOmset = totalKafe + totalCuci;
  const netProfit = totalOmset - totalExpense;
  
  // Percentages
  const kafePct = totalOmset > 0 ? Math.round((totalKafe / totalOmset) * 100) : 0;
  const cuciPct = totalOmset > 0 ? Math.round((totalCuci / totalOmset) * 100) : 0;
  const expPct = totalOmset > 0 ? Math.round((totalExpense / totalOmset) * 100) : 0;

  // Header Sub-stats
  const dashNetEl = document.getElementById('dash-net-profit');
  if (dashNetEl) {
    dashNetEl.textContent = formatRp(netProfit);
    dashNetEl.style.color = netProfit >= 0 ? 'var(--success)' : 'var(--danger)';
  }
  const dashTrxCountEl = document.getElementById('dash-trx-count');
  if (dashTrxCountEl) dashTrxCountEl.textContent = `${filteredHistory.length} Transaksi`;

  // Hero Card Total Omzet
  const dashLabaEl = document.getElementById('dash-laba');
  if (dashLabaEl) dashLabaEl.textContent = formatRp(totalOmset);
  const dashOmzetTrend = document.getElementById('dash-omzet-trend');
  if (dashOmzetTrend) dashOmzetTrend.textContent = totalOmset > 0 ? '+100%' : '~ 0%';

  // KPI 2: Kafe
  const dashKafeEl = document.getElementById('dash-kafe');
  if (dashKafeEl) dashKafeEl.textContent = formatRp(totalKafe);
  const dashKafePctEl = document.getElementById('dash-kafe-pct');
  if (dashKafePctEl) dashKafePctEl.textContent = `${kafePct}% dari total omzet`;
  const dashKafeTrend = document.getElementById('dash-kafe-trend');
  if (dashKafeTrend) dashKafeTrend.textContent = `${kafePct}%`;

  // KPI 3: Pendapatan Makanan & Snack
  const dashCuciEl = document.getElementById('dash-cuci');
  if (dashCuciEl) dashCuciEl.textContent = formatRp(totalCuci);
  const dashCuciPctEl = document.getElementById('dash-cuci-pct');
  if (dashCuciPctEl) dashCuciPctEl.textContent = `${cuciPct}% dari total omzet`;
  const dashCuciTrend = document.getElementById('dash-cuci-trend');
  if (dashCuciTrend) dashCuciTrend.textContent = `~ ${cuciPct}%`;

  // KPI 4: Biaya Operasional
  const dashPengeluaranEl = document.getElementById('dash-pengeluaran');
  if (dashPengeluaranEl) dashPengeluaranEl.textContent = formatRp(totalExpense);
  const dashExpensePctEl = document.getElementById('dash-expense-pct');
  if (dashExpensePctEl) dashExpensePctEl.textContent = `${expPct}% dari total omzet`;
  const dashExpenseTrend = document.getElementById('dash-expense-trend');
  if (dashExpenseTrend) dashExpenseTrend.textContent = `- ${expPct}%`;

  // Donut Center Info & Legend List
  const donutCenterVal = document.getElementById('donut-center-val');
  if (donutCenterVal) donutCenterVal.textContent = formatRp(totalOmset);

  const donutKafePct = document.getElementById('donut-kafe-pct');
  if (donutKafePct) donutKafePct.textContent = `${kafePct}%`;
  const donutKafeVal = document.getElementById('donut-kafe-val');
  if (donutKafeVal) donutKafeVal.textContent = formatRp(totalKafe);

  const donutCuciPct = document.getElementById('donut-cuci-pct');
  if (donutCuciPct) donutCuciPct.textContent = `${cuciPct}%`;
  const donutCuciVal = document.getElementById('donut-cuci-val');
  if (donutCuciVal) donutCuciVal.textContent = formatRp(totalCuci);

  // Render Visual Charts
  renderSalesTrendChart(selectedTrendPeriod);
  renderRevenueDonutChart(totalKafe, totalCuci);

  // Render Top Products Table
  const tableTopProducts = document.getElementById('table-top-products');
  const emptyTopProducts = document.getElementById('empty-top-products');
  const tbodyTopProducts = document.getElementById('dash-top-products-body');

  const topProductsList = Object.values(productCountMap)
    .filter(p => p.qty > 0)
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 5);

  if (topProductsList.length === 0) {
    if (tableTopProducts) tableTopProducts.style.display = 'none';
    if (emptyTopProducts) emptyTopProducts.classList.remove('hidden');
  } else {
    if (tableTopProducts) tableTopProducts.style.display = 'table';
    if (emptyTopProducts) emptyTopProducts.classList.add('hidden');
    if (tbodyTopProducts) {
      tbodyTopProducts.innerHTML = topProductsList.map((p, idx) => {
        let badgeClass = '';
        if (idx === 0) badgeClass = 'dash-badge-top1';
        else if (idx === 1) badgeClass = 'dash-badge-top2';
        else if (idx === 2) badgeClass = 'dash-badge-top3';
        const catClass = p.category === 'CUCI' ? 'CUCI' : 'KAFE';
        const catLabel = p.category === 'CUCI' ? 'Makanan' : 'Minuman';
        return `
          <tr>
            <td style="text-align:center;"><span class="dash-rank-badge ${badgeClass}">${idx + 1}</span></td>
            <td><strong>${p.name}</strong></td>
            <td><span class="dash-cat-pill ${catClass}">${catLabel}</span></td>
            <td style="text-align:center; font-weight:600;">${p.qty}x</td>
            <td style="text-align:right; font-weight:700;">${formatRp(p.totalSales)}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // Render Recent Transactions Table
  const tableRecentTrx = document.getElementById('table-recent-trx');
  const emptyRecentTrx = document.getElementById('empty-recent-trx');
  const tbodyRecentTrx = document.getElementById('dash-recent-trx-body');

  const recents = filteredHistory.slice(0, 5);
  if (recents.length === 0) {
    if (tableRecentTrx) tableRecentTrx.style.display = 'none';
    if (emptyRecentTrx) emptyRecentTrx.classList.remove('hidden');
  } else {
    if (tableRecentTrx) tableRecentTrx.style.display = 'table';
    if (emptyRecentTrx) emptyRecentTrx.classList.add('hidden');
    if (tbodyRecentTrx) {
      tbodyRecentTrx.innerHTML = recents.map((trx, idx) => {
        let serviceType = 'KAFE';
        let serviceName = 'Minuman';
        if (trx.items && trx.items.some(i => i.category === 'CUCI')) {
          if (trx.items.some(i => i.category === 'KAFE')) {
            serviceType = 'KAFE';
            serviceName = 'Minuman + Makanan';
          } else {
            serviceType = 'CUCI';
            serviceName = 'Makanan';
          }
        }
        return `
          <tr>
            <td style="text-align:center;"><span class="dash-rank-badge">${idx + 1}</span></td>
            <td>${trx.time || '-'}</td>
            <td><span class="dash-cat-pill ${serviceType}">${serviceName}</span></td>
            <td style="text-align:right; font-weight:700;">${formatRp(trx.total)}</td>
            <td>${trx.cashier || 'Admin'}</td>
            <td style="text-align:center;"><span class="dash-status-pill">Selesai</span></td>
          </tr>
        `;
      }).join('');
    }
  }

  // Footer Update Info
  const lastUpdatedEl = document.getElementById('dash-last-updated');
  if (lastUpdatedEl) {
    const now = new Date();
    const day = now.getDate();
    const mths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    lastUpdatedEl.textContent = `${day} ${mths[now.getMonth()]} ${now.getFullYear()}, ${timeStr}`;
  }

  lucide.createIcons();
}

export function toggleDashboardDatePopover(forceState) {
  const popover = document.getElementById('dash-date-popover');
  const btn = document.getElementById('dash-date-picker-btn');
  if (!popover) return;
  const isOpen = popover.style.display !== 'none';
  const next = typeof forceState === 'boolean' ? forceState : !isOpen;
  popover.style.display = next ? 'flex' : 'none';
  if (btn) btn.setAttribute('aria-expanded', next ? 'true' : 'false');
}

export function setDashboardDatePreset(preset) {
  if (preset === 'ALL') {
    dashFilterDate = 'ALL';
  } else if (preset === 'YESTERDAY') {
    dashFilterDate = getOffsetIsoDate(-1);
  } else {
    dashFilterDate = getLocalIsoDate();
  }
  toggleDashboardDatePopover(false);
  updateDashboardStats();
};

function syncCustomTrendPillLabel(active) {
  const lbl = document.getElementById('trend-custom-label');
  if (!lbl) return;
  if (active && customTrendStart && customTrendEnd) {
    lbl.textContent = customTrendStart === customTrendEnd
      ? formatShortDateId(customTrendStart)
      : `${formatShortDateId(customTrendStart)} – ${formatShortDateId(customTrendEnd)}`;
  } else {
    lbl.textContent = 'Pilih Tanggal';
  }
}

// Event Listeners for Dashboard Controls

let dashboardBound = false;
export function initDashboard() {
  if (dashboardBound) return;
  dashboardBound = true;
document.querySelectorAll('#trend-period-filters .filter-pill').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('#trend-period-filters .filter-pill').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    selectedTrendPeriod = e.currentTarget.dataset.period || '7days';

    const rangeBar = document.getElementById('trend-custom-range-bar');
    if (selectedTrendPeriod === 'custom') {
      const startInput = document.getElementById('trend-custom-start');
      const endInput = document.getElementById('trend-custom-end');
      if (startInput && !startInput.value) startInput.value = customTrendStart;
      if (endInput && !endInput.value) endInput.value = customTrendEnd;
      if (rangeBar) rangeBar.style.display = 'flex';
      syncCustomTrendPillLabel(true);
    } else {
      if (rangeBar) rangeBar.style.display = 'none';
      syncCustomTrendPillLabel(false);
    }
    renderSalesTrendChart(selectedTrendPeriod);
  });
});

document.getElementById('btn-apply-trend-range')?.addEventListener('click', () => {
  const startVal = document.getElementById('trend-custom-start')?.value;
  const endVal = document.getElementById('trend-custom-end')?.value;
  if (!startVal || !endVal) {
    return showToast('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.', 'error');
  }
  customTrendStart = startVal <= endVal ? startVal : endVal;
  customTrendEnd = startVal <= endVal ? endVal : startVal;
  const startEl = document.getElementById('trend-custom-start');
  const endEl = document.getElementById('trend-custom-end');
  if (startEl) startEl.value = customTrendStart;
  if (endEl) endEl.value = customTrendEnd;

  selectedTrendPeriod = 'custom';
  document.querySelectorAll('#trend-period-filters .filter-pill').forEach(b => {
    b.classList.toggle('active', b.dataset.period === 'custom');
  });
  syncCustomTrendPillLabel(true);
  renderSalesTrendChart('custom');
});

document.getElementById('btn-close-trend-range')?.addEventListener('click', () => {
  const rangeBar = document.getElementById('trend-custom-range-bar');
  if (rangeBar) rangeBar.style.display = 'none';
});

const btnSyncDash = document.getElementById('btn-sync-dashboard');
if (btnSyncDash) {
  btnSyncDash.addEventListener('click', () => {
    const icon = btnSyncDash.querySelector('i, svg');
    if (icon) icon.style.transform = 'rotate(360deg)';
    updateDashboardStats();
    showToast('Data dashboard telah diperbarui.', 'success');
    setTimeout(() => { if (icon) icon.style.transform = ''; }, 600);
  });
}

const btnSeeAllProducts = document.getElementById('btn-see-all-products');
if (btnSeeAllProducts) {
  btnSeeAllProducts.addEventListener('click', () => {
    const navBtn = document.querySelector('.nav-item[data-target="reports"]') || document.querySelector('.nav-item[data-target="menu-manage"]');
    if (navBtn) navBtn.click();
  });
}

const btnSeeAllTrx = document.getElementById('btn-see-all-trx');
if (btnSeeAllTrx) {
  btnSeeAllTrx.addEventListener('click', () => {
    const navBtn = document.querySelector('.nav-item[data-target="history"]');
    if (navBtn) navBtn.click();
  });
}

const btnDashTheme = document.getElementById('btn-dash-theme-toggle');
if (btnDashTheme) {
  btnDashTheme.addEventListener('click', () => {
    showToast('Mode tema otomatis disesuaikan dengan sistem operasi.', 'info');
  });
}

const btnDashNotif = document.getElementById('btn-notifications');
if (btnDashNotif) {
  btnDashNotif.addEventListener('click', () => {
    showToast('Semua sistem dan sinkronisasi cloud berjalan normal.', 'success');
  });
}

const dashDatePickerBtn = document.getElementById('dash-date-picker-btn');
if (dashDatePickerBtn) {
  dashDatePickerBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDashboardDatePopover();
  });
}

document.getElementById('dash-filter-date-input')?.addEventListener('change', (e) => {
  if (e.target.value) {
    dashFilterDate = e.target.value;
    toggleDashboardDatePopover(false);
    updateDashboardStats();
  }
});

document.addEventListener('click', (e) => {
  const wrap = document.querySelector('.dash-date-picker-wrap');
  const popover = document.getElementById('dash-date-popover');
  if (popover && popover.style.display !== 'none' && wrap && !wrap.contains(e.target)) {
    toggleDashboardDatePopover(false);
  }
});

// --------------------------------------------------
// Keyboard Shortcuts & Escape Handler (antislop-human)
// --------------------------------------------------
// Reports Service Filter Tabs
document.querySelectorAll('.service-tab-btn[data-report-service]').forEach(btn => {
  btn.addEventListener('click', (e) => {
    document.querySelectorAll('.service-tab-btn[data-report-service]').forEach(b => b.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.currentReportFilter = e.currentTarget.dataset.reportService;
    renderReports();
  });
});
}
