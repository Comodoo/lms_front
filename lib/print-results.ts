import * as XLSX from 'xlsx';

// Result sheet (broadsheet) for printing: one row per student, a score and grade per module,
// then sit status, grading key, module performance summary, overall pass/fail and signatures.
// The same HTML is used for the on-screen preview and for printing, so they always match.

export interface SheetCourse { id: number; code: string; name: string }
export interface SheetCell { score: number; grade: string }
export interface SheetRow {
  sn: number;
  name: string;
  registration_number: string | null;
  exam_number: string | null;
  gender: string | null;
  scores: Record<string, SheetCell | null>;
}
export interface SheetModule {
  id: number; code: string; name: string; sit: number;
  A: number; B: number; C: number; D: number; F: number;
  pass: number; pass_pct: number; fail: number; fail_pct: number;
}
export interface ResultSheet {
  meta: {
    program: string; department: string | null; intake: string | null; year: number | null;
    semester: string | null; academic_year: string | null; component: string; include: string;
  };
  courses: SheetCourse[];
  rows: SheetRow[];
  modules: SheetModule[];
  sit_status: { male: number; female: number; unknown?: number; total: number };
  overall: { pass_pct: number; fail_pct: number };
  hidden_unpublished?: number;
}

export const COMPONENT_LABELS: Record<string, string> = {
  total: 'OVERALL ASSESSMENT',
  cat1: 'CONTINUOUS ASSESSMENT 1',
  cat2: 'CONTINUOUS ASSESSMENT 2',
  assignment: 'ASSIGNMENT',
  final: 'FINAL EXAMINATION',
};

const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

export function sheetTitle(meta: ResultSheet['meta']) {
  const sem = meta.semester === '1' ? 'SEMESTER I' : meta.semester === '2' ? 'SEMESTER II' : '';
  const parts = [COMPONENT_LABELS[meta.component] ?? 'RESULTS'];
  if (sem) parts.push(sem);
  let title = `${parts.join(' - ')} EXAMINATION RESULTS`;
  if (meta.academic_year) title += ` ${meta.academic_year}`;
  const extra = [meta.year ? `YEAR ${meta.year}` : '', meta.intake ? meta.intake.toUpperCase() : ''].filter(Boolean).join(', ');
  return extra ? `${title} (${extra})` : title;
}

const STYLES = `
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 8px; font-size: 9px; }
  .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .head img { height: 58px; width: 58px; object-fit: contain; }
  .head .mid { text-align: center; flex: 1; }
  .head h1 { margin: 0; font-size: 20px; letter-spacing: .5px; }
  .head h2 { margin: 2px 0; font-size: 12px; }
  .head h3 { margin: 2px 0 0; font-size: 11px; text-decoration: underline; }
  .head .draft { color: #b91c1c; font-size: 10px; font-weight: bold; margin-top: 2px; }
  table { border-collapse: collapse; width: 100%; }
  th, td { border: 1px solid #000; padding: 2px 3px; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  .main th { background: #e5e7eb; font-size: 8px; text-transform: uppercase; text-align: center; }
  .main td.n { text-align: center; }
  .main td.name { white-space: nowrap; text-transform: uppercase; }
  .main td.s { text-align: center; width: 34px; }
  .main td.g { text-align: center; width: 22px; font-weight: bold; }
  .main td.f { color: #b91c1c; }
  .foot { display: flex; gap: 14px; margin-top: 10px; page-break-inside: avoid; align-items: flex-start; }
  .foot table th { background: #e5e7eb; font-size: 8px; text-align: center; }
  .foot td { text-align: center; }
  .foot td.l { text-align: left; }
  .left { width: 200px; display: flex; flex-direction: column; gap: 10px; }
  .right { flex: 1; }
  .overall { display: inline-block; margin-top: 8px; float: right; width: 190px; }
  .overall td, .overall th { font-weight: bold; text-align: center; font-size: 10px; }
  .sign { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 26px; page-break-inside: avoid; }
  .sign div { width: 32%; text-align: center; font-weight: bold; font-size: 10px; }
  .sign .line { border-top: 1px dotted #000; margin-bottom: 3px; height: 34px; }
  .sign .stamp { border: 1px dashed #777; height: 70px; width: 70px; margin: 0 auto 4px; border-radius: 50%; color: #999; font-weight: normal; font-size: 8px; display: flex; align-items: center; justify-content: center; }
  .printed { margin-top: 8px; font-size: 8px; color: #555; }
  .sheet { page-break-after: always; }
  .sheet:last-child { page-break-after: auto; }
`;

/** One program's sheet (header, table, summary, signatures). */
function sheetSection(sheet: ResultSheet, logo: string): string {
  const { meta, courses, rows, modules } = sheet;

  const headCols = courses
    .map((c) => `<th colspan="2" title="${esc(c.code)}">${esc(c.name)}<br><span style="font-weight:normal">${esc(c.code)}</span></th>`)
    .join('');

  const body = rows
    .map((r) => {
      const cells = courses
        .map((c) => {
          const cell = r.scores[String(c.id)];
          if (!cell) return '<td class="s"></td><td class="g"></td>';
          return `<td class="s ${cell.grade === 'F' ? 'f' : ''}">${cell.score.toFixed(1)}</td><td class="g ${cell.grade === 'F' ? 'f' : ''}">${cell.grade}</td>`;
        })
        .join('');
      return `<tr><td class="n">${r.sn}</td><td class="name">${esc(r.name)}</td><td class="n">${esc(r.registration_number)}</td><td class="n">${esc(r.exam_number)}</td>${cells}</tr>`;
    })
    .join('');

  const modRows = modules
    .map(
      (m) => `<tr><td class="l">${esc(m.code)}</td><td class="l">${esc(m.name)}</td><td>${m.sit}</td><td>${m.A}</td><td>${m.B}</td><td>${m.C}</td><td>${m.D}</td><td>${m.F}</td><td>${m.pass}</td><td>${m.pass_pct.toFixed(1)}</td><td>${m.fail}</td><td>${m.fail_pct.toFixed(1)}</td></tr>`
    )
    .join('');

  const heading = [meta.program, meta.department && meta.department !== meta.program ? meta.department : ''].filter(Boolean);

  return `
    <div class="head">
      <img src="${logo}" alt="">
      <div class="mid">
        <h1>ZANZIBAR METROPOLITAN COLLEGE</h1>
        <h2>${esc(heading[0]?.toUpperCase() ?? '')}</h2>
        <h3>${esc(sheetTitle(meta))}</h3>
        ${meta.include === 'all' ? '<div class="draft">INCLUDES RESULTS NOT YET PUBLISHED</div>' : ''}
      </div>
      <img src="${logo}" alt="">
    </div>

    <table class="main">
      <thead>
        <tr><th rowspan="2">SN</th><th rowspan="2">Candidate's Name</th><th rowspan="2">NACTVET Reg No</th><th rowspan="2">Examination No</th>${headCols}</tr>
        <tr>${courses.map(() => '<th>Score</th><th>Grd</th>').join('')}</tr>
      </thead>
      <tbody>${body || `<tr><td colspan="${4 + courses.length * 2}" style="text-align:center;padding:14px">No students or results match these filters.</td></tr>`}</tbody>
    </table>

    <div class="foot">
      <div class="left">
        <table>
          <thead><tr><th colspan="2">SIT STATUS</th></tr></thead>
          <tbody>
            <tr><td class="l">MALE</td><td>${sheet.sit_status.male}</td></tr>
            <tr><td class="l">FEMALE</td><td>${sheet.sit_status.female}</td></tr>
            ${sheet.sit_status.unknown ? `<tr><td class="l">NOT RECORDED</td><td>${sheet.sit_status.unknown}</td></tr>` : ''}
            <tr><td class="l"><b>TOTAL</b></td><td><b>${sheet.sit_status.total}</b></td></tr>
          </tbody>
        </table>
        <table>
          <thead><tr><th colspan="2">KEY TO GRADE</th></tr></thead>
          <tbody>
            <tr><td>80 - 100</td><td>A</td></tr>
            <tr><td>65 - 79</td><td>B</td></tr>
            <tr><td>50 - 64</td><td>C</td></tr>
            <tr><td>40 - 49</td><td>D</td></tr>
            <tr><td>0 - 39</td><td>F</td></tr>
          </tbody>
        </table>
      </div>
      <div class="right">
        <table>
          <thead>
            <tr><th colspan="12">MODULE PERFORMANCE SUMMARY</th></tr>
            <tr><th rowspan="2">MODULE CODE</th><th rowspan="2">MODULE NAME</th><th rowspan="2">TOTAL SIT</th><th colspan="5">GRADE</th><th colspan="2">PASS</th><th colspan="2">FAIL</th></tr>
            <tr><th>A</th><th>B</th><th>C</th><th>D</th><th>F</th><th>No.</th><th>%</th><th>No.</th><th>%</th></tr>
          </thead>
          <tbody>${modRows}</tbody>
        </table>
        <table class="overall">
          <thead><tr><th colspan="2">OVERALL PERFORMANCE</th></tr><tr><th>PASS %</th><th>FAIL %</th></tr></thead>
          <tbody><tr><td>${sheet.overall.pass_pct.toFixed(1)}</td><td>${sheet.overall.fail_pct.toFixed(1)}</td></tr></tbody>
        </table>
      </div>
    </div>

    <div class="sign">
      <div><div class="line"></div>Examination Officer</div>
      <div><div class="stamp">Official stamp</div></div>
      <div><div class="line"></div>Deputy Principal Academic</div>
    </div>
    <div class="printed">Printed on ${esc(new Date().toLocaleString())}</div>
  `;
}

/** All sheets in one document, each program starting on a new page. */
export function buildResultSheetHtml(sheets: ResultSheet[], logo: string): string {
  const title = sheets[0] ? sheetTitle(sheets[0].meta) : 'Results';
  const body = sheets.map((sh) => `<section class="sheet">${sheetSection(sh, logo)}</section>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${STYLES}</style></head><body>${body || '<p style="padding:20px">No programs match these filters.</p>'}</body></html>`;
}

/** Prints an already built sheet from a hidden frame. */
export function printResultSheetHtml(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const run = () => {
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1500);
  };
  const pending = Array.from(doc.images).filter((img) => !img.complete);
  if (pending.length === 0) {
    setTimeout(run, 300);
  } else {
    let left = pending.length;
    const done = () => { if (--left === 0) setTimeout(run, 300); };
    pending.forEach((img) => { img.onload = done; img.onerror = done; });
  }
}

export function exportResultSheetExcel(sheets: ResultSheet[]) {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  const name = (base: string, suffix = '') => {
    let n = (base.replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31 - suffix.length).trim() || 'Sheet') + suffix;
    let k = 2;
    while (used.has(n.toLowerCase())) n = `${n.slice(0, 28)} ${k++}`;
    used.add(n.toLowerCase());
    return n;
  };

  for (const sheet of sheets) {
    const { courses, rows, modules } = sheet;
    const header = ['SN', "Candidate's Name", 'NACTVET Reg No', 'Examination No', 'Gender', ...courses.flatMap((c) => [`${c.code} ${c.name}`, 'Grade'])];
    const data = rows.map((r) => [
      r.sn, r.name, r.registration_number ?? '', r.exam_number ?? '', r.gender ?? '',
      ...courses.flatMap((c) => {
        const cell = r.scores[String(c.id)];
        return cell ? [cell.score, cell.grade] : ['', ''];
      }),
    ]);
    const summary = [
      ['Module Code', 'Module Name', 'Total Sit', 'A', 'B', 'C', 'D', 'F', 'Pass No.', 'Pass %', 'Fail No.', 'Fail %'],
      ...modules.map((m) => [m.code, m.name, m.sit, m.A, m.B, m.C, m.D, m.F, m.pass, m.pass_pct, m.fail, m.fail_pct]),
      [],
      ['Overall pass %', sheet.overall.pass_pct, 'Overall fail %', sheet.overall.fail_pct],
      ['Male', sheet.sit_status.male, 'Female', sheet.sit_status.female, 'Not recorded', sheet.sit_status.unknown ?? 0, 'Total', sheet.sit_status.total],
    ];

    const ws = XLSX.utils.aoa_to_sheet([[sheetTitle(sheet.meta)], [sheet.meta.program], [], header, ...data]);
    ws['!cols'] = [{ wch: 5 }, { wch: 32 }, { wch: 20 }, { wch: 26 }, { wch: 8 }, ...courses.flatMap(() => [{ wch: 14 }, { wch: 7 }])];
    XLSX.utils.book_append_sheet(wb, ws, name(sheet.meta.program));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summary), name(sheet.meta.program, ' summary'));
  }

  XLSX.writeFile(wb, sheets.length === 1 ? `results-${sheets[0].meta.program.replace(/[^a-z0-9]+/gi, '-')}.xlsx` : 'results-all-programs.xlsx');
}
