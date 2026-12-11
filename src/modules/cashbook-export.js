import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { lucide } from '../icons.js';
import { RAYA_LOGO_DARK, RAYA_LOGO_BLACK } from '../../logo-data.js';
import { saveFileToLocalDevice } from '../../local-file-saver.js';
import { formatRp, formatSignedRp, escHtml, showToast } from '../core/utils.js';
import { state } from '../core/store.js';
import { CASHBOOK_DENOM_LIST, getCashbookCalculation } from './cashbook-calc.js';

export function getCashbookDraftData(isoDate = state.activeCashbookDate, shiftId = state.activeCashbookShift) {
  const cb = getCashbookCalculation(isoDate, shiftId);
  const divLabel = c => (c === 'CUCI' || c === 'MAKANAN') ? 'Dapur / Resto' : ((c === 'UMUM' || c === 'OPERASIONAL') ? 'Operasional' : 'Kafe (F&B)');
  const jam = ts => ts ? new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-';
  const items = [...cb.shoppingItems, ...cb.pendingReimbItems];
  const diff = cb.denomDiff;
  const diffBase = diff === 0 ? 'Cocok (Selisih Rp 0)' : (diff > 0 ? `Lebih ${formatRp(diff)}` : `Kurang ${formatRp(-diff)}`);
  const diffLabel = (diff !== 0 && cb.diffReason) ? `${diffBase} — Alasan: ${cb.diffReason}` : diffBase;
  const closedInfo = cb.isSaved && cb.closedAt
    ? `${cb.shiftLabel} • Terkunci (${jam(cb.closedAt)} WIB)`
    : (cb.isSaved ? `${cb.shiftLabel} • Terkunci` : `${cb.shiftLabel} • Belum Dikunci`);
  const denomRows = cb.isDirectPhysical
    ? [['Input Total Langsung (Tanpa Rincian Pecahan)', '-', formatRp(cb.denomTotal)]]
    : [
        ...CASHBOOK_DENOM_LIST.map(d => {
          const q = Number(cb.denoms?.[d]) || 0;
          return [formatRp(d), String(q), formatRp(d * q)];
        }),
        ['Uang Koin / Receh', '-', formatRp(cb.koinAmount || 0)]
      ];
  return {
    cb,
    diffLabel,
    docNo: 'KAS-' + isoDate.replace(/-/g, '') + (cb.shiftId && cb.shiftId !== 'SUMMARY' ? '-' + cb.shiftId : ''),
    cashier: cb.closedBy || (state.currentUser ? state.currentUser.name : 'Kasir 1966'),
    status: closedInfo,
    kpis: [
      [cb.shiftId === 'SHIFT_2' ? 'Sisa Modal dari Shift 1' : 'Modal Awal', formatRp(cb.modalAwal)],
      ['Belanja Kas Laci', '-' + formatRp(cb.belanjaHarian)],
      ['Total Fisik Laci', formatRp(cb.denomTotal)],
      ['Target Sistem Laci', formatSignedRp(cb.totalTunai)]
    ],
    recon: [
      ...(cb.titipanOmsetS1 > 0 ? [['(+) Titipan Omset Tunai Shift 1 di Laci', formatRp(cb.titipanOmsetS1)]] : []),
      ['Total Penjualan POS', formatRp(cb.pendapatan)],
      ['(-) QRIS & Transfer', '-' + formatRp(cb.online)],
      ['(=) Omset Tunai Masuk Laci', formatSignedRp(cb.omsetTunai)],
      ['(+/-) Sisa Modal Shift', formatSignedRp(cb.sisaModal)],
      ['Target Uang Tunai di Laci', formatSignedRp(cb.totalTunai)],
      ['Setor ke Owner (Brankas)', formatRp(cb.saveAmount)],
      [cb.shiftId === 'SHIFT_1' && !cb.closeAsFullDay ? 'Serah Terima ke Shift 2' : 'Modal Tinggal di Laci (Besok)', formatRp(cb.modalEsok)]
    ],
    denom: denomRows,
    denomFoot: [['Total Fisik Dihitung', '', formatRp(cb.denomTotal)], ['Selisih Fisik vs Sistem', '', diffLabel]],
    expenses: items.map((e, i) => {
      const pending = e.fundSource === 'KARYAWAN' && e.reimbursementStatus === 'PENDING';
      const sumber = e.fundSource === 'KARYAWAN' ? `Talangan ${e.employeeName || ''}${pending ? ' (Belum Diganti)' : ' (Lunas)'}` : 'Kas Laci Tunai';
      return [String(i + 1), jam(e.timestamp), divLabel(e.category), e.desc, sumber, (pending ? '' : '-') + formatRp(e.amount)];
    })
  };
}

const CB_DRAFT_HEADS = {
  recon: ['Rekonsiliasi Saldo Sistem', 'Nominal'],
  denom: ['Pecahan', 'Lembar', 'Subtotal'],
  expenses: ['No', 'Jam', 'Divisi', 'Keterangan', 'Sumber Dana', 'Nominal']
};

export function cbDraftTable(head, rows, foot = []) {
  const tr = (cells, tag) => `<tr>${cells.map(c => `<${tag}>${escHtml(c)}</${tag}>`).join('')}</tr>`;
  const body = rows.length ? rows.map(r => tr(r, 'td')).join('') : `<tr><td colspan="${head.length}" class="cb-draft-empty">Tidak ada data</td></tr>`;
  return `<table class="cb-draft-table"><thead>${tr(head, 'th')}</thead><tbody>${body}</tbody>${foot.length ? `<tfoot>${foot.map(f => tr(f, 'td')).join('')}</tfoot>` : ''}</table>`;
}

export function openCashbookDraftModal(isoDate = state.activeCashbookDate) {
  const d = getCashbookDraftData(isoDate);
  document.getElementById('cb-draft-body').innerHTML = `
    <div class="cb-draft-meta">
      <span>No. Dokumen <strong>${d.docNo}</strong></span>
      <span>Tanggal <strong>${escHtml(d.cb.friendlyDate)}</strong></span>
      <span>Petugas <strong>${escHtml(d.cashier)}</strong></span>
      <span>Status <strong>${escHtml(d.status)}</strong></span>
      <span class="cb-draft-pill ${d.cb.denomDiff === 0 ? 'ok' : 'warn'}">${escHtml(d.diffLabel)}</span>
    </div>
    <div class="cb-draft-kpis">
      ${d.kpis.map(([l, v]) => `<div class="cb-draft-kpi"><span>${l}</span><strong>${v}</strong></div>`).join('')}
    </div>
    <div class="cb-draft-cols">
      <section><h4>A. Rekonsiliasi &amp; Alokasi</h4>${cbDraftTable(CB_DRAFT_HEADS.recon, d.recon)}</section>
      <section><h4>B. Audit Pecahan Uang Fisik</h4>${cbDraftTable(CB_DRAFT_HEADS.denom, d.denom, d.denomFoot)}</section>
    </div>
    <section><h4>C. Rincian Pengeluaran Kas Laci (${d.expenses.length})</h4>${cbDraftTable(CB_DRAFT_HEADS.expenses, d.expenses)}</section>
  `;
  document.getElementById('modal-cashbook-draft').classList.add('show');
  lucide.createIcons();
};

export async function exportCashbookPDF(isoDate = state.activeCashbookDate) {
  try {
    const d = getCashbookDraftData(isoDate);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    const M = 14;
    if (RAYA_LOGO_BLACK) {
      try { doc.addImage(RAYA_LOGO_BLACK, 'PNG', M, 10, 20, 15); } catch (e) {}
    }
    const tx = RAYA_LOGO_BLACK ? M + 24 : M;
    doc.setFont('helvetica', 'bold').setFontSize(15).setTextColor(75, 21, 30).text('1966 COFFEE', tx, 16);
    doc.setFontSize(10).setTextColor(36, 20, 22).text('LEMBAR AUDIT & REKAP KAS LACI HARIAN', tx, 22);
    doc.setDrawColor(75, 21, 30).setLineWidth(0.6).line(M, 28, W - M, 28);

    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(90, 80, 80);
    doc.text(`No: ${d.docNo}   |   ${d.cb.friendlyDate}   |   Kasir: ${d.cashier}   |   ${d.status}`, M, 34);
    doc.text(`Status Fisik: ${d.diffLabel}`, M, 39);

    const kpiW = (W - M * 2 - 9) / 4;
    d.kpis.forEach(([l, v], i) => {
      const x = M + i * (kpiW + 3);
      doc.setFillColor(250, 246, 240).setDrawColor(232, 220, 209).roundedRect(x, 43, kpiW, 14, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'normal').setFontSize(7).setTextColor(110, 98, 89).text(l.toUpperCase(), x + 3, 48);
      doc.setFont('helvetica', 'bold').setFontSize(10).setTextColor(75, 21, 30).text(v, x + 3, 54);
    });

    const style = {
      theme: 'grid',
      headStyles: { fillColor: [75, 21, 30], textColor: 255, fontSize: 8.5 },
      footStyles: { fillColor: [245, 238, 235], textColor: [75, 21, 30], fontStyle: 'bold' },
      styles: { fontSize: 8.5, lineColor: [232, 220, 209], lineWidth: 0.1 },
      margin: { left: M, right: M }
    };
    const half = (W - M * 2 - 6) / 2;
    autoTable(doc, { ...style, startY: 62, head: [CB_DRAFT_HEADS.recon], body: d.recon, tableWidth: half, columnStyles: { 1: { halign: 'right' } } });
    const reconEnd = doc.lastAutoTable.finalY;
    autoTable(doc, {
      ...style, startY: 62, margin: { left: M + half + 6, right: M }, tableWidth: half,
      head: [CB_DRAFT_HEADS.denom], body: d.denom,
      foot: d.denomFoot,
      columnStyles: { 1: { halign: 'center' }, 2: { halign: 'right' } }
    });
    const y = Math.max(reconEnd, doc.lastAutoTable.finalY) + 8;
    doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(36, 20, 22).text(`Rincian Pengeluaran Kas Laci (${d.expenses.length})`, M, y);
    autoTable(doc, {
      ...style, startY: y + 3, head: [CB_DRAFT_HEADS.expenses],
      body: d.expenses.length ? d.expenses : [['-', '-', '-', 'Tidak ada pengeluaran', '-', 'Rp 0']],
      columnStyles: { 0: { halign: 'center', cellWidth: 9 }, 1: { cellWidth: 14 }, 5: { halign: 'right' } }
    });

    let sy = doc.lastAutoTable.finalY + 14;
    if (sy > 260) { doc.addPage(); sy = 24; }
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(90, 80, 80);
    doc.text('Kasir / Pelaksana,', M + 6, sy);
    doc.text('Owner / Manager,', W - M - 50, sy);
    doc.setDrawColor(170).line(M + 6, sy + 18, M + 56, sy + 18).line(W - M - 50, sy + 18, W - M, sy + 18);
    doc.setFont('helvetica', 'bold').setTextColor(36, 20, 22).text(`( ${d.cashier} )`, M + 6, sy + 23);

    const base64 = doc.output('datauristring').split(',')[1];
    const result = await saveFileToLocalDevice(`Laporan_KasLaci_1966Coffee_${isoDate}.pdf`, base64, 'application/pdf', true);
    showToast(result.message, 'success');
  } catch (err) {
    console.error(err);
    showToast('Gagal membuat PDF: ' + err.message, 'error');
  }
};

export async function exportCashbookExcel(isoDate = state.activeCashbookDate) {
  const d = getCashbookDraftData(isoDate);
  const section = (title, html) => `<h3>${title}</h3>${html}<br>`;
  const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8">
    <style>
      body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#241416}
      h2{color:#4B151E;margin:0} h3{color:#B85D36;font-size:11pt}
      table{border-collapse:collapse} th{background:#4B151E;color:#fff;border:1px solid #330D14;padding:6px 10px}
      td{border:1px solid #D9C3B0;padding:5px 10px} tfoot td{background:#F5EEEB;font-weight:bold;color:#4B151E}
    </style></head><body>
    <h2>1966 COFFEE - LEMBAR AUDIT &amp; REKAP KAS LACI HARIAN</h2>
    <p>No: <b>${d.docNo}</b> | ${escHtml(d.cb.friendlyDate)} | Kasir: <b>${escHtml(d.cashier)}</b> | ${escHtml(d.status)} | Status Fisik: <b>${escHtml(d.diffLabel)}</b></p>
    ${section('Ringkasan', cbDraftTable(['Indikator', 'Nominal'], d.kpis))}
    ${section('A. Rekonsiliasi &amp; Alokasi', cbDraftTable(CB_DRAFT_HEADS.recon, d.recon))}
    ${section('B. Audit Pecahan Uang Fisik', cbDraftTable(CB_DRAFT_HEADS.denom, d.denom, d.denomFoot))}
    ${section(`C. Rincian Pengeluaran Kas Laci (${d.expenses.length})`, cbDraftTable(CB_DRAFT_HEADS.expenses, d.expenses))}
    </body></html>`;
  try {
    const result = await saveFileToLocalDevice(`Laporan_KasLaci_1966Coffee_${isoDate}.xls`, '\ufeff' + html, 'application/vnd.ms-excel');
    showToast(result.message, 'success');
  } catch (err) {
    showToast('Gagal menyimpan Excel: ' + err.message, 'error');
  }
};
