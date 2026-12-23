import * as XLSX from 'xlsx';

/**
 * Staff list import: template, headers and file reading. The server does the real
 * checking (and previews it with a dry run), so this only maps spreadsheet columns
 * to fields. English and the Swahili headings of the staff list both work.
 */

export interface HrImportColumn {
  key: string;
  header: string;
  required: boolean;
  note: string;
  example: string;
  aliases?: string[];
}

export const HR_IMPORT_COLUMNS: HrImportColumn[] = [
  { key: 'employee_number', header: 'Employee Number', required: false, note: 'Leave empty to have one generated (ZMC-EMP-0001...). Must be unique.', example: '', aliases: ['Employee No', 'Staff Number', 'S/N Number'] },
  { key: 'full_name', header: 'Full Name', required: true, note: 'e.g. "Dr. SAID MOHAMMED HEMED". Titles (Mr., Dr.) are removed; Dr. is kept as a qualification. CAPITALS are tidied.', example: 'Mr. Hassan Wekesa Salim', aliases: ['Jina Kamili', 'Name', 'Staff Name', 'Employee Name'] },
  { key: 'position_title', header: 'Position', required: true, note: 'Job title.', example: 'Tutor', aliases: ['Cheo/Nafasi', 'Cheo', 'Nafasi', 'Position Title', 'Job Title', 'Designation'] },
  { key: 'unit', header: 'Department / Unit', required: false, note: 'Section the person works in, e.g. Clinical Medicine, Pharmacy, VTA/VETA.', example: 'Clinical Medicine', aliases: ['Idara/Kitengo', 'Idara', 'Kitengo', 'Department', 'Unit', 'Section'] },
  { key: 'employment_type', header: 'Employment Type', required: false, note: 'Full Time, Part Time, Permanent, Contract, Visiting, Intern or Other.', example: 'Part Time', aliases: ['Aina ya Ajira', 'Type', 'Contract Type'] },
  { key: 'phone', header: 'Phone', required: false, note: '', example: '0777000000', aliases: ['Namba ya Simu', 'Simu', 'Mobile', 'Phone Number'] },
  { key: 'lecturer_accreditation', header: 'Lecturer (NACTVET/VETA)', required: false, note: 'NACTVET, VETA, Both or None. If left empty, tutors in Pharmacy / Clinical Medicine are marked NACTVET and tutors in a VETA unit are marked VETA.', example: 'NACTVET', aliases: ['Lecturer', 'NACTVET/VETA', 'Accreditation'] },
  { key: 'date_of_employment', header: 'Date of Employment', required: false, note: 'YYYY-MM-DD', example: '2024-09-01', aliases: ['Date Employed', 'Hire Date', 'Start Date'] },
  { key: 'qualification_summary', header: 'Qualification', required: false, note: 'e.g. Diploma in Clinical Medicine', example: '', aliases: ['Qualifications', 'Education'] },
  { key: 'emergency_contact_name', header: 'Emergency Contact Name', required: false, note: '', example: '', aliases: ['Next of Kin'] },
  { key: 'emergency_contact_phone', header: 'Emergency Contact Phone', required: false, note: '', example: '', aliases: ['Next of Kin Phone'] },
  { key: 'employment_status', header: 'Status', required: false, note: 'active (default), on_leave, suspended, resigned, terminated or retired.', example: 'active', aliases: ['Employment Status'] },
  { key: 'notes', header: 'Notes', required: false, note: '', example: '', aliases: ['Remarks'] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADER_LOOKUP: Record<string, string> = { firstname: 'first_name', lastname: 'last_name', surname: 'last_name' };
for (const c of HR_IMPORT_COLUMNS) {
  HEADER_LOOKUP[norm(c.key)] = c.key;
  HEADER_LOOKUP[norm(c.header)] = c.key;
  c.aliases?.forEach((a) => (HEADER_LOOKUP[norm(a)] = c.key));
}

export interface HrParsedFile {
  rows: Record<string, string>[];
  ignoredColumns: string[];
  missingRequiredColumns: string[];
}

export async function parseHrFile(file: File): Promise<HrParsedFile> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames.find((n) => ['staff', 'employees'].includes(n.toLowerCase())) ?? wb.SheetNames[0];
  const sheet = wb.Sheets[sheetName];
  if (!sheet) throw new Error('The file has no sheets.');

  const raw = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' });
  const ignored = new Set<string>();
  const seen = new Set<string>();
  const rows: Record<string, string>[] = [];

  raw.forEach((record, index) => {
    const row: Record<string, string> = {};
    for (const [header, value] of Object.entries(record)) {
      const key = HEADER_LOOKUP[norm(header)];
      if (!key) {
        if (header.trim() && !header.startsWith('__EMPTY')) ignored.add(header);
        continue;
      }
      seen.add(key);
      row[key] = String(value ?? '').trim();
    }
    if (Object.values(row).every((v) => v === '')) return;
    rows.push({ _row: String(index + 2), ...row });
  });

  const hasName = seen.has('full_name') || seen.has('first_name');
  return {
    rows,
    ignoredColumns: [...ignored],
    missingRequiredColumns: [!hasName && 'Full Name', !seen.has('position_title') && 'Position'].filter(Boolean) as string[],
  };
}

export function downloadHrTemplate(format: 'xlsx' | 'csv') {
  const headers = HR_IMPORT_COLUMNS.map((c) => c.header);
  const example = HR_IMPORT_COLUMNS.map((c) => c.example);

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet([headers, example]));
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'staff_import_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }

  const wb = XLSX.utils.book_new();
  const staff = XLSX.utils.aoa_to_sheet([headers, example]);
  staff['!cols'] = HR_IMPORT_COLUMNS.map((c) => ({ wch: Math.max(c.header.length, c.example.length) + 4 }));
  XLSX.utils.book_append_sheet(wb, staff, 'Staff');

  const guide = XLSX.utils.aoa_to_sheet([
    ['Column', 'Required?', 'Notes'],
    ...HR_IMPORT_COLUMNS.map((c) => [c.header, c.required ? 'Yes' : 'No', c.note]),
    [],
    ['Only Full Name and Position are needed. Everything else can stay empty and be filled in later on the HR page.'],
    ['The staff list headings (Jina Kamili, Cheo/Nafasi, Idara/Kitengo, Aina ya Ajira, Namba ya Simu) are understood as they are.'],
    ['Someone who is already in HR (same name and phone) is skipped, so uploading the same file twice is safe.'],
  ]);
  guide['!cols'] = [{ wch: 28 }, { wch: 12 }, { wch: 90 }];
  XLSX.utils.book_append_sheet(wb, guide, 'Instructions');
  XLSX.writeFile(wb, 'staff_import_template.xlsx');
}
