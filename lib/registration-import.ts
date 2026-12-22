import * as XLSX from 'xlsx';

/**
 * Bulk-import template, parsing and row checks.
 * The server re-validates everything; this exists so the admin sees problems
 * before saving and so the template and the parser can never drift apart.
 */

export interface ImportColumn {
  key: string;
  header: string;
  required: boolean; // needed to REGISTER the student (never needed to import)
  note: string;
  example: string;
  aliases?: string[];
}

export const IMPORT_COLUMNS: ImportColumn[] = [
  { key: 'first_name', header: 'First Name', required: true, note: 'Given name', example: 'Jane' },
  { key: 'last_name', header: 'Last Name', required: true, note: 'Family name', example: 'Doe' },
  { key: 'email', header: 'Email', required: true, note: 'Becomes the student login. Must be unique.', example: 'jane.doe@example.com' },
  { key: 'program', header: 'Program', required: true, note: 'Program code or exact program name (see the Programs list)', example: 'CS101' },
  { key: 'registration_number', header: 'Registration Number', required: false, note: 'The student\'s existing number (e.g. NACTE). Kept as is. Leave empty to have one generated when registered. Must be unique.', example: 'NS1234/0001/2026', aliases: ['NACTE Reg No', 'NACTE Registration Number', 'Reg No', 'Registration No'] },
  { key: 'college_exam_number', header: 'College Exam Number', required: false, note: 'The college\'s own examination number', example: 'PST4MEIIZANMETRO/2026/1', aliases: ['College Exam No', 'Exam Number', 'Exam No'] },
  { key: 'phone', header: 'Phone', required: false, note: 'Include country code', example: '+255712345678' },
  { key: 'gender', header: 'Gender', required: false, note: 'male, female or other', example: 'female' },
  { key: 'date_of_birth', header: 'Date of Birth', required: false, note: 'YYYY-MM-DD', example: '2004-05-21' },
  { key: 'national_id', header: 'National ID', required: false, note: 'ID, passport or certificate number', example: '19990101123456789' },
  { key: 'national_id_type', header: 'ID Type', required: false, note: 'national_id, passport or birth_certificate', example: 'national_id', aliases: ['National ID Type'] },
  { key: 'address', header: 'Address', required: false, note: '', example: '12 Main Street' },
  { key: 'city', header: 'City', required: false, note: '', example: 'Dar es Salaam' },
  { key: 'country', header: 'Country', required: false, note: '', example: 'Tanzania' },
  { key: 'intake', header: 'Intake', required: false, note: 'Which intake the student joined, e.g. September 2026 or March 2026. A program can have more than one intake.', example: 'September 2026' },
  { key: 'current_year', header: 'Current Year', required: false, note: 'Year of study the student is in now: 1, 2, 3... Leave empty for Year 1.', example: '1', aliases: ['Year', 'Year of Study', 'Level'] },
  { key: 'current_semester', header: 'Current Semester', required: false, note: 'Semester the student is in now: 1 or 2 (or I / II). Leave empty for Semester 1.', example: '1', aliases: ['Semester', 'Sem'] },
  { key: 'study_mode', header: 'Study Mode', required: false, note: 'full_time, part_time or distance_learning', example: 'full_time' },
  { key: 'guardian_name', header: 'Guardian Name', required: false, note: '', example: 'John Doe' },
  { key: 'guardian_phone', header: 'Guardian Phone', required: false, note: '', example: '+255712345679' },
  { key: 'guardian_email', header: 'Guardian Email', required: false, note: '', example: 'john.doe@example.com' },
  { key: 'guardian_relationship', header: 'Guardian Relationship', required: false, note: 'e.g. Father, Mother, Uncle', example: 'Father' },
  { key: 'guardian_address', header: 'Guardian Address', required: false, note: '', example: '12 Main Street' },
];

/** Column → key lookup that ignores case, spaces and punctuation. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADER_LOOKUP: Record<string, string> = {};
for (const c of IMPORT_COLUMNS) {
  HEADER_LOOKUP[norm(c.key)] = c.key;
  HEADER_LOOKUP[norm(c.header)] = c.key;
  c.aliases?.forEach((a) => (HEADER_LOOKUP[norm(a)] = c.key));
}
Object.assign(HEADER_LOOKUP, {
  firstname: 'first_name', givenname: 'first_name',
  lastname: 'last_name', surname: 'last_name', familyname: 'last_name',
  dob: 'date_of_birth', birthdate: 'date_of_birth',
  mobile: 'phone', phonenumber: 'phone',
  programme: 'program', course: 'program', programcode: 'program', programname: 'program',
  nationalidtype: 'national_id_type', idtype: 'national_id_type',
  nida: 'national_id', idnumber: 'national_id',
});

/** The template's sample row uses @example.com; rows like it are never imported. */
const isExampleRow = (row: Record<string, string>) => /@example\.com$/i.test(row.email ?? '');

export interface ProgramRef { id: string | number; name: string; code?: string }

export function downloadTemplate(format: 'csv' | 'xlsx', programs: ProgramRef[] = []) {
  const headers = IMPORT_COLUMNS.map((c) => c.header);
  const example = IMPORT_COLUMNS.map((c) => c.example);

  if (format === 'csv') {
    const ws = XLSX.utils.aoa_to_sheet([headers, example]);
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(ws); // BOM so Excel reads UTF-8
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'student_import_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const wb = XLSX.utils.book_new();
  const students = XLSX.utils.aoa_to_sheet([headers, example]);
  students['!cols'] = IMPORT_COLUMNS.map((c) => ({ wch: Math.max(c.header.length, c.example.length) + 4 }));
  XLSX.utils.book_append_sheet(wb, students, 'Students');

  const guide = XLSX.utils.aoa_to_sheet([
    ['Column', 'Needed to register?', 'Notes'],
    ...IMPORT_COLUMNS.map((c) => [c.header, c.required ? 'Yes' : 'No', c.note]),
    [],
    ['Leave any cell empty if you do not have the information. It is saved as empty and you can fill it in later.'],
    ['Row 2 of the Students sheet is an example (email ending @example.com) and is ignored. Delete it or overwrite it.'],
    [],
    ['Programs: code', 'Programs: name'],
    ...programs.map((p) => [p.code ?? '', p.name]),
  ]);
  guide['!cols'] = [{ wch: 28 }, { wch: 22 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, guide, 'Instructions');

  XLSX.writeFile(wb, 'student_import_template.xlsx');
}

export interface ImportRow {
  _row: number;
  [key: string]: string | number;
}

export interface ParsedImport {
  rows: ImportRow[];
  ignoredColumns: string[];
  unmatchedRequiredColumns: string[];
}

export async function parseImportFile(file: File): Promise<ParsedImport> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames.find((n) => n.toLowerCase() === 'students') ?? wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) throw new Error('The file has no sheets.');

  const raw = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });

  const ignored = new Set<string>();
  const seenKeys = new Set<string>();
  const rows: ImportRow[] = [];

  raw.forEach((record, index) => {
    const row: Record<string, string> = {};
    for (const [header, value] of Object.entries(record)) {
      const key = HEADER_LOOKUP[norm(header)];
      if (!key) {
        if (header.trim() && !header.startsWith('__EMPTY')) ignored.add(header);
        continue;
      }
      seenKeys.add(key);
      row[key] = String(value ?? '').trim();
    }

    if (Object.values(row).every((v) => v === '') || isExampleRow(row)) return;
    rows.push({ _row: index + 2, ...row });
  });

  return {
    rows,
    ignoredColumns: [...ignored],
    unmatchedRequiredColumns: IMPORT_COLUMNS.filter((c) => c.required && !seenKeys.has(c.key)).map((c) => c.header),
  };
}

export interface RowCheck {
  missing: string[]; // needed to register, but empty
  warnings: string[]; // present but unusable (will be saved empty)
}

const GENDERS = ['male', 'female', 'other', 'm', 'f'];

export function checkRow(row: ImportRow, programs: ProgramRef[]): RowCheck {
  const val = (k: string) => String(row[k] ?? '').trim();
  const missing: string[] = [];
  const warnings: string[] = [];

  if (!val('first_name')) missing.push('First name');
  if (!val('last_name')) missing.push('Last name');

  if (!val('email')) {
    // No email is fine when there is a registration number: the login is generated from it.
    if (!val('registration_number')) missing.push('Email or registration number');
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email'))) {
    missing.push('Email');
    warnings.push(`Email "${val('email')}" is not valid`);
  }

  const program = val('program');
  if (!program) missing.push('Program');
  else if (!programs.some((p) => [p.code, p.name].some((x) => x && x.toLowerCase() === program.toLowerCase()))) {
    missing.push('Program');
    warnings.push(`Program "${program}" was not found`);
  }

  if (val('gender') && !GENDERS.includes(val('gender').toLowerCase())) warnings.push(`Gender "${val('gender')}" not recognised`);
  if (val('date_of_birth') && Number.isNaN(Date.parse(val('date_of_birth')))) warnings.push(`Date of birth "${val('date_of_birth')}" not recognised`);

  return { missing, warnings };
}
