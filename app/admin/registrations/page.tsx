'use client';

import { TablePagination, usePagination } from '@/components/shared/table-pagination';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { apiClient, type BulkActionResult } from '@/lib/api-client';
import { IMPORT_COLUMNS } from '@/lib/registration-import';
import { useAuth } from '@/lib/auth-context';
import type { StudentRegistration } from '@/lib/college-types';
import {
    DEFAULT_STUDENT_PASSWORD,
    isDeletable,
    isReviewable,
    missingRequired,
    REGISTRATION_STATUSES,
    STATUS_BADGE,
    STATUS_HELP,
    STATUS_LABEL,
    statusLabel,
} from '@/lib/registration-status';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { AlertTriangle, CheckCircle2, Download, Eye, Filter, Pencil, PlusCircle, Search, Trash2, Upload, XCircle } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';

type BulkAction = 'approve' | 'reject' | 'delete';

const EDIT_FIELDS: { key: string; label: string; type?: string }[] = [
  { key: 'firstName', label: 'First name' },
  { key: 'lastName', label: 'Last name' },
  { key: 'registrationNumber', label: 'Registration number' },
  { key: 'collegeExamNumber', label: 'College exam number' },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'phone', label: 'Phone' },
  { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
  { key: 'nationalId', label: 'National ID' },
  { key: 'address', label: 'Address' },
  { key: 'city', label: 'City' },
  { key: 'country', label: 'Country' },
  { key: 'intake', label: 'Intake' },
  { key: 'guardianName', label: 'Guardian name' },
  { key: 'guardianPhone', label: 'Guardian phone' },
  { key: 'guardianEmail', label: 'Guardian email', type: 'email' },
  { key: 'guardianRelationship', label: 'Guardian relationship' },
  { key: 'guardianAddress', label: 'Guardian address' },
];

const NONE = '__none__';

const CONFIRM_COPY: Record<BulkAction, { title: string; body: string; button: string; destructive: boolean }> = {
  approve: {
    title: 'Approve & register',
    body: "This creates each student's login, issues a registration number and generates their first-semester bills.",
    button: 'Register',
    destructive: false,
  },
  reject: { title: 'Reject registrations', body: 'Give the reason. It is kept on each record.', button: 'Reject', destructive: true },
  delete: { title: 'Delete registrations', body: 'This permanently removes them and cannot be undone.', button: 'Delete', destructive: true },
};

export default function RegistrationsPage() {
  return (
    <Suspense fallback={null}>
      <RegistrationsContent />
    </Suspense>
  );
}

function RegistrationsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isAuthenticated, isLoading, can } = useAuth();

  const [registrations, setRegistrations] = useState<StudentRegistration[]>([]);
  const [programs, setPrograms] = useState<{ id: string; name: string; code?: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get('status') || 'all');
  const [programFilter, setProgramFilter] = useState('all');
  const [intakeFilter, setIntakeFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [semesterFilter, setSemesterFilter] = useState('all');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const [confirm, setConfirm] = useState<{ action: BulkAction; ids: string[] } | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<{ action: BulkAction; results: BulkActionResult[] } | null>(null);

  const [editing, setEditing] = useState<StudentRegistration | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [editProgram, setEditProgram] = useState(NONE);
  const [editError, setEditError] = useState('');
  const [editSaving, setEditSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data: any = await apiClient.getRegistrations(undefined, { includeDrafts: true });
      setRegistrations(data);
      setSelected(new Set());
    } catch (e: any) {
      setError(e?.message || 'Failed to load registrations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    load();
    apiClient
      .getPrograms()
      .then((data: any) =>
        setPrograms((Array.isArray(data) ? data : data?.data ?? []).map((p: any) => ({ id: String(p.id), name: p.name, code: p.code })))
      )
      .catch(() => setPrograms([]));
  }, [isAuthenticated, load]);

  const filteredRegistrations = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return registrations.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (programFilter !== 'all' && String(r.programId ?? '') !== programFilter) return false;
      if (intakeFilter !== 'all' && (r.intake || '') !== intakeFilter) return false;
      if (yearFilter !== 'all' && String(r.currentYear ?? '') !== yearFilter) return false;
      if (semesterFilter !== 'all' && String(r.currentSemester ?? '') !== semesterFilter) return false;
      if (!term) return true;
      return [r.firstName, r.lastName, r.email, r.nationalId, r.registrationNumber, r.collegeExamNumber].some((v) =>
        (v ?? '').toString().toLowerCase().includes(term)
      );
    });
  }, [registrations, searchTerm, statusFilter, programFilter, intakeFilter, yearFilter, semesterFilter]);

  // Filter options come from the data, so a new intake appears as soon as students exist in it.
  const intakeOptions = useMemo(
    () => Array.from(new Set(registrations.map((r) => r.intake).filter(Boolean) as string[])).sort(),
    [registrations]
  );
  const yearOptions = useMemo(
    () => Array.from(new Set(registrations.map((r) => r.currentYear).filter(Boolean) as number[])).sort((a, b) => a - b),
    [registrations]
  );
  const hasLevelFilters = [programFilter, intakeFilter, yearFilter, semesterFilter].some((v) => v !== 'all');
  const clearFilters = () => {
    setProgramFilter('all');
    setIntakeFilter('all');
    setYearFilter('all');
    setSemesterFilter('all');
    setStatusFilter('all');
    setSearchTerm('');
  };

  const pagination = usePagination(filteredRegistrations, [searchTerm, statusFilter, programFilter, intakeFilter, yearFilter, semesterFilter]);
  const pageRows = pagination.pageItems;

  const count = (status: string) => registrations.filter((r) => r.status === status).length;

  // Selection --------------------------------------------------------------
  // The header checkbox acts on the current page; "Select all N" reaches every match.
  const pageIds = pageRows.map((r) => String(r.id));
  const allFilteredIds = filteredRegistrations.map((r) => String(r.id));
  const allSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const selectedRows = registrations.filter((r) => selected.has(String(r.id)));
  const selectedReviewable = selectedRows.filter((r) => isReviewable(r.status));
  const selectedDeletable = selectedRows.filter((r) => isDeletable(r.status));

  // Actions ----------------------------------------------------------------
  const runAction = async () => {
    if (!confirm) return;
    setWorking(true);
    try {
      const res = await apiClient.bulkRegistrationAction(
        confirm.action,
        confirm.ids,
        confirm.action === 'reject' ? rejectionReason : undefined
      );
      setOutcome({ action: confirm.action, results: res.results });
      setConfirm(null);
      setRejectionReason('');
      await load();
    } catch (e: any) {
      setError(e?.message || 'The action failed');
      setConfirm(null);
    } finally {
      setWorking(false);
    }
  };

  const openEdit = (r: StudentRegistration) => {
    const values: Record<string, string> = {};
    for (const f of EDIT_FIELDS) {
      const raw = (r as any)[f.key];
      values[f.key] = raw ? String(raw).slice(0, f.type === 'date' ? 10 : undefined) : '';
    }
    setEditValues(values);
    setEditProgram(r.programId ? String(r.programId) : NONE);
    setEditError('');
    setEditing(r);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setEditSaving(true);
    setEditError('');
    try {
      const body: Record<string, unknown> = {};
      for (const f of EDIT_FIELDS) {
        body[f.key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = editValues[f.key]?.trim() || null;
      }
      body.program_id = editProgram === NONE ? null : Number(editProgram);
      await apiClient.updateRegistrationFields(editing.id, body);
      setEditing(null);
      await load();
    } catch (e: any) {
      const first = e?.errors ? Object.values(e.errors as Record<string, string[]>)[0]?.[0] : null;
      setEditError(first || e?.message || 'Could not save changes');
    } finally {
      setEditSaving(false);
    }
  };

  // Export -------------------------------------------------------------------
  const getExportData = () => {
    return filteredRegistrations.map((r) => ({
      'Registration ID': r.id,
      'Registration No.': r.registrationNumber ?? '',
      'College Exam No.': r.collegeExamNumber ?? '',
      'First Name': r.firstName ?? '',
      'Last Name': r.lastName ?? '',
      'Email': r.email ?? '',
      'Phone': r.phone ?? '',
      'National ID': r.nationalId ?? '',
      'Program': r.programName ?? '',
      'Intake': r.intake ?? '',
      'Year': r.currentYear ?? '',
      'Semester': r.currentSemester ?? '',
      'Status': statusLabel(r.status),
      'Submitted At': r.submittedAt ? new Date(r.submittedAt).toLocaleString() : '',
    }));
  };

  const handleExportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(getExportData());
    ws['!cols'] = Array(14).fill({ wch: 20 });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Registrations');
    XLSX.writeFile(wb, `Student_Registrations_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  /** Same columns as the import template, so the file can be edited and uploaded again. */
  const handleExportTemplateFormat = () => {
    const rows = filteredRegistrations.map((r) => {
      const row: Record<string, string | number> = {};
      IMPORT_COLUMNS.forEach((c) => {
        const raw = c.key === 'program' ? r.programName : (r as any)[c.key];
        row[c.header] = raw instanceof Date ? raw.toISOString().slice(0, 10) : (raw ?? '');
      });
      return row;
    });
    const ws = XLSX.utils.json_to_sheet(rows, { header: IMPORT_COLUMNS.map((c) => c.header) });
    ws['!cols'] = IMPORT_COLUMNS.map((c) => ({ wch: Math.max(c.header.length, 14) + 4 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, `Students_import_format_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const handleExportCSV = () => {
    const csv = XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(getExportData()));
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.setAttribute('href', URL.createObjectURL(blob));
    link.setAttribute('download', `Student_Registrations_${new Date().toISOString().split('T')[0]}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    doc.text('Student Registrations Report', 14, 15);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 22);

    const data = getExportData();
    autoTable(doc, {
      startY: 30,
      head: [Object.keys(data[0] || {})],
      body: data.map((obj) => Object.values(obj).map((val) => String(val))),
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [13, 115, 119] },
    });
    doc.save(`Student_Registrations_${new Date().toISOString().split('T')[0]}.pdf`);
  };

  const getStatusBadge = (status: string) => (
    <Badge variant={STATUS_BADGE[status as keyof typeof STATUS_BADGE] ?? 'secondary'}>{statusLabel(status)}</Badge>
  );

  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[400px]">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <p className="text-muted-foreground">Please log in to access registrations.</p>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-2">Student Registrations</h1>
          <p className="text-muted-foreground">Review applications, import students in bulk and register them</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.push('/admin')}>
            Back
          </Button>
          {can('registrations', 'create') && (
            <>
              <Button variant="outline" onClick={() => router.push('/admin/registrations/import')}>
                <Upload className="mr-2 h-4 w-4" />
                Bulk Import
              </Button>
              <Button onClick={() => router.push('/admin/registrations/new')}>
                <PlusCircle className="mr-2 h-4 w-4" />
                New Registration
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Something went wrong</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* One card per status; click to filter */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-8">
        <StatCard label="Total" value={registrations.length} active={statusFilter === 'all'} onClick={() => setStatusFilter('all')} />
        {REGISTRATION_STATUSES.map((s) => (
          <StatCard
            key={s}
            label={STATUS_LABEL[s]}
            hint={STATUS_HELP[s]}
            value={count(s)}
            active={statusFilter === s}
            onClick={() => setStatusFilter(s)}
            tone={s === 'approved' ? 'text-green-600' : s === 'rejected' ? 'text-red-600' : undefined}
          />
        ))}
      </div>

      {/* Filters */}
      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by name, email, national ID, registration or exam number..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-muted-foreground" />
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue placeholder="Filter by status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Status</SelectItem>
                  {REGISTRATION_STATUSES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download className="w-4 h-4 mr-2" />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Choose Format</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleExportExcel}>Export as Excel (.xlsx)</DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportTemplateFormat}>Export in import-template format</DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportCSV}>Export as CSV</DropdownMenuItem>
                <DropdownMenuItem onClick={handleExportPDF}>Export as PDF</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Select value={programFilter} onValueChange={setProgramFilter}>
              <SelectTrigger><SelectValue placeholder="Program" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All programs</SelectItem>
                {programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={intakeFilter} onValueChange={setIntakeFilter}>
              <SelectTrigger><SelectValue placeholder="Intake" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All intakes</SelectItem>
                {intakeOptions.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger><SelectValue placeholder="Year" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All years</SelectItem>
                {yearOptions.map((y) => <SelectItem key={y} value={String(y)}>Year {y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={semesterFilter} onValueChange={setSemesterFilter}>
              <SelectTrigger><SelectValue placeholder="Semester" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All semesters</SelectItem>
                <SelectItem value="1">Semester 1</SelectItem>
                <SelectItem value="2">Semester 2</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>{filteredRegistrations.length} of {registrations.length}</span>
              {(hasLevelFilters || statusFilter !== 'all' || searchTerm) && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>Clear filters</Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-md border bg-muted/50 px-4 py-3">
          <span className="text-sm font-medium">{selected.size} selected</span>
          {can('registrations', 'approve') && (
            <Button
              size="sm"
              className="bg-green-600 hover:bg-green-700"
              disabled={selectedReviewable.length === 0}
              onClick={() => setConfirm({ action: 'approve', ids: selectedReviewable.map((r) => String(r.id)) })}
            >
              <CheckCircle2 className="w-4 h-4 mr-2" />
              Approve &amp; Register ({selectedReviewable.length})
            </Button>
          )}
          {can('registrations', 'reject') && (
            <Button
              size="sm"
              variant="outline"
              disabled={selectedReviewable.length === 0}
              onClick={() => setConfirm({ action: 'reject', ids: selectedReviewable.map((r) => String(r.id)) })}
            >
              <XCircle className="w-4 h-4 mr-2" />
              Reject ({selectedReviewable.length})
            </Button>
          )}
          {can('registrations', 'delete') && (
            <Button
              size="sm"
              variant="outline"
              className="text-red-600"
              disabled={selectedDeletable.length === 0}
              onClick={() => setConfirm({ action: 'delete', ids: selectedDeletable.map((r) => String(r.id)) })}
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete ({selectedDeletable.length})
            </Button>
          )}
          {allSelected && selected.size < allFilteredIds.length && (
            <Button size="sm" variant="link" onClick={() => setSelected(new Set(allFilteredIds))}>
              Select all {allFilteredIds.length} matching
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}

      {/* Registrations Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox checked={allSelected} onCheckedChange={toggleAll} aria-label="Select all" />
                </TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Program</TableHead>
                <TableHead>Intake / Level</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Reg. No.</TableHead>
                <TableHead>Exam No.</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRegistrations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-8 text-muted-foreground">
                    {loading ? 'Loading...' : 'No registrations found'}
                  </TableCell>
                </TableRow>
              ) : (
                pageRows.map((registration) => {
                  const id = String(registration.id);
                  const missing = isReviewable(registration.status) ? missingRequired(registration) : [];
                  const fullName = [registration.firstName, registration.lastName].filter(Boolean).join(' ');
                  const dash = <span className="text-muted-foreground">—</span>;
                  return (
                    <TableRow key={id} data-state={selected.has(id) ? 'selected' : undefined}>
                      <TableCell>
                        <Checkbox checked={selected.has(id)} onCheckedChange={() => toggleOne(id)} aria-label="Select row" />
                      </TableCell>
                      <TableCell className="font-medium">
                        {fullName || <span className="text-muted-foreground">No name</span>}
                      </TableCell>
                      <TableCell>{registration.email || dash}</TableCell>
                      <TableCell>{registration.programName || dash}</TableCell>
                      <TableCell className="text-sm">
                        {registration.intake || dash}
                        {registration.currentYear ? <div className="text-xs text-muted-foreground">Year {registration.currentYear} · Sem {registration.currentSemester ?? 1}</div> : null}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col items-start gap-1">
                          {getStatusBadge(registration.status)}
                          {missing.length > 0 && <span className="text-xs text-amber-600">Missing: {missing.join(', ')}</span>}
                        </div>
                      </TableCell>
                      <TableCell>{registration.registrationNumber || dash}</TableCell>
                      <TableCell>{registration.collegeExamNumber || dash}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="sm" title="View" onClick={() => router.push(`/admin/registrations/${registration.id}`)}>
                            <Eye className="w-4 h-4" />
                          </Button>
                          {can('registrations', 'update') && (
                            <Button variant="ghost" size="sm" title="Edit" onClick={() => openEdit(registration)}>
                              <Pencil className="w-4 h-4" />
                            </Button>
                          )}
                          {isReviewable(registration.status) && can('registrations', 'approve') && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title={missing.length ? `Cannot register yet. Missing: ${missing.join(', ')}` : 'Approve & register'}
                              disabled={missing.length > 0}
                              onClick={() => setConfirm({ action: 'approve', ids: [id] })}
                              className="text-green-600 hover:text-green-700"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </Button>
                          )}
                          {isReviewable(registration.status) && can('registrations', 'reject') && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Reject"
                              onClick={() => setConfirm({ action: 'reject', ids: [id] })}
                              className="text-red-600 hover:text-red-700"
                            >
                              <XCircle className="w-4 h-4" />
                            </Button>
                          )}
                          {isDeletable(registration.status) && can('registrations', 'delete') && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Delete"
                              onClick={() => setConfirm({ action: 'delete', ids: [id] })}
                              className="text-red-600 hover:text-red-700"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
          <TablePagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            start={pagination.start}
            total={pagination.total}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </CardContent>
      </Card>

      {/* Confirm dialog (approve / reject / delete, single or bulk) */}
      <Dialog open={!!confirm} onOpenChange={(open) => !open && !working && setConfirm(null)}>
        <DialogContent>
          {confirm && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {CONFIRM_COPY[confirm.action].title} ({confirm.ids.length})
                </DialogTitle>
                <DialogDescription>{CONFIRM_COPY[confirm.action].body}</DialogDescription>
              </DialogHeader>
              {confirm.action === 'delete' &&
                registrations.some((r) => confirm.ids.includes(String(r.id)) && r.status === 'approved') && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>This includes registered students</AlertTitle>
                    <AlertDescription>
                      Their registration, unpaid bills and sign-in account are removed for good. Students with completed payments or
                      exam results cannot be deleted, and will be listed as skipped.
                    </AlertDescription>
                  </Alert>
                )}
              {confirm.action === 'reject' && (
                <div className="space-y-2 py-2">
                  <Label htmlFor="reason">Rejection reason</Label>
                  <Textarea
                    id="reason"
                    placeholder="Enter the reason (at least 5 characters)..."
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    rows={4}
                  />
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setConfirm(null)} disabled={working}>
                  Cancel
                </Button>
                <Button
                  variant={CONFIRM_COPY[confirm.action].destructive ? 'destructive' : 'default'}
                  onClick={runAction}
                  disabled={working || (confirm.action === 'reject' && rejectionReason.trim().length < 5)}
                >
                  {working ? 'Working...' : `${CONFIRM_COPY[confirm.action].button} ${confirm.ids.length}`}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Result dialog */}
      <Dialog open={!!outcome} onOpenChange={(open) => !open && setOutcome(null)}>
        <DialogContent className="max-w-2xl">
          {outcome && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {outcome.results.filter((r) => r.ok).length} of {outcome.results.length} completed
                </DialogTitle>
                <DialogDescription>
                  {outcome.results.some((r) => !r.ok)
                    ? 'Some could not be processed. Fix what is listed and try those again.'
                    : 'All done.'}
                </DialogDescription>
              </DialogHeader>
              <div className="max-h-72 overflow-auto space-y-1 text-sm">
                {outcome.results.map((r) => (
                  <div key={r.id} className="flex items-start gap-2">
                    {r.ok ? (
                      <CheckCircle2 className="w-4 h-4 mt-0.5 text-green-600" />
                    ) : (
                      <XCircle className="w-4 h-4 mt-0.5 text-red-600" />
                    )}
                    <span>
                      <strong>{r.name}</strong>
                      {r.ok && r.registration_number && <span className="text-muted-foreground"> · {r.registration_number}</span>}
                      {!r.ok && <span className="text-red-600"> — {r.message}</span>}
                      {r.ok && r.login_created && r.login_email && (
                        <span className="block text-xs text-muted-foreground">Sign-in: {r.login_email}</span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
              {outcome.action === 'approve' && outcome.results.some((r) => r.ok && r.login_created) && (
                <Alert>
                  <AlertTitle>New student logins were created</AlertTitle>
                  <AlertDescription>
                    Students sign in with their email (or, if they have none, the sign-in shown under their name, built from their
                    registration number) and the default password <strong>{DEFAULT_STUDENT_PASSWORD}</strong>. Ask them to change it after their first login.
                  </AlertDescription>
                </Alert>
              )}
              <DialogFooter>
                <Button onClick={() => setOutcome(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editing} onOpenChange={(open) => !open && !editSaving && setEditing(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit registration</DialogTitle>
            <DialogDescription>
              Empty fields stay empty. Only first name, last name, email and program are needed to register.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
            {EDIT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <Label htmlFor={`edit-${f.key}`}>{f.label}</Label>
                <Input
                  id={`edit-${f.key}`}
                  type={f.type ?? 'text'}
                  value={editValues[f.key] ?? ''}
                  onChange={(e) => setEditValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              </div>
            ))}
            <div className="space-y-1">
              <Label>Program</Label>
              <Select value={editProgram} onValueChange={setEditProgram}>
                <SelectTrigger>
                  <SelectValue placeholder="Select program" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not set</SelectItem>
                  {programs.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.code ? `${p.code} — ${p.name}` : p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {editError && <p className="text-sm text-red-600">{editError}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={editSaving}>
              Cancel
            </Button>
            <Button onClick={saveEdit} disabled={editSaving}>
              {editSaving ? 'Saving...' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  active,
  onClick,
  tone,
}: {
  label: string;
  value: number;
  hint?: string;
  active: boolean;
  onClick: () => void;
  tone?: string;
}) {
  return (
    <Card
      title={hint}
      onClick={onClick}
      className={`cursor-pointer transition-colors hover:bg-muted/50 ${active ? 'ring-2 ring-primary' : ''}`}
    >
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-bold ${tone ?? ''}`}>{value}</div>
      </CardContent>
    </Card>
  );
}
