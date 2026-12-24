'use client';

import { isHrUser } from '@/lib/hr-role';
import { confirmAction, showError } from '@/lib/confirm';
import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Pagination, PaginationContent, PaginationItem, PaginationLink, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { hrApi } from '@/lib/api';
import { Search, Plus, Edit, Eye, Download, Upload, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import * as XLSX from 'xlsx';
import Link from 'next/link';

const EMPLOYMENT_TYPES = ['full_time', 'part_time', 'permanent', 'contract', 'visiting', 'intern', 'other'];
const LECTURER_LABEL: Record<string, string> = { none: 'Not a lecturer', nactvet: 'NACTVET lecturer', veta: 'VETA lecturer', both: 'NACTVET & VETA' };
const typeLabel = (t: string) => t.replace(/_/g, ' ');
const EMPLOYMENT_STATUSES = ['active', 'on_leave', 'suspended', 'resigned', 'terminated', 'retired'];

export default function HrPage() {
  const { can, user } = useAuth();
  const [profiles, setProfiles] = useState<any[]>([]);
  const [meta, setMeta] = useState<any>(null);
  const [departments, setDepartments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ department_id: '', employment_type: '', employment_status: '', lecturer: '', unit: '' });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const EMPTY_FORM = {
    user_id: '', first_name: '', last_name: '', phone: '', unit: '', lecturer_accreditation: 'none', employee_number: '', department_id: '', position_title: '',
    employment_type: 'full_time', date_of_employment: '', contract_start_date: '',
    contract_end_date: '', employment_status: 'active', qualification_summary: '',
    emergency_contact_name: '', emergency_contact_phone: '', notes: '',
  };
  const [form, setForm] = useState<any>(EMPTY_FORM);

  const fetchDeps = useCallback(async () => {
    const res: any = await (await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api'}/departments`)).json();
    setDepartments(Array.isArray(res) ? res : res?.data || []);
  }, []);

  const handleDelete = async (p: any) => {
    if (!(await confirmAction({ title: `Delete ${[p.first_name, p.last_name].filter(Boolean).join(' ') || 'this employee'}?`, text: 'This also removes their documents and leave records.' }))) return;
    const res: any = await hrApi.deleteProfile(p.id);
    if (res?.error) { showError(res.error); return; }
    fetchProfiles();
  };

  const fetchProfiles = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = { page, per_page: 15 };
      if (search) params.search = search;
      if (filters.department_id) params.department_id = filters.department_id;
      if (filters.employment_type) params.employment_type = filters.employment_type;
      if (filters.employment_status) params.employment_status = filters.employment_status;
      if (filters.lecturer) params.lecturer = filters.lecturer;
      if (filters.unit) params.unit = filters.unit;
      const res: any = await hrApi.getProfiles(params);
      setProfiles(res.data?.data || []);
      setMeta(res.data?.meta || null);
    } finally {
      setLoading(false);
    }
  }, [page, search, filters]);

  useEffect(() => { fetchDeps(); }, [fetchDeps]);
  useEffect(() => { fetchProfiles(); }, [fetchProfiles]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (p: any) => {
    setEditing(p);
    setForm({
      user_id: p.user_id ?? '', first_name: p.first_name || '', last_name: p.last_name || '', phone: p.phone || '', unit: p.unit || '',
      lecturer_accreditation: p.lecturer_accreditation || 'none', employee_number: p.employee_number, department_id: p.department_id ?? '',
      position_title: p.position_title, employment_type: p.employment_type,
      date_of_employment: p.date_of_employment?.slice?.(0, 10) || '',
      contract_start_date: p.contract_start_date?.slice?.(0, 10) || '',
      contract_end_date: p.contract_end_date?.slice?.(0, 10) || '',
      employment_status: p.employment_status, qualification_summary: p.qualification_summary || '',
      emergency_contact_name: p.emergency_contact_name || '', emergency_contact_phone: p.emergency_contact_phone || '',
      notes: p.notes || '',
    });
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    // Empty optional fields are sent as null so the server stores them as empty.
    const payload: any = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v]));
    if (!editing && !payload.employee_number) delete payload.employee_number; // generated
    if (editing) {
      await hrApi.updateProfile(editing.id, payload);
    } else {
      await hrApi.createProfile(payload);
    }
    setDialogOpen(false);
    fetchProfiles();
  };

  const hasFilters = !!search || Object.values(filters).some(Boolean);
  const clearFilters = () => { setSearch(''); setFilters({ department_id: '', employment_type: '', employment_status: '', lecturer: '', unit: '' }); setPage(1); };

  /** Exports every row matching the current filters (not just this page). */
  const exportProfiles = async () => {
    const params: any = { page: 1, per_page: 500 };
    if (search) params.search = search;
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    const res: any = await hrApi.getProfiles(params);
    const rows = (res.data?.data || []).map((p: any) => ({
      'Employee No.': p.employee_number,
      'Name': p.name,
      'Position': p.position_title,
      'Department / Unit': [p.department?.name, p.unit].filter(Boolean).join(' / '),
      'Employment Type': typeLabel(p.employment_type),
      'Lecturer': LECTURER_LABEL[p.lecturer_accreditation] || '',
      'Phone': p.phone || '',
      'Status': p.employment_status,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [14, 28, 26, 30, 16, 18, 16, 12].map((wch) => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Staff');
    XLSX.writeFile(wb, `HR_staff_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  const totalPages = meta?.last_page || 1;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">{isHrUser(user?.roles) ? 'HR Profiles' : 'Staff'}</h1>
          <p className="text-muted-foreground">Manage staff HR records.</p>
        </div>
        <div className="flex gap-2">
          {can('hr', 'create') && (
            <Button variant="outline" asChild>
              <Link href="/operations/hr/import"><Upload className="w-4 h-4 mr-2" />Import</Link>
            </Button>
          )}
          <Button variant="outline" onClick={exportProfiles}><Download className="w-4 h-4 mr-2" />Export</Button>
          <Button onClick={openCreate}><Plus className="w-4 h-4 mr-2" />Add Profile</Button>
        </div>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap gap-3">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input className="pl-10" placeholder="Search by name, employee number, department, position..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            </div>
            <Select value={filters.department_id || 'all'} onValueChange={(v) => { setFilters((f) => ({ ...f, department_id: v === 'all' ? '' : v })); setPage(1); }}>
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="Department" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Departments</SelectItem>
                {departments.map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filters.employment_type || 'all'} onValueChange={(v) => { setFilters((f) => ({ ...f, employment_type: v === 'all' ? '' : v })); setPage(1); }}>
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="Type" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {EMPLOYMENT_TYPES.map((t) => <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filters.employment_status || 'all'} onValueChange={(v) => { setFilters((f) => ({ ...f, employment_status: v === 'all' ? '' : v })); setPage(1); }}>
              <SelectTrigger className="w-[160px]"><SelectValue placeholder="Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {EMPLOYMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={filters.lecturer || 'all'} onValueChange={(v) => { setFilters((f) => ({ ...f, lecturer: v === 'all' ? '' : v })); setPage(1); }}>
              <SelectTrigger className="w-[200px]"><SelectValue placeholder="Lecturers" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All staff</SelectItem>
                <SelectItem value="any">All lecturers (NACTVET + VETA)</SelectItem>
                <SelectItem value="nactvet">NACTVET lecturers</SelectItem>
                <SelectItem value="veta">VETA lecturers</SelectItem>
                <SelectItem value="both">NACTVET &amp; VETA</SelectItem>
                <SelectItem value="none">Not lecturers</SelectItem>
              </SelectContent>
            </Select>
            <Input className="w-[170px]" placeholder="Unit (e.g. Pharmacy)" value={filters.unit} onChange={(e) => { setFilters((f) => ({ ...f, unit: e.target.value })); setPage(1); }} />
            {hasFilters && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee #</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Department / Unit</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8">Loading...</TableCell></TableRow>
              ) : profiles.length === 0 ? (
                <TableRow><TableCell colSpan={8} className="text-center py-8">No profiles</TableCell></TableRow>
              ) : profiles.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono text-xs">{p.employee_number}</TableCell>
                  <TableCell className="font-medium">
                    {p.name || p.user?.name || '-'}
                    {p.lecturer_accreditation && p.lecturer_accreditation !== 'none' && (
                      <Badge className="ml-2 bg-blue-100 text-blue-800 uppercase" variant="secondary">{p.lecturer_accreditation === 'both' ? 'NACTVET+VETA' : p.lecturer_accreditation}</Badge>
                    )}
                  </TableCell>
                  <TableCell>{p.phone || '-'}</TableCell>
                  <TableCell>{[p.department?.name, p.unit].filter(Boolean).join(' / ') || '-'}</TableCell>
                  <TableCell>{p.position_title}</TableCell>
                  <TableCell><Badge variant="outline" className="capitalize">{typeLabel(p.employment_type)}</Badge></TableCell>
                  <TableCell><Badge variant={p.employment_status === 'active' ? 'default' : 'secondary'}>{p.employment_status}</Badge></TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon" asChild>
                      <Link href={`/operations/hr/${p.id}`}><Eye className="w-4 h-4" /></Link>
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(p)}><Edit className="w-4 h-4" /></Button>
                    {can('hr', 'delete') && (
                      <Button variant="ghost" size="icon" className="text-red-600" onClick={() => handleDelete(p)}><Trash2 className="w-4 h-4" /></Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {meta && (
            <div className="py-4 flex items-center justify-between px-4 border-t">
              <div className="text-sm text-muted-foreground">
                Showing {profiles.length ? (meta.current_page - 1) * meta.per_page + 1 : 0} to {Math.min(meta.current_page * meta.per_page, meta.total)} of {meta.total}
              </div>
              <Pagination className="justify-end mx-0 w-auto">
                <PaginationContent>
                  <PaginationItem><PaginationPrevious onClick={() => setPage((p) => Math.max(1, p - 1))} className={page === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'} /></PaginationItem>
                  {Array.from({ length: meta.last_page }).map((_, i) => (
                    <PaginationItem key={i}><PaginationLink onClick={() => setPage(i + 1)} isActive={page === i + 1} className="cursor-pointer">{i + 1}</PaginationLink></PaginationItem>
                  ))}
                  <PaginationItem><PaginationNext onClick={() => setPage((p) => Math.min(meta.last_page, p + 1))} className={page >= meta.last_page ? 'pointer-events-none opacity-50' : 'cursor-pointer'} /></PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing ? 'Edit HR Profile' : 'Add HR Profile'}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="space-y-2"><Label>First Name</Label><Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Last Name</Label><Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="space-y-2"><Label>Employee Number</Label><Input value={form.employee_number} placeholder="Generated if left empty" onChange={(e) => setForm({ ...form, employee_number: e.target.value })} /></div>
            <div className="space-y-2"><Label>Login User ID (optional)</Label><Input value={form.user_id} placeholder="Only if this person has a system login" onChange={(e) => setForm({ ...form, user_id: e.target.value })} disabled={!!editing && !!form.user_id} /></div>
            <div className="space-y-2"><Label>Unit / Section</Label><Input value={form.unit} placeholder="e.g. Clinical Medicine" onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
            <div className="space-y-2"><Label>Lecturer (NACTVET / VETA)</Label>
              <Select value={form.lecturer_accreditation} onValueChange={(v) => setForm({ ...form, lecturer_accreditation: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(LECTURER_LABEL).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Department</Label>
              <Select value={form.department_id ? String(form.department_id) : ''} onValueChange={(v) => setForm({ ...form, department_id: v })}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={String(d.id)}>{d.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Position Title</Label><Input value={form.position_title} onChange={(e) => setForm({ ...form, position_title: e.target.value })} /></div>
            <div className="space-y-2"><Label>Employment Type</Label>
              <Select value={form.employment_type} onValueChange={(v) => setForm({ ...form, employment_type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{EMPLOYMENT_TYPES.map((t) => <SelectItem key={t} value={t}>{typeLabel(t)}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Date of Employment</Label><Input type="date" value={form.date_of_employment} onChange={(e) => setForm({ ...form, date_of_employment: e.target.value })} /></div>
            <div className="space-y-2"><Label>Contract Start</Label><Input type="date" value={form.contract_start_date} onChange={(e) => setForm({ ...form, contract_start_date: e.target.value })} /></div>
            <div className="space-y-2"><Label>Contract End</Label><Input type="date" value={form.contract_end_date} onChange={(e) => setForm({ ...form, contract_end_date: e.target.value })} /></div>
            <div className="space-y-2"><Label>Status</Label>
              <Select value={form.employment_status} onValueChange={(v) => setForm({ ...form, employment_status: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{EMPLOYMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label>Emergency Contact Name</Label><Input value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>Emergency Contact Phone</Label><Input value={form.emergency_contact_phone} onChange={(e) => setForm({ ...form, emergency_contact_phone: e.target.value })} /></div>
            <div className="col-span-2 space-y-2"><Label>Qualification Summary</Label><Textarea value={form.qualification_summary} onChange={(e) => setForm({ ...form, qualification_summary: e.target.value })} /></div>
            <div className="col-span-2 space-y-2"><Label>Notes</Label><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit}>{editing ? 'Save' : 'Create'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}