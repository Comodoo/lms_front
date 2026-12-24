'use client';

import { TablePagination, usePagination } from '@/components/shared/table-pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/components/ui/use-toast';
import { apiClient, type ProgressionResult, type ProgressionStudent } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { AlertTriangle, ArrowRight, CheckCircle2, GraduationCap, Loader2, SlidersHorizontal } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

const STATUSES = ['active', 'deferred', 'repeating', 'graduated', 'discontinued'] as const;

const STATUS_BADGE: Record<string, string> = {
  active: 'bg-green-100 text-green-800',
  deferred: 'bg-amber-100 text-amber-800',
  repeating: 'bg-orange-100 text-orange-800',
  graduated: 'bg-blue-100 text-blue-800',
  discontinued: 'bg-red-100 text-red-800',
};

const termLabel = (year: number, semester: number) => `Year ${year} · Semester ${semester}`;

/** Academic year suggestion, e.g. "2026/2027" (the year starts in September). */
function defaultAcademicYear() {
  const now = new Date();
  const start = now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}/${start + 1}`;
}

export default function ProgressionPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const canProgress = can('registrations', 'progress');

  const [programs, setPrograms] = useState<any[]>([]);
  const [programId, setProgramId] = useState('');
  const [year, setYear] = useState('1');
  const [semester, setSemester] = useState('1');
  const [status, setStatus] = useState('active');
  const [intake, setIntake] = useState('all');
  const [intakes, setIntakes] = useState<string[]>([]);
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear());

  const [duration, setDuration] = useState(0);
  const [students, setStudents] = useState<ProgressionStudent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ message: string; results: ProgressionResult[] } | null>(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [setOpen, setSetOpen] = useState(false);
  const [setForm, setSetForm] = useState({ year: '1', semester: '1', student_status: 'active', reason: '' });

  useEffect(() => {
    apiClient
      .getPrograms()
      .then((res: any) => setPrograms(Array.isArray(res) ? res : res?.data || []))
      .catch(() => setError('Could not load programs.'));
  }, []);

  const load = useCallback(async () => {
    if (!programId) {
      setStudents([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.getProgression({
        program_id: programId,
        year: Number(year),
        semester: Number(semester),
        status,
        intake: intake === 'all' ? undefined : intake,
      });
      setIntakes(res.intakes || []);
      setStudents(res.students);
      setDuration(res.program.duration);
      setSelected(new Set(res.students.filter((s) => s.eligible).map((s) => s.id)));
    } catch (e: any) {
      setError(e.message || 'Could not load students.');
      setStudents([]);
    }
    setLoading(false);
  }, [programId, year, semester, status, intake]);

  useEffect(() => {
    setReport(null);
    load();
  }, [load]);

  const pagination = usePagination(students, [programId, year, semester, status, intake]);

  const eligibleCount = useMemo(() => students.filter((s) => s.eligible).length, [students]);
  const selectedStudents = useMemo(() => students.filter((s) => selected.has(s.id)), [students, selected]);
  const overrideStudents = selectedStudents.filter((s) => !s.eligible);
  const next = students[0]?.next ?? null;
  const isLastTerm = Number(year) === duration && Number(semester) === 2;

  const allOnPageSelected = pagination.pageItems.length > 0 && pagination.pageItems.every((s) => selected.has(s.id));
  const toggle = (id: number) =>
    setSelected((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  const togglePage = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      pagination.pageItems.forEach((s) => (allOnPageSelected ? n.delete(s.id) : n.add(s.id)));
      return n;
    });

  const runPromote = async () => {
    if (!academicYear.trim()) {
      toast({ title: 'Enter the academic year', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.promoteStudents({
        program_id: Number(programId),
        from_year: Number(year),
        from_semester: Number(semester),
        academic_year: academicYear.trim(),
        intake: intake === 'all' ? undefined : intake,
        ids: selectedStudents.map((s) => s.id),
        override_ids: overrideStudents.map((s) => s.id),
      });
      setReport({ message: res.message, results: res.results });
      toast({ title: res.message });
      setConfirmOpen(false);
      await load();
    } catch (e: any) {
      toast({ title: 'Could not promote', description: e.message, variant: 'destructive' });
    }
    setBusy(false);
  };

  const runSet = async () => {
    if (!setForm.reason.trim()) {
      toast({ title: 'Give a reason for this change', variant: 'destructive' });
      return;
    }
    setBusy(true);
    try {
      const res = await apiClient.setStudentProgression({
        ids: selectedStudents.map((s) => s.id),
        year: Number(setForm.year),
        semester: Number(setForm.semester),
        student_status: setForm.student_status,
        academic_year: academicYear.trim() || undefined,
        reason: setForm.reason.trim(),
      });
      setReport({ message: res.message, results: res.results });
      toast({ title: res.message });
      setSetOpen(false);
      await load();
    } catch (e: any) {
      toast({ title: 'Could not update', description: e.message, variant: 'destructive' });
    }
    setBusy(false);
  };

  const nameOf = (id: number) => students.find((s) => s.id === id)?.name ?? `#${id}`;
  const problems = report?.results.filter((r) => r.outcome === 'skipped' || r.outcome === 'error') ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <GraduationCap className="h-7 w-7" /> Student Progression
        </h1>
        <p className="text-muted-foreground">
          Move students from one semester to the next, from one year to the next, and to graduation. Each program is
          handled on its own.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Choose a group</CardTitle>
          <CardDescription>
            Students who passed every published result of their current semester are selected automatically. You can
            tick or untick anyone.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
          <div className="space-y-1.5 md:col-span-2">
            <Label>Program</Label>
            <Select value={programId} onValueChange={(v) => { setProgramId(v); setIntake("all"); }}>
              <SelectTrigger>
                <SelectValue placeholder="Select a program" />
              </SelectTrigger>
              <SelectContent>
                {programs.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name} {p.duration ? `(${p.duration} yr)` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Current year</Label>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: Math.max(duration, 4) }, (_, i) => i + 1).map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    Year {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Current semester</Label>
            <Select value={semester} onValueChange={setSemester}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Semester 1</SelectItem>
                <SelectItem value="2">Semester 2</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Intake</Label>
            <Select value={intake} onValueChange={setIntake}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All intakes</SelectItem>
                {intakes.map((i) => (
                  <SelectItem key={i} value={i}>
                    {i}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>Student status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUSES.map((s) => (
                  <SelectItem key={s} value={s} className="capitalize">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {report && (
        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertTitle>{report.message}</AlertTitle>
          {problems.length > 0 && (
            <AlertDescription>
              <ul className="mt-1 list-disc pl-5 text-sm">
                {problems.slice(0, 10).map((p) => (
                  <li key={p.id}>
                    {nameOf(p.id)}: {p.message}
                  </li>
                ))}
                {problems.length > 10 && <li>…and {problems.length - 10} more</li>}
              </ul>
            </AlertDescription>
          )}
        </Alert>
      )}

      {programId && (
        <Card>
          <CardHeader className="gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>
                  {termLabel(Number(year), Number(semester))}{' '}
                  <span className="text-sm font-normal text-muted-foreground">
                    · {students.length} student(s), {eligibleCount} passed
                  </span>
                </CardTitle>
                {status === 'active' && students.length > 0 && (
                  <CardDescription className="mt-1 flex items-center gap-1">
                    Promotion moves them
                    <ArrowRight className="h-3.5 w-3.5" />
                    {isLastTerm ? <b>Graduated</b> : next ? <b>{termLabel(next.year, next.semester)}</b> : '…'}
                  </CardDescription>
                )}
              </div>

              {canProgress && (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">New academic year</Label>
                    <Input
                      className="h-9 w-32"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      placeholder="2026/2027"
                    />
                  </div>
                  {status === 'active' && (
                    <Button disabled={selected.size === 0 || busy} onClick={() => setConfirmOpen(true)}>
                      {isLastTerm ? 'Graduate' : 'Promote'} selected ({selected.size})
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={selected.size === 0 || busy}
                    onClick={() => {
                      setSetForm({ year, semester, student_status: status, reason: '' });
                      setSetOpen(true);
                    }}
                  >
                    <SlidersHorizontal className="mr-2 h-4 w-4" /> Set level / status
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex items-center gap-2 py-8 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading students…
              </div>
            ) : students.length === 0 ? (
              <p className="py-8 text-center text-muted-foreground">No students in this group.</p>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-10">
                        <Checkbox checked={allOnPageSelected} onCheckedChange={togglePage} aria-label="Select page" />
                      </TableHead>
                      <TableHead>Student</TableHead>
                      <TableHead>Registration no.</TableHead>
                      <TableHead>Intake</TableHead>
                      <TableHead>Academic year</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Result check</TableHead>
                      <TableHead className="text-right">Unpaid</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagination.pageItems.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell>
                          <Checkbox checked={selected.has(s.id)} onCheckedChange={() => toggle(s.id)} />
                        </TableCell>
                        <TableCell className="font-medium">{s.name}</TableCell>
                        <TableCell>{s.registration_number || '—'}</TableCell>
                        <TableCell>{s.intake || '—'}</TableCell>
                        <TableCell>{s.academic_year || '—'}</TableCell>
                        <TableCell>
                          <Badge className={`${STATUS_BADGE[s.student_status] ?? ''} capitalize`} variant="secondary">
                            {s.student_status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {s.eligible ? (
                            <span className="inline-flex items-center gap-1 text-green-700">
                              <CheckCircle2 className="h-4 w-4" /> Passed {s.results_count} course(s)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700">
                              <AlertTriangle className="h-4 w-4" /> {s.reason}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {s.outstanding_balance > 0 ? s.outstanding_balance.toLocaleString() : '—'}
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
                  total={students.length}
                  onPageChange={pagination.setPage}
                  onPageSizeChange={pagination.setPageSize}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Confirm promotion */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{isLastTerm ? 'Graduate' : 'Promote'} {selected.size} student(s)?</DialogTitle>
            <DialogDescription>
              {isLastTerm
                ? 'They finish the program and are marked graduated.'
                : next && `They move to ${termLabel(next.year, next.semester)} (${academicYear}) and the bills for that semester are created from the Fees table.`}
            </DialogDescription>
          </DialogHeader>
          {overrideStudents.length > 0 && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{overrideStudents.length} student(s) did not meet the pass rule</AlertTitle>
              <AlertDescription>
                They will be moved anyway as an admin override and it is recorded in their history. Untick them to
                keep them back.
              </AlertDescription>
            </Alert>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={runPromote} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual set */}
      <Dialog open={setOpen} onOpenChange={setSetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set level / status for {selected.size} student(s)</DialogTitle>
            <DialogDescription>
              Use this to correct a mistake, hold someone back, repeat, defer, or set the level of an imported group.
              No bills are created.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Year</Label>
              <Select value={setForm.year} onValueChange={(v) => setSetForm({ ...setForm, year: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: Math.max(duration, 1) }, (_, i) => i + 1).map((y) => (
                    <SelectItem key={y} value={String(y)}>
                      Year {y}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Semester</Label>
              <Select value={setForm.semester} onValueChange={(v) => setSetForm({ ...setForm, semester: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Semester 1</SelectItem>
                  <SelectItem value="2">Semester 2</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={setForm.student_status} onValueChange={(v) => setSetForm({ ...setForm, student_status: v })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUSES.map((s) => (
                    <SelectItem key={s} value={s} className="capitalize">
                      {s}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Reason (kept in the history)</Label>
            <Input
              value={setForm.reason}
              onChange={(e) => setSetForm({ ...setForm, reason: e.target.value })}
              placeholder="e.g. Repeating Semester 1 after medical leave"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSetOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={runSet} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
