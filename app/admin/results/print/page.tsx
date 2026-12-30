'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { departmentsApi, examResultsApi, programsApi } from '@/lib/api';
import { buildResultSheetHtml, COMPONENT_LABELS, exportResultSheetExcel, printResultSheetHtml, type ResultSheet } from '@/lib/print-results';
import { AlertTriangle, ArrowLeft, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

const ALL = 'all';

export default function PrintResultsPage() {
  const router = useRouter();

  const [departments, setDepartments] = useState<any[]>([]);
  const [programs, setPrograms] = useState<any[]>([]);
  const [intakes, setIntakes] = useState<string[]>([]);
  const [academicYears, setAcademicYears] = useState<string[]>([]);

  const [departmentId, setDepartmentId] = useState(ALL);
  const [programId, setProgramId] = useState(ALL);
  const [intake, setIntake] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [semester, setSemester] = useState(ALL);
  const [academicYear, setAcademicYear] = useState(ALL);
  const [component, setComponent] = useState('total');
  const [include, setInclude] = useState('published');

  const [sheets, setSheets] = useState<ResultSheet[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    departmentsApi.getAll().then((r: any) => setDepartments(Array.isArray(r.data) ? r.data : []));
    programsApi.getAll().then((r: any) => setPrograms(Array.isArray(r.data) ? r.data : []));
  }, []);

  // Intakes and academic years depend on the program.
  useEffect(() => {
    setIntake(ALL);
    setAcademicYear(ALL);
    setIntakes([]);
    setAcademicYears([]);
    setSheets(null);
    examResultsApi.broadsheetOptions(programId === ALL ? '' : programId).then((r) => {
      setIntakes(r.data?.intakes ?? []);
      setAcademicYears(r.data?.academic_years ?? []);
    });
  }, [programId]);

  const programOptions = programs.filter((p) => departmentId === ALL || String(p.department_id) === departmentId);

  const generate = async () => {
    setError('');
    setLoading(true);
    const res = await examResultsApi.broadsheet({
      program_id: programId !== ALL ? programId : undefined,
      department_id: departmentId !== ALL ? departmentId : undefined,
      intake: intake !== ALL ? intake : undefined,
      year: year !== ALL ? year : undefined,
      semester: semester !== ALL ? semester : undefined,
      academic_year: academicYear !== ALL ? academicYear : undefined,
      component,
      include,
    });
    setLoading(false);
    if (res.error || !res.data) {
      setSheets(null);
      setError(res.error || 'Could not load the results.');
      return;
    }
    setSheets((res.data as { sheets: ResultSheet[] }).sheets);
  };

  const totalStudents = sheets?.reduce((n, sh) => n + sh.rows.length, 0) ?? 0;
  const totalModules = sheets?.reduce((n, sh) => n + sh.courses.length, 0) ?? 0;
  const hidden = sheets?.reduce((n, sh) => n + (sh.hidden_unpublished ?? 0), 0) ?? 0;
  const unknownGender = sheets?.reduce((n, sh) => n + (sh.sit_status.unknown ?? 0), 0) ?? 0;

  const html = useMemo(
    () => (sheets ? buildResultSheetHtml(sheets, `${typeof window !== 'undefined' ? window.location.origin : ''}/logo.png`) : ''),
    [sheets]
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Print Results</h1>
          <p className="text-muted-foreground">Result sheet for a program, with every student and module, ready to print.</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/admin/results')}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Back to Results
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Choose a program, then narrow by intake, year, semester and academic year. Every student of that selection is listed, even those with no result yet.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label>Department</Label>
              <Select value={departmentId} onValueChange={(v) => { setDepartmentId(v); setProgramId(ALL); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All departments</SelectItem>
                  {departments.map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Program</Label>
              <Select value={programId} onValueChange={setProgramId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All programs</SelectItem>
                  {programOptions.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Intake</Label>
              <Select value={intake} onValueChange={setIntake} >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All intakes</SelectItem>
                  {intakes.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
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
                  <SelectItem value="1">Semester I</SelectItem>
                  <SelectItem value="2">Semester II</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Academic year</Label>
              <Select value={academicYear} onValueChange={setAcademicYear} >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All academic years</SelectItem>
                  {academicYears.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Score to show</Label>
              <Select value={component} onValueChange={setComponent}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(COMPONENT_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{k === 'total' ? 'Overall total' : v.charAt(0) + v.slice(1).toLowerCase()}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Results to include</Label>
              <Select value={include} onValueChange={setInclude}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="published">Published only</SelectItem>
                  <SelectItem value="all">All, including not yet published</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={generate} disabled={loading}>
              <Search className="mr-2 h-4 w-4" /> {loading ? 'Loading…' : 'Show results'}
            </Button>
            {sheets && (
              <>
                <Button variant="outline" onClick={() => printResultSheetHtml(html)} disabled={totalStudents === 0}>
                  <Printer className="mr-2 h-4 w-4" /> Print
                </Button>
                <Button variant="outline" onClick={() => exportResultSheetExcel(sheets)} disabled={totalStudents === 0}>
                  <FileSpreadsheet className="mr-2 h-4 w-4" /> Export Excel
                </Button>
              </>
            )}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Cannot show results</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {sheets && (
        <Card>
          <CardHeader>
            <CardTitle>Preview</CardTitle>
            <CardDescription>
              {sheets.length} program(s), {totalStudents} student(s), {totalModules} module column(s). Printing uses A4 landscape; choose A3 in the print dialog if there are many modules.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {hidden > 0 && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>{hidden} result(s) are not shown</AlertTitle>
                <AlertDescription>They are not published yet. Publish them, or set "Results to include" to "All" to print them anyway.</AlertDescription>
              </Alert>
            )}
            {totalModules === 0 && totalStudents > 0 && hidden === 0 && (
              <Alert>
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>No results found for these students</AlertTitle>
                <AlertDescription>Check the semester and academic year, or upload the results first.</AlertDescription>
              </Alert>
            )}
            {unknownGender > 0 && (
              <p className="text-sm text-muted-foreground">{unknownGender} student(s) have no gender recorded, so they appear as "Not recorded" in the sit status. Add gender to their records (or re-import with a Gender column) to count them as male or female.</p>
            )}
            <iframe title="Result sheet preview" srcDoc={html} className="h-[75vh] w-full rounded-md border bg-white" />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
