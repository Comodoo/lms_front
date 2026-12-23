'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePagination, usePagination } from '@/components/shared/table-pagination';
import { hrApi, type HrImportResult } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { downloadHrTemplate, parseHrFile, type HrParsedFile } from '@/lib/hr-import';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

const LECTURER: Record<string, string> = { none: '—', nactvet: 'NACTVET', veta: 'VETA', both: 'NACTVET + VETA' };

export default function HrImportPage() {
  const router = useRouter();
  const { can } = useAuth();

  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<HrParsedFile | null>(null);
  const [preview, setPreview] = useState<HrImportResult | null>(null);
  const [result, setResult] = useState<HrImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const pagination = usePagination(preview?.rows ?? [], [preview]);

  const reset = () => {
    setParsed(null);
    setPreview(null);
    setFileName('');
  };

  const handleFile = async (file: File | undefined) => {
    setError('');
    setResult(null);
    reset();
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    try {
      const data = await parseHrFile(file);
      if (data.rows.length === 0) {
        setError('No staff rows were found. Use the template and fill in at least one row.');
        return;
      }
      if (data.rows.length > 1000) {
        setError(`This file has ${data.rows.length} rows. Please import at most 1000 at a time.`);
        return;
      }
      // The server decides what would happen, so the preview is exactly what will be saved.
      const res = await hrApi.bulkImport(data.rows, true);
      if (res.error || !res.data) {
        setError(res.error || 'Could not check the file.');
        return;
      }
      setParsed(data);
      setPreview(res.data);
    } catch (e: any) {
      setError(e?.message || 'The file could not be read. Use the Excel or CSV template.');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async () => {
    if (!parsed) return;
    setBusy(true);
    setError('');
    const res = await hrApi.bulkImport(parsed.rows, false);
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error || 'Import failed. Nothing was saved.');
      return;
    }
    setResult(res.data);
    reset();
  };

  if (!can('hr', 'create')) {
    return <p className="p-8 text-muted-foreground">You need the hr.create permission to import staff.</p>;
  }

  const skipped = preview?.rows.filter((r) => r.status === 'skipped') ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Bulk Staff Import</h1>
          <p className="text-muted-foreground">Add many staff to HR at once from a spreadsheet, such as the staff list.</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/operations/hr')}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to HR
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Download the template</CardTitle>
          <CardDescription>
            Only Full Name and Position are needed. Everything else can stay empty and be completed later. The staff-list
            headings (Jina Kamili, Cheo/Nafasi, Idara/Kitengo, Aina ya Ajira, Namba ya Simu) are understood as they are.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button variant="outline" onClick={() => downloadHrTemplate('xlsx')}>
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel template (.xlsx)
          </Button>
          <Button variant="outline" onClick={() => downloadHrTemplate('csv')}>
            <FileText className="mr-2 h-4 w-4" /> CSV template
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Upload your file</CardTitle>
          <CardDescription>Accepts .xlsx, .xls and .csv, up to 1000 staff per file.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center gap-3">
            <Upload className="h-4 w-4 text-muted-foreground" />
            <Input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="max-w-md"
              disabled={busy}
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

      {parsed && preview && (
        <Card>
          <CardHeader>
            <CardTitle>3. Preview and save</CardTitle>
            <CardDescription>
              <strong>{preview.created}</strong> new staff will be added
              {preview.skipped > 0 && (
                <>
                  , <strong>{preview.skipped}</strong> will be skipped
                </>
              )}
              . Nothing is saved until you press Save.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {parsed.missingRequiredColumns.length > 0 && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Columns not found</AlertTitle>
                <AlertDescription>
                  The file has no {parsed.missingRequiredColumns.join(' or ')} column, so those values will be missing.
                </AlertDescription>
              </Alert>
            )}
            {parsed.ignoredColumns.length > 0 && (
              <p className="text-sm text-muted-foreground">Ignored columns: {parsed.ignoredColumns.join(', ')}</p>
            )}

            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Row</TableHead>
                    <TableHead>Name</TableHead>
                    <TableHead>Position</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Phone</TableHead>
                    <TableHead>Lecturer</TableHead>
                    <TableHead>Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagination.pageItems.map((r) => (
                    <TableRow key={r.row}>
                      <TableCell className="text-muted-foreground">{r.row}</TableCell>
                      <TableCell className="font-medium">
                        {r.name || '—'}
                        {r.qualification_summary && <div className="text-xs font-normal text-muted-foreground">{r.qualification_summary}</div>}
                      </TableCell>
                      <TableCell>{r.position_title || '—'}</TableCell>
                      <TableCell>{r.unit || '—'}</TableCell>
                      <TableCell className="capitalize">{r.employment_type?.replace(/_/g, ' ') || '—'}</TableCell>
                      <TableCell>{r.phone || '—'}</TableCell>
                      <TableCell>
                        {LECTURER[r.lecturer_accreditation ?? 'none']}
                        {r.lecturer_inferred && <div className="text-xs text-amber-600">from position and unit</div>}
                      </TableCell>
                      <TableCell>
                        {r.status === 'new' ? (
                          <Badge>New</Badge>
                        ) : (
                          <div>
                            <Badge variant="secondary">Skipped</Badge>
                            <div className="mt-1 text-xs text-amber-600">{r.reason}</div>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <TablePagination
                page={pagination.page}
                pageSize={pagination.pageSize}
                totalPages={pagination.totalPages}
                start={pagination.start}
                total={preview.rows.length}
                onPageChange={pagination.setPage}
                onPageSizeChange={pagination.setPageSize}
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              {skipped.length > 0 && <span className="mr-auto text-sm text-muted-foreground">Skipped rows are left out; fix them in the file and upload again if needed.</span>}
              <Button variant="outline" onClick={reset} disabled={busy}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={busy || preview.created === 0}>
                {busy ? 'Saving…' : `Save ${preview.created} staff`}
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
              {result.created} staff added to HR
            </CardTitle>
            <CardDescription>
              {result.skipped > 0 ? `${result.skipped} row(s) were skipped (already in HR or not valid).` : 'Every row was imported.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push('/operations/hr')}>Open HR profiles</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
