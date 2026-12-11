import { fetchAllVisits } from './queries';
import { signPhotos } from './supabase';
import { fmtDate, fmtTime, fmtDateTimeSec, istDateKey } from './format';
import { visitTypeLabel, STATUSES } from './constants';

const COLUMNS = [
  ['Visit ID', 'visit_code', 18], ['Employee ID', 'employee_id', 12], ['Salesperson Name', 'salesperson_name', 22],
  ['Centre Name', 'centre_name', 28], ['Doctor Name', 'doctor_name', 20], ['City', 'city', 14], ['State', 'state', 16],
  ['Visit Type', 'visit_type_label', 16], ['Date', 'date', 13], ['Time', 'time', 10], ['Latitude', 'latitude', 12],
  ['Longitude', 'longitude', 12], ['GPS Accuracy (m)', 'gps_accuracy', 10], ['Google Maps Link', 'maps_link', 40],
  ['Photo URL', 'photo_url', 50], ['Verification Status', 'status_label', 16], ['Remarks', 'remarks', 40],
  ['Purpose', 'purpose', 24], ['Contact Person', 'contact_person', 18], ['Captured Address', 'address', 50],
  ['Automated Flags', 'flags_text', 60], ['Manager Note', 'review_note', 30], ['Server Submission Time', 'submitted_full', 26],
];

async function prepareRows(filters) {
  const visits = await fetchAllVisits(filters, '*');
  // Photo links stay valid for 7 days (photos are private; links are signed).
  const urls = await signPhotos(visits.map((v) => v.photo_path), 7 * 24 * 3600);
  return visits.map((v) => ({
    ...v,
    visit_type_label: visitTypeLabel(v.visit_type),
    date: fmtDate(v.submitted_at),
    time: fmtTime(v.submitted_at),
    photo_url: urls[v.photo_path] || '',
    status_label: STATUSES[v.status]?.label || v.status,
    flags_text: (v.flags || []).map((f) => `[${f.severity}] ${f.message}`).join(' | '),
    submitted_full: fmtDateTimeSec(v.submitted_at),
  }));
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function exportExcel(filters) {
  const rows = await prepareRows(filters);
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Speechgears';

  const ws = wb.addWorksheet('Visits', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = COLUMNS.map(([header, key, width]) => ({ header, key, width }));
  rows.forEach((r) => {
    const row = ws.addRow(r);
    if (r.maps_link) row.getCell('maps_link').value = { text: r.maps_link, hyperlink: r.maps_link };
    if (r.photo_url) row.getCell('photo_url').value = { text: 'Open photo', hyperlink: r.photo_url };
  });
  const head = ws.getRow(1);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF10274D' } };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  const statusCol = COLUMNS.findIndex((c) => c[1] === 'status_label') + 1;
  const fills = { Verified: 'FFD1FAE5', 'Needs Review': 'FFFEF3C7', Suspicious: 'FFFEE2E2', Rejected: 'FFE2E8F0' };
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const c = row.getCell(statusCol);
    if (fills[c.value]) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fills[c.value] } };
  });

  // Date-wise summary
  const sum = wb.addWorksheet('Daily Summary', { views: [{ state: 'frozen', ySplit: 1 }] });
  sum.columns = [
    { header: 'Date', key: 'date', width: 14 }, { header: 'Employee ID', key: 'emp', width: 12 },
    { header: 'Salesperson', key: 'name', width: 24 }, { header: 'Total Visits', key: 'total', width: 12 },
    { header: 'New Centres', key: 'new_centre', width: 12 }, { header: 'Existing Centres', key: 'existing_centre', width: 14 },
    { header: 'Doctor Visits', key: 'doctor_visit', width: 12 }, { header: 'Hospital Visits', key: 'hospital_visit', width: 13 },
    { header: 'Follow-ups', key: 'follow_up', width: 11 }, { header: 'Verified', key: 'verified', width: 10 },
    { header: 'Needs Review', key: 'needs_review', width: 13 }, { header: 'Suspicious', key: 'suspicious', width: 11 },
    { header: 'Rejected', key: 'rejected', width: 10 },
  ];
  const groups = new Map();
  rows.forEach((r) => {
    const k = `${istDateKey(r.submitted_at)}|${r.user_id}`;
    if (!groups.has(k)) groups.set(k, { date: istDateKey(r.submitted_at), emp: r.employee_id, name: r.salesperson_name, total: 0 });
    const g = groups.get(k);
    g.total++; g[r.visit_type] = (g[r.visit_type] || 0) + 1; g[r.status] = (g[r.status] || 0) + 1;
  });
  [...groups.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name.localeCompare(b.name)))
    .forEach((g) => sum.addRow(g));
  sum.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sum.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F8A83' } };

  const buf = await wb.xlsx.writeBuffer();
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `Speechgears_Visits_${istDateKey()}.xlsx`);
  return rows.length;
}

export async function exportCsv(filters) {
  const rows = await prepareRows(filters);
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [COLUMNS.map((c) => c[0]).join(',')];
  rows.forEach((r) => lines.push(COLUMNS.map((c) => esc(r[c[1]])).join(',')));
  download(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }), `Speechgears_Visits_${istDateKey()}.csv`);
  return rows.length;
}
