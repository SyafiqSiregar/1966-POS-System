import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { lucide } from '../icons.js';
import { RAYA_LOGO_DARK, RAYA_LOGO_BLACK } from '../../logo-data.js';
import { saveFileToLocalDevice } from '../../local-file-saver.js';
import { formatRp, todayIso, todayStr, getTrxDateObj, getTrxServices, showToast } from '../core/utils.js';
import { state } from '../core/store.js';

export function filterTransactionsForExport(service, period, customStart, customEnd) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const endOfToday = startOfToday + 86400000 - 1;

  return state.history.filter(trx => {
    // 1. Service filter
    const s = getTrxServices(trx);
    if (service === 'KAFE' && !s.hasKafe) return false;
    if (service === 'CUCI' && !s.hasCuci) return false;

    // 2. Period filter
    const trxDate = getTrxDateObj(trx);
    const trxTime = trxDate.getTime();

    if (period === 'today') {
      return trxTime >= startOfToday && trxTime <= endOfToday;
    } else if (period === 'yesterday') {
      const startOfYesterday = startOfToday - 86400000;
      const endOfYesterday = startOfToday - 1;
      return trxTime >= startOfYesterday && trxTime <= endOfYesterday;
    } else if (period === 'week') {
      const sevenDaysAgo = startOfToday - (6 * 86400000);
      return trxTime >= sevenDaysAgo && trxTime <= endOfToday;
    } else if (period === 'month') {
      return trxDate.getFullYear() === now.getFullYear() && trxDate.getMonth() === now.getMonth();
    } else if (period === 'custom') {
      if (customStart) {
        const [sy, sm, sd] = customStart.split('-').map(Number);
        const startTime = new Date(sy, sm - 1, sd, 0, 0, 0).getTime();
        if (trxTime < startTime) return false;
      }
      if (customEnd) {
        const [ey, em, ed] = customEnd.split('-').map(Number);
        const endTime = new Date(ey, em - 1, ed, 23, 59, 59).getTime();
        if (trxTime > endTime) return false;
      }
      return true;
    }
    // 'all'
    return true;
  });
}

function getPeriodLabel(period, customStart, customEnd) {
  const now = new Date();
  const todayStr = now.toLocaleDateString('id-ID');
  if (period === 'today') return `Hari Ini (${todayStr})`;
  if (period === 'yesterday') {
    const yest = new Date(now.getTime() - 86400000).toLocaleDateString('id-ID');
    return `Kemarin (${yest})`;
  }
  if (period === 'week') return '7 Hari Terakhir';
  if (period === 'month') {
    return now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  }
  if (period === 'custom') {
    return `${customStart || 'Awal'} s/d ${customEnd || 'Sekarang'}`;
  }
  return 'Semua Riwayat';
}

function getServiceLabel(service) {
  if (service === 'KAFE') return 'Minuman & Kopi';
  if (service === 'CUCI') return 'Makanan & Snack';
  return 'Semua Menu (F&B)';
}

export function updateExportModalPreview() {
  const customStart = document.getElementById('export-date-start')?.value || '';
  const customEnd = document.getElementById('export-date-end')?.value || '';
  const matching = filterTransactionsForExport(state.exportSelectedService, state.exportSelectedPeriod, customStart, customEnd);
  
  let totalFiltered = 0;
  matching.forEach(trx => {
    const s = getTrxServices(trx);
    if (state.exportSelectedService === 'KAFE') {
      totalFiltered += s.kafeTotal;
    } else if (state.exportSelectedService === 'CUCI') {
      totalFiltered += s.cuciTotal;
    } else {
      totalFiltered += trx.total;
    }
  });

  const countEl = document.getElementById('export-matched-count');
  const totalEl = document.getElementById('export-matched-total');
  if (countEl) countEl.textContent = `${matching.length} Transaksi`;
  if (totalEl) totalEl.textContent = formatRp(totalFiltered);

  // Update button text & icon based on format
  const btnText = document.getElementById('btn-process-text');
  const btnIcon = document.getElementById('btn-process-icon');
  if (btnText && btnIcon) {
    if (state.exportSelectedFormat === 'PDF') {
      btnText.textContent = 'Cetak / Simpan PDF';
      btnIcon.setAttribute('data-lucide', 'printer');
    } else {
      btnText.textContent = 'Unduh File Excel (.xls)';
      btnIcon.setAttribute('data-lucide', 'file-spreadsheet');
    }
    lucide.createIcons();
  }
}

export function openExportReportModal() {
  // Sync selected service with current report tab if available
  if (state.currentReportFilter && ['ALL', 'KAFE', 'CUCI'].includes(state.currentReportFilter)) {
    state.exportSelectedService = state.currentReportFilter;
  }
  
  // Set active classes on service cards
  document.querySelectorAll('.service-options .export-radio-card').forEach(card => {
    card.classList.toggle('active', card.dataset.exportService === state.exportSelectedService);
  });

  // Set active format card
  document.querySelectorAll('.format-options .export-radio-card').forEach(card => {
    card.classList.toggle('active', card.dataset.exportFormat === state.exportSelectedFormat);
  });

  // Set period select
  const periodSelect = document.getElementById('export-period-select');
  if (periodSelect) periodSelect.value = state.exportSelectedPeriod;
  
  const customDateContainer = document.getElementById('export-custom-date-container');
  if (customDateContainer) {
    customDateContainer.style.display = state.exportSelectedPeriod === 'custom' ? 'grid' : 'none';
  }

  // Pre-fill default dates for custom if empty
  const todayIso = new Date().toISOString().split('T')[0];
  const startInput = document.getElementById('export-date-start');
  const endInput = document.getElementById('export-date-end');
  if (startInput && !startInput.value) startInput.value = todayIso;
  if (endInput && !endInput.value) endInput.value = todayIso;

  updateExportModalPreview();
  document.getElementById('modal-export-report').classList.add('show');
}

export async function generatePdfReport(matchingTrx, service, periodLabel) {
  const serviceLabel = getServiceLabel(service);
  const now = new Date();
  const exportTimestamp = now.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  try {
    showToast('Menyiapkan file PDF rekap penjualan...', 'info');

    // Menggunakan A4 Landscape agar seluruh 8 kolom laporan finansial muat lapang & rapi
    const doc = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4'
    });

    const pageWidth = doc.internal.pageSize.width; // 297mm
    const pageHeight = doc.internal.pageSize.height; // 210mm
    const marginX = 14;

    // 1. Brand Logo & Header
    if (RAYA_LOGO_BLACK) {
      try {
        doc.addImage(RAYA_LOGO_BLACK, 'PNG', marginX, 10, 24, 18);
      } catch (imgErr) {
        console.warn('Logo image render warning in sales PDF:', imgErr);
      }
    }

    const titleLeft = RAYA_LOGO_BLACK ? 42 : marginX;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(75, 21, 30); // Primary Burgundy #4B151E
    doc.text('1966 COFFEE', titleLeft, 16);

    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22); // Deep Charcoal #241416
    doc.text('LAPORAN REKAPITULASI PENJUALAN & OMSET', titleLeft, 22);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 110, 110);
    doc.text('Specialty Coffee & Eatery • Sistem Rekapitulasi Finansial Terpadu', titleLeft, 27);

    // Decorative Dual Header Line (Burgundy & Terracotta)
    doc.setDrawColor(75, 21, 30);
    doc.setLineWidth(0.6);
    doc.line(marginX, 30, pageWidth - marginX, 30);

    doc.setDrawColor(184, 93, 54);
    doc.setLineWidth(0.3);
    doc.line(marginX, 31, pageWidth - marginX, 31);

    // 2. Metadata Parameter Box
    const metaY = 34;
    const metaHeight = 11;
    doc.setFillColor(251, 248, 245);
    doc.setDrawColor(232, 220, 209);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginX, metaY, pageWidth - (marginX * 2), metaHeight, 1.5, 1.5, 'FD');

    const printedBy = state.currentUser ? `${state.currentUser.name} (${state.currentUser.role})` : 'Administrator POS';

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(110, 98, 89);
    doc.text('KATEGORI MENU:', marginX + 4, metaY + 4.5);
    doc.text('PERIODE REKAP:', marginX + 75, metaY + 4.5);
    doc.text('DICETAK PADA:', marginX + 150, metaY + 4.5);
    doc.text('OPERATOR / KASIR:', marginX + 215, metaY + 4.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(serviceLabel, marginX + 4, metaY + 8.5);
    doc.text(periodLabel, marginX + 75, metaY + 8.5);
    doc.text(exportTimestamp, marginX + 150, metaY + 8.5);
    doc.text(printedBy, marginX + 215, metaY + 8.5);

    // 3. Compute Summary Statistics for KPI Cards
    let grandTotal = 0;
    let totalMinumanOmset = 0;
    let totalMinumanQty = 0;
    let totalMakananOmset = 0;
    let totalMakananQty = 0;

    const tableData = matchingTrx.map((trx, index) => {
      const s = getTrxServices(trx);
      let displayTotal = trx.total;
      let relevantItems = trx.items || [];
      let kategoriLayanan = 'Minuman';

      totalMinumanOmset += (s.kafeTotal || 0);
      totalMinumanQty += (s.kafeQty || 0);
      totalMakananOmset += (s.cuciTotal || 0);
      totalMakananQty += (s.cuciQty || 0);

      if (service === 'KAFE') {
        displayTotal = s.kafeTotal;
        relevantItems = relevantItems.filter(i => i.category === 'KAFE');
        kategoriLayanan = 'Minuman & Kopi';
      } else if (service === 'CUCI') {
        displayTotal = s.cuciTotal;
        relevantItems = relevantItems.filter(i => i.category === 'CUCI');
        kategoriLayanan = 'Makanan & Snack';
      } else {
        if (s.hasKafe && s.hasCuci) {
          kategoriLayanan = 'Minuman + Makanan';
        } else if (s.hasCuci) {
          kategoriLayanan = 'Makanan & Snack';
        } else {
          kategoriLayanan = 'Minuman & Kopi';
        }
      }

      grandTotal += displayTotal;
      const itemsSummary = relevantItems.map(i => `${i.qty}x ${i.name}`).join(', ') || '-';
      const orderTypeLabel = trx.type === 'DINE_IN' ? 'Dine In' : (trx.type === 'TAKE_AWAY' ? 'Takeaway' : (trx.type === 'DELIVERY' ? 'Delivery' : trx.type));

      return [
        index + 1,
        trx.id,
        `${trx.date}\n${trx.time} (${orderTypeLabel})`,
        trx.ref || '-',
        kategoriLayanan,
        itemsSummary,
        trx.method || 'CASH',
        formatRp(displayTotal)
      ];
    });

    const atv = matchingTrx.length > 0 ? Math.round(grandTotal / matchingTrx.length) : 0;

    // 4. KPI Executive Summary Cards
    const kpiY = 47;
    const kpiHeight = 12.5;
    const totalAvailWidth = pageWidth - (marginX * 2);
    const kpiGap = 4;
    const kpiWidth = (totalAvailWidth - (3 * kpiGap)) / 4;

    // Card 1: Total Omset
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(254, 202, 202);
    doc.roundedRect(marginX, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(153, 27, 27);
    doc.text('TOTAL OMSET PENJUALAN', marginX + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(75, 21, 30);
    doc.text(formatRp(grandTotal), marginX + 4, kpiY + 9.5);

    // Card 2: Total Transaksi & ATV
    const kpi2X = marginX + kpiWidth + kpiGap;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(kpi2X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(22, 101, 52);
    doc.text('TOTAL TRANSAKSI (AOV)', kpi2X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(`${matchingTrx.length} Trx (avg ${formatRp(atv)})`, kpi2X + 4, kpiY + 9.5);

    // Card 3: Omset Minuman & Kopi
    const kpi3X = kpi2X + kpiWidth + kpiGap;
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(kpi3X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(30, 64, 175);
    doc.text('MINUMAN & KOPI', kpi3X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 78, 216);
    doc.text(`${formatRp(totalMinumanOmset)} (${totalMinumanQty} item)`, kpi3X + 4, kpiY + 9.5);

    // Card 4: Omset Makanan & Snack
    const kpi4X = kpi3X + kpiWidth + kpiGap;
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(253, 230, 138);
    doc.roundedRect(kpi4X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(180, 83, 9);
    doc.text('MAKANAN & SNACK', kpi4X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(184, 93, 54);
    doc.text(`${formatRp(totalMakananOmset)} (${totalMakananQty} item)`, kpi4X + 4, kpiY + 9.5);

    // 5. Data Table (autoTable)
    autoTable(doc, {
      startY: 62,
      head: [['No', 'ID Trx', 'Waktu & Tipe', 'No. Meja / Ref', 'Kategori Menu', 'Rincian Pesanan Menu', 'Metode Bayar', 'Subtotal Omset']],
      body: tableData.length > 0 ? tableData : [['-', '-', '-', '-', '-', 'Tidak ada transaksi pada filter periode ini.', '-', 'Rp 0']],
      foot: [
        ['', '', '', '', '', '', 'TOTAL OMSET PENJUALAN', formatRp(grandTotal)]
      ],
      margin: { left: marginX, right: marginX, bottom: 22 },
      headStyles: {
        fillColor: [75, 21, 30], // #4B151E Burgundy
        textColor: 255,
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'center',
        cellPadding: 3
      },
      styles: {
        fontSize: 8,
        textColor: [36, 20, 22],
        cellPadding: 2.2,
        lineColor: [232, 220, 209],
        lineWidth: 0.1,
        valign: 'middle'
      },
      alternateRowStyles: {
        fillColor: [252, 250, 248]
      },
      footStyles: {
        fillColor: [245, 238, 235],
        textColor: [75, 21, 30],
        fontStyle: 'bold',
        fontSize: 8.5,
        halign: 'right'
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 26, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 28 },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 26, halign: 'center' },
        5: { cellWidth: 97 },
        6: { cellWidth: 22, halign: 'center' },
        7: { cellWidth: 38, halign: 'right', fontStyle: 'bold' }
      },
      didDrawPage: (data) => {
        const pageCount = doc.internal.getNumberOfPages();
        doc.setDrawColor(220, 220, 220);
        doc.setLineWidth(0.2);
        doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

        doc.setFontSize(7.5);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(120, 110, 110);
        doc.text(
          'Dokumen Rekapitulasi Penjualan Resmi 1966 Coffee • Sifat: Dokumen Finansial Internal',
          marginX,
          pageHeight - 7
        );
        doc.text(
          `Halaman ${data.pageNumber} dari ${pageCount}`,
          pageWidth - marginX - 25,
          pageHeight - 7
        );
      }
    });

    // 6. Verification & Signature Block
    let finalY = (doc.lastAutoTable && doc.lastAutoTable.finalY) ? doc.lastAutoTable.finalY + 8 : 120;
    if (finalY + 30 > pageHeight - 15) {
      doc.addPage();
      finalY = 20;
    }

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);

    const sigCol1X = marginX + 15;
    const sigCol2X = pageWidth - marginX - 65;

    doc.text('Dibuat Oleh:', sigCol1X, finalY);
    doc.text('Mengetahui / Menyetujui:', sigCol2X, finalY);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(110, 100, 100);
    doc.text('Kasir / Pelaksana Operasional', sigCol1X, finalY + 4);
    doc.text('Manager Operasional / Owner', sigCol2X, finalY + 4);

    doc.setDrawColor(180, 180, 180);
    doc.line(sigCol1X, finalY + 18, sigCol1X + 45, finalY + 18);
    doc.line(sigCol2X, finalY + 18, sigCol2X + 50, finalY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(`( ${printedBy} )`, sigCol1X, finalY + 22);
    doc.text('( 1966 Coffee Management )', sigCol2X, finalY + 22);

    // 7. Output Base64 and Save
    const pdfDataUri = doc.output('datauristring');
    const pdfBase64 = pdfDataUri.split(',')[1];
    const safeService = service.toLowerCase();
    const safeDate = now.toISOString().split('T')[0];
    const fileName = `Rekap_Omset_1966Coffee_${safeService}_${safeDate}.pdf`;

    const result = await saveFileToLocalDevice(fileName, pdfBase64, 'application/pdf', true);
    document.getElementById('modal-export-report').classList.remove('show');
    showToast(result.message, 'success');
  } catch (err) {
    console.error('PDF Generation Error:', err);
    showToast('Gagal membuat PDF: ' + err.message, 'error');
  }
}

export async function generateExcelReport(matchingTrx, service, periodLabel) {
  const serviceLabel = getServiceLabel(service);
  const now = new Date();
  const exportTimestamp = now.toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  const printedBy = state.currentUser ? `${state.currentUser.name} (${state.currentUser.role})` : 'Administrator POS';

  let grandTotal = 0;
  let totalMinumanOmset = 0;
  let totalMinumanQty = 0;
  let totalMakananOmset = 0;
  let totalMakananQty = 0;

  const rows = matchingTrx.map((trx, index) => {
    const s = getTrxServices(trx);
    let displayTotal = trx.total;
    let relevantItems = trx.items || [];
    let kategoriLayanan = 'Minuman';

    totalMinumanOmset += (s.kafeTotal || 0);
    totalMinumanQty += (s.kafeQty || 0);
    totalMakananOmset += (s.cuciTotal || 0);
    totalMakananQty += (s.cuciQty || 0);

    if (service === 'KAFE') {
      displayTotal = s.kafeTotal;
      relevantItems = relevantItems.filter(i => i.category === 'KAFE');
      kategoriLayanan = 'Minuman & Kopi';
    } else if (service === 'CUCI') {
      displayTotal = s.cuciTotal;
      relevantItems = relevantItems.filter(i => i.category === 'CUCI');
      kategoriLayanan = 'Makanan & Snack';
    } else {
      if (s.hasKafe && s.hasCuci) {
        kategoriLayanan = 'Minuman + Makanan';
      } else if (s.hasCuci) {
        kategoriLayanan = 'Makanan & Snack';
      } else {
        kategoriLayanan = 'Minuman & Kopi';
      }
    }

    grandTotal += displayTotal;
    const itemsText = relevantItems.map(i => `${i.qty}x ${i.name} (@Rp ${i.price.toLocaleString('id-ID')})`).join('; ') || '-';
    const isZebra = index % 2 === 1 ? 'class="zebra"' : '';
    const orderTypeLabel = trx.type === 'DINE_IN' ? 'Dine In' : (trx.type === 'TAKE_AWAY' ? 'Takeaway' : (trx.type === 'DELIVERY' ? 'Delivery' : trx.type));

    return `
      <tr ${isZebra}>
        <td class="td-cell td-center">${index + 1}</td>
        <td class="td-cell td-center td-bold">${trx.id}</td>
        <td class="td-cell td-center">${trx.date}</td>
        <td class="td-cell td-center">${trx.time}</td>
        <td class="td-cell td-center">${orderTypeLabel}</td>
        <td class="td-cell td-center">${trx.ref || '-'}</td>
        <td class="td-cell td-center">${kategoriLayanan}</td>
        <td class="td-cell">${itemsText}</td>
        <td class="td-cell td-center">${trx.method || 'CASH'}</td>
        <td class="td-cell td-right td-bold">Rp ${displayTotal.toLocaleString('id-ID')}</td>
      </tr>
    `;
  }).join('');

  const atv = matchingTrx.length > 0 ? Math.round(grandTotal / matchingTrx.length) : 0;

  const excelContent = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
      <!--[if gte mso 9]>
      <xml>
        <x:ExcelWorkbook>
          <x:ExcelWorksheets>
            <x:ExcelWorksheet>
              <x:Name>Rekap Penjualan 1966 Coffee</x:Name>
              <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
            </x:ExcelWorksheet>
          </x:ExcelWorksheets>
        </x:ExcelWorkbook>
      </xml>
      <![endif]-->
      <style>
        body { font-family: Calibri, 'Segoe UI', Arial, sans-serif; font-size: 11pt; color: #241416; }
        table { border-collapse: collapse; width: 100%; }
        .brand-title { font-size: 16pt; font-weight: bold; color: #4B151E; text-align: left; }
        .brand-sub { font-size: 11.5pt; font-weight: bold; color: #B85D36; text-align: left; }
        .brand-note { font-size: 9.5pt; color: #786E6E; font-style: italic; text-align: left; }
        .meta-label { font-size: 10pt; font-weight: bold; color: #6E6259; background-color: #F8F9FA; border: 1px solid #D9C3B0; padding: 6px 10px; }
        .meta-val { font-size: 10pt; color: #241416; background-color: #FFFFFF; border: 1px solid #D9C3B0; padding: 6px 10px; }
        .kpi-box { font-size: 10pt; font-weight: bold; text-align: center; border: 1px solid #CBD5E1; padding: 10px; }
        .th-col { background-color: #4B151E; color: #FFFFFF; font-weight: bold; text-align: center; border: 1px solid #330D14; padding: 10px 8px; vertical-align: middle; }
        .td-cell { border: 1px solid #E2E8F0; padding: 8px 6px; font-size: 10pt; vertical-align: middle; }
        .td-center { text-align: center; }
        .td-right { text-align: right; }
        .td-bold { font-weight: bold; }
        .zebra { background-color: #FAF8F5; }
        .total-cell { background-color: #F5EEEB; font-weight: bold; color: #4B151E; border: 1px solid #D9C3B0; padding: 10px 8px; font-size: 11pt; }
        .sig-title { font-weight: bold; font-size: 10.5pt; text-align: center; padding-top: 15px; }
        .sig-line { font-weight: bold; text-align: center; padding-top: 45px; }
      </style>
    </head>
    <body>
      <table>
        <tr>
          <td colspan="10" class="brand-title">1966 COFFEE - SPECIALTY COFFEE & EATERY</td>
        </tr>
        <tr>
          <td colspan="10" class="brand-sub">LAPORAN REKAPITULASI PENJUALAN & OMSET</td>
        </tr>
        <tr>
          <td colspan="10" class="brand-note">Dokumen Ekspor Resmi Sistem Point of Sale (POS) 1966 Coffee • Rekapitulasi Finansial Terpadu</td>
        </tr>
        <tr><td colspan="10" style="height:10px;"></td></tr>

        <tr>
          <td colspan="2" class="meta-label">Kategori Menu:</td>
          <td colspan="3" class="meta-val"><strong>${serviceLabel}</strong></td>
          <td colspan="2" class="meta-label">Total Transaksi:</td>
          <td colspan="3" class="meta-val"><strong>${matchingTrx.length} Pesanan</strong></td>
        </tr>
        <tr>
          <td colspan="2" class="meta-label">Periode Rekap:</td>
          <td colspan="3" class="meta-val"><strong>${periodLabel}</strong></td>
          <td colspan="2" class="meta-label">Total Omset:</td>
          <td colspan="3" class="meta-val" style="font-weight:bold; color:#4B151E;">Rp ${grandTotal.toLocaleString('id-ID')}</td>
        </tr>
        <tr>
          <td colspan="2" class="meta-label">Dicetak Pada:</td>
          <td colspan="3" class="meta-val">${exportTimestamp}</td>
          <td colspan="2" class="meta-label">Operator / Kasir:</td>
          <td colspan="3" class="meta-val">${printedBy}</td>
        </tr>
        <tr><td colspan="10" style="height:12px;"></td></tr>

        <tr>
          <td colspan="2" class="kpi-box" style="background-color:#FEF2F2; color:#991B1B;">
            TOTAL OMSET<br><span style="font-size:13pt; color:#4B151E;">Rp ${grandTotal.toLocaleString('id-ID')}</span>
          </td>
          <td colspan="3" class="kpi-box" style="background-color:#F0FDF4; color:#166534;">
            TOTAL TRANSAKSI<br><span style="font-size:13pt; color:#15803D;">${matchingTrx.length}</span> Trx (avg Rp ${atv.toLocaleString('id-ID')})
          </td>
          <td colspan="3" class="kpi-box" style="background-color:#EFF6FF; color:#1E40AF;">
            MINUMAN & KOPI<br><span style="font-size:13pt; color:#1D4ED8;">Rp ${totalMinumanOmset.toLocaleString('id-ID')}</span> (${totalMinumanQty} item)
          </td>
          <td colspan="2" class="kpi-box" style="background-color:#FFFBEB; color:#B45309;">
            MAKANAN & SNACK<br><span style="font-size:13pt; color:#B85D36;">Rp ${totalMakananOmset.toLocaleString('id-ID')}</span> (${totalMakananQty} item)
          </td>
        </tr>
        <tr><td colspan="10" style="height:14px;"></td></tr>

        <thead>
          <tr>
            <th class="th-col" style="width:40px;">No</th>
            <th class="th-col" style="width:140px;">ID Transaksi</th>
            <th class="th-col" style="width:100px;">Tanggal</th>
            <th class="th-col" style="width:80px;">Jam</th>
            <th class="th-col" style="width:100px;">Tipe Pesanan</th>
            <th class="th-col" style="width:110px;">No. Meja / Ref</th>
            <th class="th-col" style="width:140px;">Kategori Menu</th>
            <th class="th-col" style="width:320px;">Rincian Menu & Qty</th>
            <th class="th-col" style="width:100px;">Metode Bayar</th>
            <th class="th-col" style="width:140px;">Subtotal Omset (Rp)</th>
          </tr>
        </thead>
        <tbody>
          ${rows || '<tr><td colspan="10" class="td-cell td-center">Tidak ada transaksi pada filter periode ini.</td></tr>'}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="9" class="total-cell" style="text-align:right;">TOTAL KESELURUHAN OMSET:</td>
            <td class="total-cell" style="text-align:right;">Rp ${grandTotal.toLocaleString('id-ID')}</td>
          </tr>
        </tfoot>
      </table>

      <table>
        <tr><td colspan="10" style="height:25px;"></td></tr>
        <tr>
          <td colspan="4" class="sig-title">Dibuat Oleh:</td>
          <td colspan="2"></td>
          <td colspan="4" class="sig-title">Mengetahui / Disetujui:</td>
        </tr>
        <tr>
          <td colspan="4" class="sig-line">(${printedBy})<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">Kasir / Pelaksana Operasional</span></td>
          <td colspan="2"></td>
          <td colspan="4" class="sig-line">( Manager Operasional / Owner )<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">1966 Coffee Management</span></td>
        </tr>
      </table>
    </body>
    </html>
  `;

  const safeService = service.toLowerCase();
  const safeDate = now.toISOString().split('T')[0];
  const fileName = `Rekap_Omset_1966Coffee_${safeService}_${safeDate}.xls`;

  try {
    showToast('Menyimpan file rekap Excel ke memori lokal...', 'info');
    const result = await saveFileToLocalDevice(fileName, '\ufeff' + excelContent, 'application/vnd.ms-excel');
    document.getElementById('modal-export-report').classList.remove('show');
    showToast(result.message, 'success');
  } catch (err) {
    showToast('Gagal menyimpan file: ' + err.message, 'error');
  }
}

export function processExport() {
  const customStart = document.getElementById('export-date-start')?.value || '';
  const customEnd = document.getElementById('export-date-end')?.value || '';
  const matching = filterTransactionsForExport(state.exportSelectedService, state.exportSelectedPeriod, customStart, customEnd);
  const periodLabel = getPeriodLabel(state.exportSelectedPeriod, customStart, customEnd);

  if (matching.length === 0) {
    if (!confirm('Tidak ada data transaksi yang cocok dengan filter yang dipilih. Tetap lanjutkan cetak/ekspor?')) {
      return;
    }
  }

  if (state.exportSelectedFormat === 'PDF') {
    generatePdfReport(matching, state.exportSelectedService, periodLabel);
  } else {
    generateExcelReport(matching, state.exportSelectedService, periodLabel);
  }

}

let reportsExportBound = false;
export function initReportsExport() {
  if (reportsExportBound) return;
  reportsExportBound = true;
// Open Export Modal
const btnOpenExport = document.getElementById('btn-open-export-modal');
if (btnOpenExport) {
  btnOpenExport.addEventListener('click', openExportReportModal);
}

// Service Radio Cards in Export Modal
document.querySelectorAll('.service-options .export-radio-card').forEach(card => {
  card.addEventListener('click', (e) => {
    document.querySelectorAll('.service-options .export-radio-card').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.exportSelectedService = e.currentTarget.dataset.exportService;
    updateExportModalPreview();
  });
});

// Format Radio Cards in Export Modal
document.querySelectorAll('.format-options .export-radio-card').forEach(card => {
  card.addEventListener('click', (e) => {
    document.querySelectorAll('.format-options .export-radio-card').forEach(c => c.classList.remove('active'));
    e.currentTarget.classList.add('active');
    state.exportSelectedFormat = e.currentTarget.dataset.exportFormat;
    updateExportModalPreview();
  });
});

// Period Select in Export Modal
const exportPeriodSelect = document.getElementById('export-period-select');
if (exportPeriodSelect) {
  exportPeriodSelect.addEventListener('change', (e) => {
    state.exportSelectedPeriod = e.target.value;
    const customContainer = document.getElementById('export-custom-date-container');
    if (customContainer) {
      customContainer.style.display = state.exportSelectedPeriod === 'custom' ? 'grid' : 'none';
    }
    updateExportModalPreview();
  });
}

// Custom Date Inputs
document.getElementById('export-date-start')?.addEventListener('input', updateExportModalPreview);
document.getElementById('export-date-end')?.addEventListener('input', updateExportModalPreview);

// Process Export Button
document.getElementById('btn-process-export')?.addEventListener('click', processExport);

}
