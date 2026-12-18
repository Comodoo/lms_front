'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { apiClient, type BulkImportResult } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import {
  checkRow,
  downloadTemplate,
  parseImportFile,
  type ImportRow,
  type ParsedImport,
  type ProgramRef,
} from '@/lib/registration-import';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

export default function BulkImportPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  const [programs, setPrograms] = useState<ProgramRef[]>([]);
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ParsedImport | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<BulkImportResult | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiClient
      .getPrograms()
      .then((data: any) =>
        setPrograms((Array.isArray(data) ? data : data?.data ?? []).map((p: any) => ({ id: p.id, name: p.name, code: p.code })))
      )
      .catch(() => setPrograms([]));
  }, [isAuthenticated]);

  const checked = useMemo(
    () => (parsed ? parsed.rows.map((row) => ({ row, ...checkRow(row, programs) })) : []),
    [parsed, programs]
  );
  const ready = checked.filter((c) => c.missing.length === 0).length;

  const handleFile = async (file: File | undefined) => {
    setError('');
    setResult(null);
    setParsed(null);
    if (!file) return;
    setFileName(file.name);
    try {
      const data = await parseImportFile(file);
      if (data.rows.length === 0) {
        setError('No student rows were found. Make sure you used the template and filled in at least one row.');
        return;
      }
      if (data.rows.length > 1000) {
        setError(`This file has ${data.rows.length} rows. Please import at most 1000 at a time.`);
        return;
      }
      setParsed(data);
    } catch (e: any) {
      setError(e?.message || 'The file could not be read. Use the CSV or Excel template.');
    }
  };

  const handleSave = async () => {
    if (!parsed) return;
    setSaving(true);
    setError('');
    try {
      setResult(await apiClient.bulkImportRegistrations(parsed.rows as unknown as Record<string, unknown>[]));
      setParsed(null);
    } catch (e: any) {
      setError(e?.message || 'Import failed. Nothing was saved.');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return null;
  if (!isAuthenticated) {
    return <p className="p-8 text-muted-foreground">Please log in to import students.</p>;
  }

  return (
    <div className="container mx-auto py-8 px-4 max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold mb-2">Bulk Student Import</h1>
          <p className="text-muted-foreground">
            Import students from a spreadsheet. They are saved as drafts, so you can review, complete and register them afterwards.
          </p>
        </div>
        <Button variant="outline" onClick={() => router.push('/admin/registrations')}>
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Download the template</CardTitle>
          <CardDescription>
            Fill it in and upload it below. Columns you have no data for can stay empty; they are saved empty and you complete them
            one by one later. To register a student you need at least first name, last name, email and program.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button variant="outline" onClick={() => downloadTemplate('xlsx', programs)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Excel template (.xlsx)
          </Button>
          <Button variant="outline" onClick={() => downloadTemplate('csv', programs)}>
            <FileText className="mr-2 h-4 w-4" />
            CSV template
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Upload your file</CardTitle>
          <CardDescription>Accepts .xlsx, .xls and .csv, up to 1000 students per file.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            <Upload className="h-4 w-4 text-muted-foreground" />
            <Input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="max-w-md"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
          </div>
          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Cannot import</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {parsed && (
        <Card>
          <CardHeader>
            <CardTitle>3. Preview and save as drafts</CardTitle>
            <CardDescription>
              {parsed.rows.length} student(s) found: <strong>{ready}</strong> ready to register,{' '}
              <strong>{parsed.rows.length - ready}</strong> need more information. All will be saved as drafts. Nothing is registered yet.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {parsed.unmatchedRequiredColumns.length > 0 && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Columns not found</AlertTitle>
                <AlertDescription>
                  The file has no {parsed.unmatchedRequiredColumns.join(', ')} column. Those values will be empty for every student.
                </AlertDescription>
              </Alert>
            )}
            {parsed.ignoredColumns.length > 0 && (
              <p className="text-sm text-muted-foreground">Ignored columns: {parsed.ignoredColumns.join(', ')}</p>
            )}

            <div className="max-h-[420px] overflow-auto rounded-md border">
              <Table>
                <TableHeader className="sticky top-0 bg-background">
                  <TableRow>
                    <TableHead className="w-16">Row</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Email</TableHead>
                    <TableHead>Program</TableHead>
                    <TableHead>Reg. No.</TableHead>
                    <TableHead>Exam No.</TableHead>
                    <TableHead>Check</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checked.map(({ row, missing, warnings }) => (
                    <PreviewRow key={row._row} row={row} missing={missing} warnings={warnings} />
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setParsed(null); setFileName(''); }} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? 'Saving...' : `Save ${parsed.rows.length} as drafts`}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {result && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-600" />
              {result.created} student(s) saved as drafts
            </CardTitle>
            <CardDescription>Next: review them, fill in anything missing, then select and register.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.skipped.length > 0 && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>{result.skipped.length} row(s) were skipped</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-5">
                    {result.skipped.map((s) => (
                      <li key={s.row}>Row {s.row}: {s.reason}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
            <Button onClick={() => router.push('/admin/registrations?status=draft')}>Review drafts</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PreviewRow({ row, missing, warnings }: { row: ImportRow; missing: string[]; warnings: string[] }) {
  const v = (k: string) => String(row[k] ?? '') || '—';
  return (
    <TableRow>
      <TableCell className="text-muted-foreground">{row._row}</TableCell>
      <TableCell>{[row.first_name, row.last_name].filter(Boolean).join(' ') || '—'}</TableCell>
      <TableCell>{v('email')}</TableCell>
      <TableCell>{v('program')}</TableCell>
      <TableCell>{v('registration_number')}</TableCell>
      <TableCell>{v('college_exam_number')}</TableCell>
      <TableCell className="space-y-1">
        {missing.length === 0 ? (
          <Badge variant="default">Ready</Badge>
        ) : (
          <Badge variant="secondary">Missing: {missing.join(', ')}</Badge>
        )}
        {warnings.map((w) => (
          <div key={w} className="text-xs text-amber-600">{w}</div>
        ))}
      </TableCell>
    </TableRow>
  );
}
