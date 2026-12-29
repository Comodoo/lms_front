import * as XLSX from 'xlsx';

/**
 * Exam results spreadsheet: the upload template and reading an uploaded file.
 * The server checks and previews every upload; this only maps columns to fields.
 */

export const RESULT_COLUMNS: { key: string; header: string; aliases?: string[] }[] = [
  { key: 'registration_number', header: 'Registration Number', aliases: ['Reg No', 'Reg Number', 'Registration No', 'Student Number'] },
  { key: 'student', header: 'Student Name', aliases: ['Name', 'Full Name'] },
  { key: 'program', header: 'Program', aliases: ['Programme'] },
  { key: 'year', header: 'Year', aliases: ['Student Year', 'Year of Study'] },
  { key: 'course_code', header: 'Course Code', aliases: ['Code', 'Module Code'] },
  { key: 'course', header: 'Course Name', aliases: ['Course', 'Module'] },
  { key: 'academic_year', header: 'Academic Year', aliases: ['Session'] },
  { key: 'semester', header: 'Semester', aliases: ['Sem'] },
  { key: 'cat1', header: 'CAT 1', aliases: ['CAT1', 'CA1'] },
  { key: 'cat2', header: 'CAT 2', aliases: ['CAT2', 'CA2'] },
  { key: 'assignment', header: 'Assignment', aliases: ['Assign'] },
  { key: 'final_exam', header: 'Final Exam', aliases: ['Exam', 'Final', 'Final Exam Score'] },
  { key: 'remarks', header: 'Remarks', aliases: ['Comment', 'Notes'] },
];

// Columns sent to the server; the others are only there to help the person filling the sheet.
const SENT = new Set(['registration_number', 'course_code', 'academic_year', 'semester', 'cat1', 'cat2', 'assignment', 'final_exam', 'remarks']);

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const LOOKUP: Record<string, string> = {};
for (const c of RESULT_COLUMNS) {
  LOOKUP[norm(c.key)] = c.key;
  LOOKUP[norm(c.header)] = c.key;
  c.aliases?.forEach((a) => (LOOKUP[norm(a)] = c.key));
}

export interface ResultsParsedFile {
  rows: Record<string, string>[];
  ignoredColumns: string[];
  missingRequiredColumns: string[];
}

export async function parseResultsFile(file: File): Promise<ResultsParsedFile> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const sheetName = wb.SheetNames.find((n) => ['results', 'marks', 'scores'].includes(n.toLowerCase())) ?? wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) throw new Error('The file has no sheets.');

  const raw = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '', raw: false });
  const ignored = new Set<string>();
  const found = new Set<string>();
  const rows: Record<string, string>[] = [];

  for (const r of raw) {
    const row: Record<string, string> = {};
    for (const [header, value] of Object.entries(r)) {
      const key = LOOKUP[norm(header)];
      if (!key || !SENT.has(key)) {
        if (!key) ignored.add(header);
        continue;
      }
      found.add(key);
      row[key] = String(value ?? '').trim();
    }
    if (Object.values(row).some((v) => v !== '')) rows.push(row);
  }

  const missing = [
    ['registration_number', 'Registration Number'],
    ['course_code', 'Course Code'],
    ['final_exam', 'Final Exam'],
  ].filter(([k]) => rows.length > 0 && !found.has(k)).map(([, label]) => label);

  return { rows, ignoredColumns: [...ignored].filter((h) => !h.startsWith('__EMPTY')), missingRequiredColumns: missing };
}

/** Builds the template: one line per student and course, ready for the scores to be typed in. */
export function downloadResultsTemplate(
  lines: Record<string, any>[],
  defaults: { academic_year?: string; semester?: string },
  format: 'xlsx' | 'csv' = 'xlsx'
) {
  const header = RESULT_COLUMNS.map((c) => c.header);
  const body = (lines.length ? lines : [{ registration_number: 'ZMC/CMT/2026/001', student: 'Example Student', course_code: 'CMT101', course: 'Example Course' }]).map((l) =>
    RESULT_COLUMNS.map((c) => {
      if (c.key === 'academic_year') return defaults.academic_year ?? '';
      if (c.key === 'semester') return defaults.semester || l.semester || '';
      return l[c.key] ?? '';
    })
  );

  const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
  ws['!cols'] = RESULT_COLUMNS.map((c) => ({ wch: Math.max(c.header.length + 2, c.key === 'student' || c.key === 'course' || c.key === 'program' ? 26 : 14) }));

  if (format === 'csv') {
    const blob = new Blob([XLSX.utils.sheet_to_csv(ws)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'results-upload-template.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    return;
  }

  const notes = XLSX.utils.aoa_to_sheet([
    ['How to fill this sheet'],
    ['Registration Number and Course Code identify the student and the course. Do not change them.'],
    ['Academic Year e.g. 2026/2027 and Semester (1 or 2) say which term the marks belong to.'],
    ['Scores are 0 to 100. Final Exam is required; CAT 1, CAT 2 and Assignment may be left empty.'],
    ['Total = CAT 1 x 10% + CAT 2 x 10% + Assignment x 10% + Final Exam x 70%. The system calculates total and grade.'],
    ['Student Name, Program, Year and Course Name are only there to help you and are ignored on upload.'],
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Results');
  XLSX.utils.book_append_sheet(wb, notes, 'Instructions');
  XLSX.writeFile(wb, 'results-upload-template.xlsx');
}
