'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { TablePagination, usePagination } from '@/components/shared/table-pagination';
import { coursesApi, departmentsApi, examResultsApi, programsApi, type ExamResultImportResult, type ExamResultImportRow } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { downloadResultsTemplate, parseResultsFile, type ResultsParsedFile } from '@/lib/results-import';
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronRight, FileSpreadsheet, FileText, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useMemo, useState } from 'react';

const ALL = 'all';

function currentAcademicYear() {
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1; // new year starts in September
  return `${start}/${start + 1}`;
}

export default function ResultsUploadPage() {
  const router = useRouter();
  const { can } = useAuth();

  const [departments, setDepartments] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [courses, setCourses] = useState<any[]>([]);

  // Optional scope: used to build the template and to reject rows outside it.
  const [departmentId, setDepartmentId] = useState(ALL);
  const [programId, setProgramId] = useState(ALL);
  const [courseId, setCourseId] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [semester, setSemester] = useState(ALL);
  const [academicYear, setAcademicYear] = useState(currentAcademicYear());
  const [status, setStatus] = useState<'draft' | 'submitted' | 'published'>('draft');

  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<ResultsParsedFile | null>(null);
  const [preview, setPreview] = useState<ExamResultImportResult | null>(null);
  const [result, setResult] = useState<ExamResultImportResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<'all' | 'problems'>('all');

  // One line per student; their courses open in a dropdown.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const students = useMemo(() => {
    const map = new Map<string, { key: string; name: string | null; reg: string; lines: ExamResultImportRow[] }>();
    for (const r of preview?.rows ?? []) {
      const key = (r.registration_number || `row-${r.row}`).toLowerCase();
      const g = map.get(key) ?? { key, name: r.student, reg: r.registration_number, lines: [] };
      g.name = g.name || r.student;
      g.lines.push(r);
      map.set(key, g);
    }
    return [...map.values()];
  }, [preview]);
  const shownStudents = students.filter((g) => filter === 'all' || g.lines.some((l) => l.status === 'error'));
  const pagination = usePagination(shownStudents, [preview, filter]);
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });

  useEffect(() => {
    departmentsApi.getAll().then((r: any) => setDepartments(Array.isArray(r.data) ? r.data : []));
    programsApi.getAll().then((r: any) => setPrograms(Array.isArray(r.data) ? r.data : []));
    coursesApi.getAll().then((r: any) => setCourses(Array.isArray(r.data) ? r.data : []));
  }, []);

  const programOptions = programs.filter((p) => departmentId === ALL || String(p.department_id) === departmentId);
  const courseOptions = courses.filter(
    (c) => (departmentId === ALL || String(c.department_id) === departmentId) && (programId === ALL || String(c.program_id) === programId)
  );

  const scope = (): Record<string, string> => {
    const s: Record<string, string> = {};
    if (departmentId !== ALL) s.department_id = departmentId;
    if (programId !== ALL) s.program_id = programId;
    if (courseId !== ALL) s.course_id = courseId;
    if (year !== ALL) s.year = year;
    if (semester !== ALL) s.semester = semester;
    return s;
  };

  const options = () => ({
    status,
    academic_year: academicYear.trim() || undefined,
    semester: semester !== ALL ? semester : undefined,
    scope: scope(),
  });

  const reset = () => {
    setParsed(null);
    setPreview(null);
    setFileName('');
    setFilter('all');
    setOpen(new Set());
  };

  const handleTemplate = async (format: 'xlsx' | 'csv') => {
    setError('');
    setBusy(true);
    const res = await examResultsApi.template(scope());
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error || 'Could not build the template.');
      return;
    }
    if (res.data.truncated) {
      setError('That selection has more than 5000 lines. Only the first 5000 are in the template. Narrow the selection (course, program or year) and download again for the rest.');
    }
    downloadResultsTemplate(res.data.rows, { academic_year: academicYear.trim(), semester: semester !== ALL ? semester : '' }, format);
  };

  const handleFile = async (file: File | undefined) => {
    setError('');
    setResult(null);
    reset();
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    try {
      const data = await parseResultsFile(file);
      if (data.rows.length === 0) {
        setError('No rows were found. Use the template and fill in at least one row.');
        return;
      }
      if (data.rows.length > 5000) {
        setError(`This file has ${data.rows.length} rows. Please upload at most 5000 at a time.`);
        return;
      }
      // The server decides what would happen, so the preview is exactly what will be saved.
      const res = await examResultsApi.bulkImport(data.rows, options(), true);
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
    const res = await examResultsApi.bulkImport(parsed.rows, options(), false);
    setBusy(false);
    if (res.error || !res.data) {
      setError(res.error || 'Upload failed. Nothing was saved.');
      return;
    }
    setResult(res.data);
    reset();
  };

  if (!can('results', 'create')) {
    return <p className="p-8 text-muted-foreground">You need the results.create permission to upload results.</p>;
  }

  const canPublish = can('results', 'publish');
  const good = preview ? preview.summary.create + preview.summary.update : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Upload Results</h1>
          <p className="text-muted-foreground">Upload results for all students, or narrow them by department, program, course, year and semester.</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/admin/results')}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Results
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>1. Choose what you are uploading</CardTitle>
          <CardDescription>
            Leave everything on "All" to upload results of every student and course in one file. Choosing something builds a template for just
            that group, and the upload then refuses rows outside it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Department</Label>
              <Select value={departmentId} onValueChange={(v) => { setDepartmentId(v); setProgramId(ALL); setCourseId(ALL); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All departments</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Program</Label>
              <Select value={programId} onValueChange={(v) => { setProgramId(v); setCourseId(ALL); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All programs</SelectItem>
                  {programOptions.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Course</Label>
              <Select value={courseId} onValueChange={setCourseId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All courses</SelectItem>
                  {courseOptions.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.code} · {c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Student year</Label>
              <Select value={year} onValueChange={setYear}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All years</SelectItem>
                  {[1, 2, 3, 4].map((y) => <SelectItem key={y} value={String(y)}>Year {y}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Semester</Label>
              <Select value={semester} onValueChange={setSemester}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>Both semesters</SelectItem>
                  <SelectItem value="1">Semester 1</SelectItem>
                  <SelectItem value="2">Semester 2</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Academic year</Label>
              <Input value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} placeholder="2026/2027" />
            </div>
          </div>

          <div className="space-y-1.5 sm:max-w-sm">
            <Label>Save uploaded results as</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Draft (students cannot see them yet)</SelectItem>
                <SelectItem value="submitted">Submitted for approval</SelectItem>
                {canPublish && <SelectItem value="published">Published (students can see them now)</SelectItem>}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Download the template</CardTitle>
          <CardDescription>
            One line for every student and course in your selection. Type the scores, save, and upload it in the next step. A results file
            you already have works too, as long as it has Registration Number, Course Code and Final Exam columns.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex gap-3">
          <Button variant="outline" disabled={busy} onClick={() => handleTemplate('xlsx')}>
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Excel template (.xlsx)
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => handleTemplate('csv')}>
            <FileText className="mr-2 h-4 w-4" /> CSV template
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>3. Upload your file</CardTitle>
          <CardDescription>Accepts .xlsx, .xls and .csv, up to 5000 rows per file.</CardDescription>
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
              <AlertTitle>Cannot upload</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {parsed && preview && (
        <Card>
          <CardHeader>
            <CardTitle>4. Preview and save</CardTitle>
            <CardDescription>
              <strong>{students.length}</strong> student(s) in the file: <strong>{preview.summary.create}</strong> new result(s) and <strong>{preview.summary.update}</strong> existing result(s) will be
              replaced
              {preview.summary.error > 0 && (
                <>
                  , <strong>{preview.summary.error}</strong> row(s) have problems and will be left out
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
                <AlertDescription>The file has no {parsed.missingRequiredColumns.join(', ')} column.</AlertDescription>
              </Alert>
            )}
            {preview.summary.update > 0 && (
              <p className="text-sm text-amber-700">
                Rows marked "Replace" already have a result for that student and course. Saving replaces its scores and sets it to {status}.
              </p>
            )}
            {(
              <div className="flex gap-2">
                {preview.summary.error > 0 && <Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onClick={() => setFilter('all')}>All students</Button>}
                {preview.summary.error > 0 && (
                  <Button size="sm" variant={filter === 'problems' ? 'default' : 'outline'} onClick={() => setFilter('problems')}>Students with problems</Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setOpen(new Set(shownStudents.map((g) => g.key)))}>Open all</Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen(new Set())}>Close all</Button>
              </div>
            )}

            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10"></TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Registration number</TableHead>
                    <TableHead className="text-center">Courses</TableHead>
                    <TableHead>Result</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagination.pageItems.map((g) => {
                    const isOpen = open.has(g.key);
                    const bad = g.lines.filter((l) => l.status === 'error').length;
                    const upd = g.lines.filter((l) => l.status === 'update').length;
                    const add = g.lines.filter((l) => l.status === 'create').length;
                    return (
                      <Fragment key={g.key}>
                        <TableRow className={`cursor-pointer ${bad ? 'bg-red-50/50' : ''}`} onClick={() => toggle(g.key)}>
                          <TableCell>{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                          <TableCell className="font-medium">{g.name || '—'}</TableCell>
                          <TableCell className="font-mono text-xs">{g.reg || '—'}</TableCell>
                          <TableCell className="text-center">{g.lines.length}</TableCell>
                          <TableCell className="space-x-1">
                            {add > 0 && <Badge>{add} new</Badge>}
                            {upd > 0 && <Badge variant="outline">{upd} replace</Badge>}
                            {bad > 0 && <Badge variant="destructive">{bad} problem</Badge>}
                          </TableCell>
                        </TableRow>
                        {isOpen && (
                          <TableRow className="bg-muted/30 hover:bg-muted/30">
                            <TableCell></TableCell>
                            <TableCell colSpan={4} className="p-2">
                              <Table>
                                <TableHeader>
                                  <TableRow>
                                    <TableHead className="w-12">Row</TableHead>
                                    <TableHead>Course</TableHead>
                                    <TableHead>Term</TableHead>
                                    <TableHead className="text-right">CAT 1</TableHead>
                                    <TableHead className="text-right">CAT 2</TableHead>
                                    <TableHead className="text-right">Assign.</TableHead>
                                    <TableHead className="text-right">Exam</TableHead>
                                    <TableHead className="text-right">Total</TableHead>
                                    <TableHead>Result</TableHead>
                                  </TableRow>
                                </TableHeader>
                                <TableBody>
                                  {g.lines.map((r) => (
                                    <TableRow key={r.row} className={r.status === 'error' ? 'bg-red-50/60' : ''}>
                                      <TableCell className="text-muted-foreground">{r.row}</TableCell>
                                      <TableCell>
                                        <span className="font-mono text-xs">{r.course_code}</span>
                                        {r.course && <span className="ml-2 text-xs text-muted-foreground">{r.course}</span>}
                                      </TableCell>
                                      <TableCell className="text-xs">{r.academic_year || '—'}{r.semester ? ` · Sem ${r.semester}` : ''}</TableCell>
                                      <TableCell className="text-right">{r.cat1 ?? '—'}</TableCell>
                                      <TableCell className="text-right">{r.cat2 ?? '—'}</TableCell>
                                      <TableCell className="text-right">{r.assignment ?? '—'}</TableCell>
                                      <TableCell className="text-right">{r.final_exam ?? '—'}</TableCell>
                                      <TableCell className="text-right font-medium">{r.total !== null ? `${r.total} (${r.grade})` : '—'}</TableCell>
                                      <TableCell>
                                        {r.status === 'error' ? (
                                          <div>
                                            <Badge variant="destructive">Problem</Badge>
                                            <div className="mt-1 max-w-xs text-xs text-red-600">{r.errors.join('. ')}</div>
                                          </div>
                                        ) : r.status === 'update' ? (
                                          <Badge variant="outline">Replace</Badge>
                                        ) : (
                                          <Badge>New</Badge>
                                        )}
                                      </TableCell>
                                    </TableRow>
                                  ))}
                                </TableBody>
                              </Table>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
              <TablePagination
                page={pagination.page}
                pageSize={pagination.pageSize}
                totalPages={pagination.totalPages}
                start={pagination.start}
                total={shownStudents.length}
                onPageChange={pagination.setPage}
                onPageSizeChange={pagination.setPageSize}
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              {preview.summary.error > 0 && <span className="mr-auto text-sm text-muted-foreground">Rows with problems are left out. Fix them in the file and upload again if needed.</span>}
              <Button variant="outline" onClick={reset} disabled={busy}>Cancel</Button>
              <Button onClick={handleSave} disabled={busy || good === 0}>
                {busy ? 'Saving…' : `Save ${good} result(s)`}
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
              {result.created} result(s) added, {result.updated} replaced
            </CardTitle>
            <CardDescription>{result.skipped > 0 ? `${result.skipped} row(s) were left out because of problems.` : 'Every row was saved.'}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => router.push('/admin/results')}>Open results</Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
