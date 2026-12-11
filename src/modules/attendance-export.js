import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { RAYA_LOGO_DARK, RAYA_LOGO_BLACK } from '../../logo-data.js';
import { saveFileToLocalDevice } from '../../local-file-saver.js';
import { showToast, formatDurationMinutes } from '../core/utils.js';
import { state } from '../core/store.js';

// 7. Ekspor Laporan Absensi Profesional (Excel & PDF)
export async function exportAttendanceExcel(result) {
  const list = result.data;
  if (!list || list.length === 0) {
    showToast('Belum ada data absensi untuk diekspor pada filter ini!', 'warning');
    return;
  }

  const now = new Date();
  const exportDate = now.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

  const printedBy = state.currentUser ? `${state.currentUser.name} (${state.currentUser.role})` : 'Administrator POS';

  let html = `
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
  <!--[if gte mso 9]>
  <xml>
    <x:ExcelWorkbook>
      <x:ExcelWorksheets>
        <x:ExcelWorksheet>
          <x:Name>Rekap Absensi 1966 Coffee</x:Name>
          <x:WorksheetOptions>
            <x:DisplayGridlines/>
          </x:WorksheetOptions>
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
    .td-bold { font-weight: bold; }
    .zebra { background-color: #FAF8F5; }
    .pill-ontime { background-color: #DCFCE7; color: #15803D; font-weight: bold; text-align: center; }
    .pill-late { background-color: #FEE2E2; color: #B91C1C; font-weight: bold; text-align: center; }
    .sig-title { font-weight: bold; font-size: 10.5pt; text-align: center; padding-top: 15px; }
    .sig-line { font-weight: bold; text-align: center; padding-top: 45px; }
  </style>
</head>
<body>
  <table>
    <tr>
      <td colspan="11" class="brand-title">1966 COFFEE - SPECIALTY COFFEE & EATERY</td>
    </tr>
    <tr>
      <td colspan="11" class="brand-sub">LAPORAN REKAPITULASI & AUDIT KEHADIRAN KARYAWAN</td>
    </tr>
    <tr>
      <td colspan="11" class="brand-note">Dokumen Ekspor Resmi Sistem Point of Sale (POS) 1966 Coffee • Sifat Dokumen: Internal & Rahasia</td>
    </tr>
    <tr><td colspan="11" style="height:10px;"></td></tr>

    <tr>
      <td colspan="2" class="meta-label">Periode Laporan:</td>
      <td colspan="3" class="meta-val"><strong>${result.periodLabel}</strong></td>
      <td colspan="2" class="meta-label">Filter Karyawan:</td>
      <td colspan="4" class="meta-val"><strong>${result.userLabel}</strong></td>
    </tr>
    <tr>
      <td colspan="2" class="meta-label">Dicetak Pada:</td>
      <td colspan="3" class="meta-val">${exportDate}</td>
      <td colspan="2" class="meta-label">Operator / Kasir:</td>
      <td colspan="4" class="meta-val">${printedBy}</td>
    </tr>
    <tr><td colspan="11" style="height:12px;"></td></tr>

    <tr>
      <td colspan="2" class="kpi-box" style="background-color:#F1F5F9; color:#0F172A;">
        TOTAL KEHADIRAN<br><span style="font-size:13pt; color:#4B151E;">${result.total}</span> Catatan
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#F0FDF4; color:#166534;">
        TEPAT WAKTU<br><span style="font-size:13pt; color:#15803D;">${result.onTimeCount}</span> Sesi (${result.total > 0 ? Math.round((result.onTimeCount / result.total) * 100) : 0}%)
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#FEF2F2; color:#991B1B;">
        TERLAMBAT<br><span style="font-size:13pt; color:#B91C1C;">${result.lateCount}</span> Sesi (${result.total > 0 ? Math.round((result.lateCount / result.total) * 100) : 0}%)
      </td>
      <td colspan="3" class="kpi-box" style="background-color:#EFF6FF; color:#1E40AF;">
        TOTAL DURASI KERJA<br><span style="font-size:13pt; color:#1D4ED8;">${result.totalHoursAccum}</span> Jam
      </td>
    </tr>
    <tr><td colspan="11" style="height:14px;"></td></tr>

    <tr>
      <th class="th-col" style="width:40px;">No</th>
      <th class="th-col" style="width:160px;">Nama Karyawan</th>
      <th class="th-col" style="width:90px;">Role</th>
      <th class="th-col" style="width:110px;">Tanggal</th>
      <th class="th-col" style="width:150px;">Jadwal Shift</th>
      <th class="th-col" style="width:90px;">Jam Masuk</th>
      <th class="th-col" style="width:90px;">Jam Pulang</th>
      <th class="th-col" style="width:100px;">Durasi Kerja</th>
      <th class="th-col" style="width:140px;">Status Kehadiran</th>
      <th class="th-col" style="width:110px;">Keterlambatan</th>
      <th class="th-col" style="width:180px;">Catatan Tambahan</th>
    </tr>
  `;

  list.forEach((rec, idx) => {
    const isZebra = idx % 2 === 1 ? 'zebra' : '';
    const isClockedOut = Boolean(rec.clockOutTime);
    let statusClass = 'pill-ontime';
    let statusText = 'Tepat Waktu';

    if (rec.clockInStatus === 'LATE') {
      statusClass = 'pill-late';
      statusText = `Terlambat ${formatDurationMinutes(rec.lateMinutes || 0)}`;
    } else if (isClockedOut) {
      statusClass = 'pill-ontime';
      statusText = 'Tepat Waktu (Selesai)';
    }

    const lateText = rec.lateMinutes && rec.lateMinutes > 0 ? formatDurationMinutes(rec.lateMinutes) : '0 menit';
    const safeNotes = rec.notes ? rec.notes.replace(/</g, '&lt;').replace(/>/g, '&gt;') : '-';
    const roleText = rec.userRole === 'ADMIN' ? 'Administrator' : 'Kasir / Staf';

    html += `
    <tr class="${isZebra}">
      <td class="td-cell td-center">${idx + 1}</td>
      <td class="td-cell td-bold">${rec.userName || '-'}</td>
      <td class="td-cell td-center">${roleText}</td>
      <td class="td-cell td-center">${rec.date || '-'}</td>
      <td class="td-cell">${rec.shiftName || 'Shift Kafe'}</td>
      <td class="td-cell td-center td-bold">${rec.clockInTime || '-'}</td>
      <td class="td-cell td-center">${rec.clockOutTime || 'Sedang Bertugas'}</td>
      <td class="td-cell td-center">${rec.totalWorkDuration || '-'}</td>
      <td class="td-cell td-center ${statusClass}">${statusText}</td>
      <td class="td-cell td-center">${lateText}</td>
      <td class="td-cell">${safeNotes}</td>
    </tr>
    `;
  });

  html += `
    <tr><td colspan="11" style="height:25px;"></td></tr>
    <tr>
      <td colspan="4" class="sig-title">Dibuat Oleh:</td>
      <td colspan="3"></td>
      <td colspan="4" class="sig-title">Mengetahui / Disetujui:</td>
    </tr>
    <tr>
      <td colspan="4" class="sig-line">(${printedBy})<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">Kasir / Admin Operasional</span></td>
      <td colspan="3"></td>
      <td colspan="4" class="sig-line">( Manager Operasional / Owner )<br><span style="font-size:9pt; font-weight:normal; color:#786E6E;">1966 Coffee Management</span></td>
    </tr>
  </table>
</body>
</html>
  `;

  const filename = `Rekap_Absensi_1966Coffee_${new Date().toISOString().split('T')[0]}.xls`;
  await saveFileToLocalDevice(filename, '\ufeff' + html, 'application/vnd.ms-excel');
  showToast('Laporan Excel (.xls) berhasil diekspor dengan format rapi!', 'success');
}

export async function exportAttendancePDF(result) {
  const list = result.data;
  if (!list || list.length === 0) {
    showToast('Belum ada data absensi untuk dicetak pada filter ini!', 'warning');
    return;
  }

  try {
    showToast('Menyiapkan dokumen PDF Laporan Kehadiran...', 'info');

    // Menggunakan A4 Landscape agar seluruh 10 kolom laporan audit presensi muat lapang & rapi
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
        console.warn('Logo image render warning in attendance PDF:', imgErr);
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
    doc.text('LAPORAN REKAPITULASI & AUDIT KEHADIRAN KARYAWAN', titleLeft, 22);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 110, 110);
    doc.text('Specialty Coffee & Eatery • Sistem Presensi Digital & Verifikasi Terpadu', titleLeft, 27);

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
    doc.setFillColor(251, 248, 245); // Warm subtle
    doc.setDrawColor(232, 220, 209);
    doc.setLineWidth(0.2);
    doc.roundedRect(marginX, metaY, pageWidth - (marginX * 2), metaHeight, 1.5, 1.5, 'FD');

    const now = new Date();
    const exportTimestamp = now.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }) + ' ' + now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB';

    const printedBy = state.currentUser ? `${state.currentUser.name} (${state.currentUser.role})` : 'Administrator POS';

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(110, 98, 89);
    doc.text('PERIODE:', marginX + 4, metaY + 4.5);
    doc.text('FILTER STAF:', marginX + 75, metaY + 4.5);
    doc.text('DICETAK PADA:', marginX + 150, metaY + 4.5);
    doc.text('OPERATOR:', marginX + 215, metaY + 4.5);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(result.periodLabel, marginX + 4, metaY + 8.5);
    doc.text(result.userLabel, marginX + 75, metaY + 8.5);
    doc.text(exportTimestamp, marginX + 150, metaY + 8.5);
    doc.text(printedBy, marginX + 215, metaY + 8.5);

    // 3. KPI Executive Summary Cards
    const kpiY = 47;
    const kpiHeight = 12.5;
    const totalAvailWidth = pageWidth - (marginX * 2);
    const kpiGap = 4;
    const kpiWidth = (totalAvailWidth - (3 * kpiGap)) / 4;

    const pctOnTime = result.total > 0 ? Math.round((result.onTimeCount / result.total) * 100) : 0;
    const pctLate = result.total > 0 ? Math.round((result.lateCount / result.total) * 100) : 0;

    // Card 1: Total
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(marginX, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('TOTAL KEHADIRAN', marginX + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(75, 21, 30);
    doc.text(`${result.total} Catatan`, marginX + 4, kpiY + 9.5);

    // Card 2: On Time
    const kpi2X = marginX + kpiWidth + kpiGap;
    doc.setFillColor(240, 253, 244);
    doc.setDrawColor(187, 247, 208);
    doc.roundedRect(kpi2X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(22, 101, 52);
    doc.text('TEPAT WAKTU', kpi2X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(21, 128, 61);
    doc.text(`${result.onTimeCount} Sesi (${pctOnTime}%)`, kpi2X + 4, kpiY + 9.5);

    // Card 3: Late
    const kpi3X = kpi2X + kpiWidth + kpiGap;
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(254, 202, 202);
    doc.roundedRect(kpi3X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(153, 27, 27);
    doc.text('TERLAMBAT', kpi3X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(185, 28, 28);
    doc.text(`${result.lateCount} Sesi (${pctLate}%)`, kpi3X + 4, kpiY + 9.5);

    // Card 4: Hours
    const kpi4X = kpi3X + kpiWidth + kpiGap;
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(kpi4X, kpiY, kpiWidth, kpiHeight, 1.5, 1.5, 'FD');
    doc.setFontSize(7);
    doc.setTextColor(30, 64, 175);
    doc.text('TOTAL JAM KERJA', kpi4X + 4, kpiY + 4.5);
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(29, 78, 216);
    doc.text(`${result.totalHoursAccum} Jam Terakumulasi`, kpi4X + 4, kpiY + 9.5);

    // 4. Data Table (autoTable)
    const headers = [['No', 'Nama Karyawan', 'Role', 'Tanggal', 'Jadwal Shift', 'Masuk', 'Pulang', 'Durasi', 'Status Kehadiran', 'Catatan']];
    const rows = list.map((a, idx) => {
      let statusText = 'Tepat Waktu';
      if (a.clockInStatus === 'LATE') {
        statusText = `Terlambat ${formatDurationMinutes(a.lateMinutes || 0, true)}`;
      } else if (a.clockOutTime) {
        statusText = 'Tepat Waktu (Selesai)';
      } else {
        statusText = 'Tepat Waktu (Bertugas)';
      }

      return [
        idx + 1,
        a.userName || '-',
        a.userRole === 'ADMIN' ? 'Admin' : 'Kasir',
        a.date || '-',
        a.shiftName || 'Shift Kafe',
        a.clockInTime || '-',
        a.clockOutTime || 'Bertugas',
        a.totalWorkDuration || '-',
        statusText,
        a.notes || '-'
      ];
    });

    autoTable(doc, {
      head: headers,
      body: rows,
      startY: 62,
      margin: { left: marginX, right: marginX, bottom: 22 },
      headStyles: {
        fillColor: [75, 21, 30], // #4B151E Burgundy
        textColor: 255,
        fontSize: 8.5,
        fontStyle: 'bold',
        halign: 'center',
        cellPadding: 3
      },
      styles: {
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [36, 20, 22],
        lineColor: [232, 220, 209],
        lineWidth: 0.1,
        valign: 'middle'
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 40, fontStyle: 'bold' },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 24, halign: 'center' },
        4: { cellWidth: 38 },
        5: { cellWidth: 18, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 20, halign: 'center' },
        7: { cellWidth: 20, halign: 'center' },
        8: { cellWidth: 36, halign: 'center' },
        9: { cellWidth: 43 }
      },
      alternateRowStyles: {
        fillColor: [252, 250, 248]
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 8) {
          const val = String(data.cell.raw || '');
          if (val.includes('Terlambat')) {
            data.cell.styles.fillColor = [254, 242, 242];
            data.cell.styles.textColor = [185, 28, 28];
            data.cell.styles.fontStyle = 'bold';
          } else if (val.includes('Tepat Waktu')) {
            data.cell.styles.fillColor = [240, 253, 244];
            data.cell.styles.textColor = [21, 128, 61];
            data.cell.styles.fontStyle = 'bold';
          }
        }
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
          'Dokumen Rekapitulasi & Audit Kehadiran Resmi 1966 Coffee • Sifat: Dokumen Internal & Rahasia',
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

    // 5. Verification & Signature Block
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
    doc.text('Kasir / Admin Operasional', sigCol1X, finalY + 4);
    doc.text('Manager Operasional / Owner', sigCol2X, finalY + 4);

    doc.setDrawColor(180, 180, 180);
    doc.line(sigCol1X, finalY + 18, sigCol1X + 45, finalY + 18);
    doc.line(sigCol2X, finalY + 18, sigCol2X + 50, finalY + 18);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(36, 20, 22);
    doc.text(`( ${printedBy} )`, sigCol1X, finalY + 22);
    doc.text('( 1966 Coffee Management )', sigCol2X, finalY + 22);

    const pdfDataUri = doc.output('datauristring');
    const pdfBase64 = pdfDataUri.split(',')[1];
    const filename = `Laporan_Absensi_1966Coffee_${new Date().toISOString().split('T')[0]}.pdf`;
    await saveFileToLocalDevice(filename, pdfBase64, 'application/pdf', true);
    showToast('Laporan PDF Kehadiran berhasil dibuat & diunduh!', 'success');
  } catch (err) {
    console.error('Gagal cetak PDF absensi:', err);
    showToast('Gagal mencetak PDF absensi.', 'error');
  }
}
