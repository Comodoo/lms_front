import * as XLSX from 'xlsx';

/**
 * Inventory spreadsheet: the import template, reading an uploaded file, and the Excel export.
 * The export uses the same columns as the template, so an exported file can be uploaded again.
 * The server checks and previews every import; this only maps columns to fields.
 */

export const INVENTORY_LOCATIONS = ['Library', 'Administration', 'Skill Lab', 'Compound Lab'];

export interface InventoryColumn {
  key: string;
  header: string;
  required: boolean;
  note: string;
  example: string;
  aliases?: string[];
}

export const INVENTORY_COLUMNS: InventoryColumn[] = [
  { key: 'asset_tag', header: 'Asset Code', required: false, note: 'Leave empty to have one generated (ZMC-AST-0001...). Must be unique.', example: 'ZMC-FN-010', aliases: ['Asset Tag', 'Code', 'Tag'] },
  { key: 'name', header: 'Name', required: true, note: 'What the asset is, e.g. Office Chair.', example: 'Office Chair', aliases: ['Item', 'Asset', 'Item Name', 'Asset Name'] },
  { key: 'category', header: 'Category', required: true, note: 'e.g. Furniture, IT Equipment, Lab Equipment. A new category is created if it does not exist.', example: 'Furniture', aliases: ['Asset Category', 'Type'] },
  { key: 'location', header: 'Location', required: true, note: `One of: ${INVENTORY_LOCATIONS.join(', ')} (or another existing location).`, example: 'Administration', aliases: ['Place', 'Room'] },
  { key: 'quantity', header: 'Quantity', required: false, note: 'Whole number, 1 or more. Default 1.', example: '12', aliases: ['Qty', 'Number', 'Count'] },
  { key: 'unit', header: 'Unit', required: false, note: 'e.g. unit, piece, set. Default unit.', example: 'unit', aliases: ['UOM'] },
  { key: 'condition', header: 'Condition', required: false, note: 'new, good, fair, poor or damaged. Default good.', example: 'good', aliases: [] },
  { key: 'status', header: 'Status', required: false, note: 'available, assigned, under_repair, lost or disposed. Default available.', example: 'available', aliases: [] },
  { key: 'serial_number', header: 'Serial Number', required: false, note: '', example: '', aliases: ['Serial', 'S/N'] },
  { key: 'supplier_name', header: 'Supplier', required: false, note: '', example: '', aliases: ['Supplier Name', 'Vendor'] },
  { key: 'purchase_date', header: 'Purchase Date', required: false, note: 'YYYY-MM-DD', example: '2026-03-01', aliases: ['Date Purchased', 'Date'] },
  { key: 'purchase_cost', header: 'Purchase Cost', required: false, note: 'Cost of the whole line in TSH, numbers only.', example: '1500000', aliases: ['Cost', 'Price', 'Unit Cost'] },
  { key: 'description', header: 'Description', required: false, note: '', example: '', aliases: [] },
  { key: 'notes', header: 'Notes', required: false, note: '', example: '', aliases: ['Remarks'] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const HEADER_LOOKUP: Record<string, string> = {};
for (const c of INVENTORY_COLUMNS) {
  HEADER_LOOKUP[norm(c.key)] = c.key;
  HEADER_LOOKUP[norm(c.header)] = c.key;
  c.aliases?.forEach((a) => (HEADER_LOOKUP[norm(a)] = c.key));
}

export interface InventoryParsedFile {
  rows: Record<string, string>[];
  ignoredColumns: string[];
  missingRequiredColumns: string[];
}

export async function parseInventoryFile(file: File): Promise<InventoryParsedFile> {
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const sheetName = wb.SheetNames.find((n) => ['inventory', 'items', 'assets'].includes(n.toLowerCase())) ?? wb.SheetNames[0];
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

  return {
    rows,
    ignoredColumns: [...ignored],
    missingRequiredColumns: INVENTORY_COLUMNS.filter((c) => c.required && !seen.has(c.key)).map((c) => c.header),
  };
}

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadInventoryTemplate(format: 'xlsx' | 'csv') {
  const headers = INVENTORY_COLUMNS.map((c) => c.header);
  const example = INVENTORY_COLUMNS.map((c) => c.example);

  if (format === 'csv') {
    const csv = '\uFEFF' + XLSX.utils.sheet_to_csv(XLSX.utils.aoa_to_sheet([headers, example]));
    save(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'inventory_import_template.csv');
    return;
  }

  const wb = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet([headers, example]);
  sheet['!cols'] = INVENTORY_COLUMNS.map((c) => ({ wch: Math.max(c.header.length, c.example.length) + 4 }));
  XLSX.utils.book_append_sheet(wb, sheet, 'Inventory');

  const guide = XLSX.utils.aoa_to_sheet([
    ['Column', 'Required?', 'Notes'],
    ...INVENTORY_COLUMNS.map((c) => [c.header, c.required ? 'Yes' : 'No', c.note]),
    [],
    ['Locations: ' + INVENTORY_LOCATIONS.join(', ') + '.'],
    ['One row is one line of stock: Quantity says how many units there are. Each unit gets its own code (the asset code plus -001, -002...) on the Inventory page.'],
    ['Nothing is saved until you have previewed the file and pressed Save.'],
  ]);
  guide['!cols'] = [{ wch: 22 }, { wch: 12 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, guide, 'Instructions');
  XLSX.writeFile(wb, 'inventory_import_template.xlsx');
}

/** The codes of the individual units of one stock line: ZMC-FN-010-001 ... up to the quantity. */
export function unitCodes(assetTag: string, quantity: number): { no: number; code: string }[] {
  const width = Math.max(3, String(quantity).length);
  return Array.from({ length: Math.max(0, quantity) }, (_, i) => ({ no: i + 1, code: `${assetTag}-${String(i + 1).padStart(width, '0')}` }));
}

const money = (v: any) => (v === null || v === undefined || v === '' ? '' : Number(v));

/** Excel export: one sheet with the same rows as the table, one with every individual asset. */
export function exportInventoryExcel(items: any[]) {
  const wb = XLSX.utils.book_new();

  const lines = XLSX.utils.json_to_sheet(
    items.map((i) => ({
      'Asset Code': i.asset_tag,
      Name: i.name,
      Category: i.category?.name ?? '',
      Location: i.location?.name ?? '',
      Quantity: i.quantity,
      Unit: i.unit ?? '',
      Condition: i.condition ?? '',
      Status: i.status ?? '',
      'Serial Number': i.serial_number ?? '',
      Supplier: i.supplier_name ?? '',
      'Purchase Date': i.purchase_date ? String(i.purchase_date).slice(0, 10) : '',
      'Purchase Cost': money(i.purchase_cost),
      Description: i.description ?? '',
      Notes: i.notes ?? '',
    }))
  );
  lines['!cols'] = [18, 28, 18, 18, 10, 8, 10, 12, 16, 18, 14, 14, 24, 24].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, lines, 'Inventory');

  const units = XLSX.utils.json_to_sheet(
    items.flatMap((i) =>
      unitCodes(i.asset_tag, i.quantity).map((u) => ({
        Code: u.code,
        Name: i.name,
        Category: i.category?.name ?? '',
        Location: i.location?.name ?? '',
        'No.': u.no,
        Of: i.quantity,
        Condition: i.condition ?? '',
        Status: i.status ?? '',
      }))
    )
  );
  units['!cols'] = [22, 28, 18, 18, 6, 6, 10, 12].map((wch) => ({ wch }));
  XLSX.utils.book_append_sheet(wb, units, 'Individual Assets');

  XLSX.writeFile(wb, `inventory-${new Date().toISOString().slice(0, 10)}.xlsx`);
}
