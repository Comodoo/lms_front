'use client';

import { confirmAction } from '@/lib/confirm';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/shared/password-input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Search, Filter, MoreVertical, Edit, Trash2, UserPlus, Shield, Mail, Check, X, UserCog, KeyRound } from 'lucide-react';
import { DEFAULT_STAFF_PASSWORD } from '@/lib/registration-status';
import { staffApi, hrApi, rolesApi, RoleRecord, Paginated, describeApiError } from '@/lib/api';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { usePermissionGuard } from '@/lib/use-permission';

interface Staff {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
  phone: string;
  created_at: string;
  roles?: { id: string; name: string }[];
  // Set for HR employees that have no login yet (shown in the same table)
  hrProfileId?: number;
  position?: string;
}

const PASSWORD_RULES = {
  minLength: (p: string) => p.length >= 8,
  hasUpper: (p: string) => /[A-Z]/.test(p),
  hasLower: (p: string) => /[a-z]/.test(p),
  hasNumber: (p: string) => /[0-9]/.test(p),
  hasSymbol: (p: string) => /[^A-Za-z0-9]/.test(p),
};

export default function AdminStaffPage() {
  const router = useRouter();
  const { can } = useAuth();
  const guardCreate = usePermissionGuard('staff', 'create');
  const guardUpdate = usePermissionGuard('staff', 'update');
  const guardDelete = usePermissionGuard('staff', 'delete');
  const guardAssign = usePermissionGuard('roles', 'assign');
  const [mounted, setMounted] = useState(false);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  // Server-side pagination (Load More)
  const [hasMore, setHasMore] = useState(false);
  const [nextPage, setNextPage] = useState(2);
  const PER_PAGE = 50;

  // Modal states
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [employees, setEmployees] = useState<Staff[]>([]);
  const [grantProfileId, setGrantProfileId] = useState<number | null>(null);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);

  // Form states
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    role: 'instructor',
    password: '',
    password_confirmation: '',
    use_default_password: true,
    role_ids: [] as string[],
  });

  const [formError, setFormError] = useState<string | null>(null);

  // Dynamic role assignment
  const [allRoles, setAllRoles] = useState<RoleRecord[]>([]);
  const [assignRoleOpen, setAssignRoleOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<Staff | null>(null);
  const [assignRoleIds, setAssignRoleIds] = useState<string[]>([]);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [assignSaving, setAssignSaving] = useState(false);

  useEffect(() => {
    setMounted(true);
    fetchStaff();
    fetchEmployees();
  }, []);

  // Re-run when permissions are known, so the full role list is there when the form opens.
  useEffect(() => {
    fetchRoles();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can]);

  const fetchRoles = async () => {
    // The role picker is only meaningful with roles.view; without it the
    // "Manage Roles" entry point is hidden anyway.
    if (!can('roles', 'view')) return;
    try {
      const res: any = await rolesApi.getAll();
      if (res.data) {
        setAllRoles(res.data as unknown as RoleRecord[]);
      }
    } catch (err) {
      console.error('Failed to fetch roles:', err);
    }
  };

  const fetchStaff = async (reset = true) => {
    setIsLoading(true);
    try {
      const page = reset ? 1 : nextPage;
      const res: any = await staffApi.getAll(undefined, { page, per_page: PER_PAGE });
      const data = res.data as unknown as Paginated<Staff> | undefined;

      if (reset) {
        setStaffList(data?.data ?? []);
        setNextPage(2);
      } else {
        setStaffList(prev => [...(prev ?? []), ...(data?.data ?? [])]);
        setNextPage(page + 1);
      }
      setHasMore(!!data && data.current_page < data.last_page);
    } catch (err) {
      console.error('Failed to fetch staff:', err);
    } finally {
      setIsLoading(false);
    }
  };

  // HR employees without a login appear in the same table, so one list covers everyone.
  const fetchEmployees = async () => {
    try {
      const res: any = await staffApi.getEmployees({ access: 'without', per_page: 100 });
      const list = res?.data?.employees?.data ?? [];
      setEmployees(list.map((e: any) => ({
        id: `hr-${e.id}`,
        hrProfileId: e.id,
        first_name: e.first_name || '',
        last_name: e.last_name || '',
        email: '',
        role: '',
        phone: e.phone || '',
        created_at: '',
        position: e.position_title || '',
      })));
    } catch {
      setEmployees([]);
    }
  };

  const loadMore = () => fetchStaff(false);

  const resetForm = () => {
    setForm({
      first_name: '',
      last_name: '',
      email: '',
      phone: '',
      role: 'instructor',
      password: '',
      password_confirmation: '',
      use_default_password: true,
      role_ids: [],
    });
    setFormError(null);
  };

  const openCreate = () => {
    resetForm();
    setGrantProfileId(null);
    setIsCreateOpen(true);
  };

  const openGrant = (e: Staff) => {
    resetForm();
    setForm(prev => ({ ...prev, first_name: e.first_name, last_name: e.last_name, phone: e.phone || '', use_default_password: true }));
    setGrantProfileId(e.hrProfileId ?? null);
    setIsCreateOpen(true);
  };

  const handleDeleteEmployee = async (e: Staff) => {
    if (!(await confirmAction({ title: `Delete ${e.first_name} ${e.last_name}?`, text: 'They will be removed from HR. This cannot be undone.' }))) return;
    const res: any = await hrApi.deleteProfile(e.hrProfileId!);
    if (res?.error) toast.error(describeApiError(res));
    else { toast.success('Employee deleted'); fetchEmployees(); }
  };

  const handleResetPassword = async (staff: Staff) => {
    if (!(await confirmAction({ title: 'Reset password?', text: `${staff.first_name} ${staff.last_name}'s password will be set to ${DEFAULT_STAFF_PASSWORD} and must be changed at next login.`, confirmText: 'Yes, reset it', danger: false }))) return;
    const res: any = await staffApi.resetPassword(staff.id);
    if (res?.error) toast.error(describeApiError(res));
    else toast.success(`Password reset to ${DEFAULT_STAFF_PASSWORD}. It must be changed at next login.`);
  };

  const openEdit = (staff: Staff) => {
    resetForm();
    setForm(prev => ({
      ...prev,
      first_name: staff.first_name,
      last_name: staff.last_name,
      email: staff.email,
      phone: staff.phone || '',
      role: staff.role,
      use_default_password: true, // For edit, we don't change password by default
    }));
    setSelectedStaff(staff);
    setIsEditOpen(true);
  };

  const handleCreateSubmit = async () => {
    if (!guardCreate()) return;
    setFormError(null);
    if ((form.role === 'admin' || form.role === 'operations') && form.role_ids.length === 0) {
      setFormError('Choose at least one role: it decides what this person can do in the panel.');
      return;
    }
    if (!form.use_default_password) {
      if (form.password !== form.password_confirmation) {
        setFormError('Passwords do not match');
        return;
      }
      const isValid = Object.values(PASSWORD_RULES).every(rule => rule(form.password));
      if (!isValid) {
        setFormError('Password does not meet all policy requirements');
        return;
      }
    }

    try {
      const res: any = grantProfileId
        ? await staffApi.grantAccess(grantProfileId, { email: form.email, role: form.role, role_ids: form.role_ids })
        : await staffApi.create(form);
      if (res.error) {
        setFormError(describeApiError(res));
        return;
      }
      await Promise.all([fetchStaff(), fetchEmployees()]);
      setIsCreateOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'An error occurred');
    }
  };

  const handleEditSubmit = async () => {
    if (!selectedStaff) return;
    if (!guardUpdate()) return;
    setFormError(null);
    
    const payload: any = {
      first_name: form.first_name,
      last_name: form.last_name,
      email: form.email,
      phone: form.phone,
      role: form.role,
    };

    if (!form.use_default_password && form.password) {
      if (form.password !== form.password_confirmation) {
        setFormError('Passwords do not match');
        return;
      }
      const isValid = Object.values(PASSWORD_RULES).every(rule => rule(form.password));
      if (!isValid) {
        setFormError('Password does not meet all policy requirements');
        return;
      }
      payload.password = form.password;
      payload.password_confirmation = form.password_confirmation;
    }

    try {
      const res: any = await staffApi.update(selectedStaff.id, payload);
      if (res.error) {
        setFormError(describeApiError(res));
        return;
      }
      await fetchStaff();
      setIsEditOpen(false);
    } catch (err: any) {
      setFormError(err.message || 'An error occurred');
    }
  };

  const handleDelete = async (id: string) => {
    if (!guardDelete()) return;
    if (await confirmAction({ title: 'Delete this staff member?', text: 'Their login is removed. Their HR record is kept.' })) {
      const res = await staffApi.delete(id);
      if (res.error) {
        toast.error(describeApiError(res));
        return;
      }
      fetchStaff();
    }
  };

  const filteredStaff = [...staffList, ...employees].filter(s => {
    const matchesSearch = `${s.first_name} ${s.last_name}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.role.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          (s.position || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesRole = roleFilter === 'all' || s.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  const totalPages = Math.ceil(filteredStaff.length / itemsPerPage);
  const paginatedStaff = filteredStaff.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Reset to first page when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, roleFilter]);

  if (!mounted) return null;

  const PasswordPolicy = () => (
    <div className="text-[10px] space-y-1 mt-2 p-2 bg-muted/50 rounded-md">
      <p className="font-semibold mb-1">Password Policy:</p>
      <div className="flex gap-4">
        <div>
          <p className="flex items-center gap-1">
            {PASSWORD_RULES.minLength(form.password) ? <Check className="w-3 h-3 text-green-500" /> : <X className="w-3 h-3 text-red-500" />}
            At least 8 characters
          </p>
          <p className="flex items-center gap-1">
            {PASSWORD_RULES.hasUpper(form.password) ? <Check className="w-3 h-3 text-green-500" /> : <X className="w-3 h-3 text-red-500" />}
            One uppercase letter
          </p>
          <p className="flex items-center gap-1">
            {PASSWORD_RULES.hasLower(form.password) ? <Check className="w-3 h-3 text-green-500" /> : <X className="w-3 h-3 text-red-500" />}
            One lowercase letter
          </p>
        </div>
        <div>
          <p className="flex items-center gap-1">
            {PASSWORD_RULES.hasNumber(form.password) ? <Check className="w-3 h-3 text-green-500" /> : <X className="w-3 h-3 text-red-500" />}
            One number
          </p>
          <p className="flex items-center gap-1">
            {PASSWORD_RULES.hasSymbol(form.password) ? <Check className="w-3 h-3 text-green-500" /> : <X className="w-3 h-3 text-red-500" />}
            One special character
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-2">Staff Management</h1>
          <p className="text-muted-foreground">Manage instructors, administrators, and accountants</p>
        </div>
        <Button onClick={openCreate}>
          <UserPlus className="w-4 h-4 mr-2" />
          Add Staff Member
        </Button>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search staff by name, email or role..."
                value={searchTerm || ''}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10 h-9"
              />
            </div>
            <div className="w-[180px]">
              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="h-9">
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4" />
                    <SelectValue placeholder="Filter by Role" />
                  </div>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="instructor">Instructor</SelectItem>
                  <SelectItem value="operations">Operations &amp; Planning</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Dynamic Roles</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : paginatedStaff.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    No staff found
                  </TableCell>
                </TableRow>
              ) : (
                paginatedStaff.map((staff) => staff.hrProfileId ? (
                  <TableRow key={staff.id}>
                    <TableCell className="font-medium">
                      {staff.first_name} {staff.last_name}
                      {staff.position && <div className="text-xs font-normal text-muted-foreground">{staff.position}</div>}
                    </TableCell>
                    <TableCell><Badge variant="outline" className="text-muted-foreground">No access</Badge></TableCell>
                    <TableCell><span className="text-sm text-muted-foreground">—</span></TableCell>
                    <TableCell><span className="text-sm text-muted-foreground">—</span></TableCell>
                    <TableCell className="text-muted-foreground text-sm">{staff.phone || '-'}</TableCell>
                    <TableCell className="text-right">
                      {can('staff', 'create') && (
                        <Button size="sm" onClick={() => openGrant(staff)}>
                          <UserPlus className="w-4 h-4 mr-1" /> Give access
                        </Button>
                      )}
                      {can('hr', 'delete') && (
                        <Button size="icon" variant="ghost" className="text-red-600 ml-1" onClick={() => handleDeleteEmployee(staff)}>
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow key={staff.id}>
                    <TableCell className="font-medium">{staff.first_name} {staff.last_name}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Shield className="w-3.5 h-3.5 text-blue-500" />
                        <span className="text-sm capitalize">{staff.role}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {(staff.roles || []).length === 0 ? (
                          <span className="text-sm text-muted-foreground">—</span>
                        ) : (
                          staff.roles!.map((role) => (
                            <Badge key={role.id} variant="outline" className="text-xs">
                              {role.name}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Mail className="w-3.5 h-3.5" />
                        <span className="text-sm">{staff.email}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {staff.phone || '-'}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          <DropdownMenuItem onClick={() => openEdit(staff)}>
                            <Edit className="w-4 h-4 mr-2" />
                            Edit Staff
                          </DropdownMenuItem>
                          {can('roles', 'assign') && (
                          <DropdownMenuItem onClick={() => {
                            setAssignTarget(staff);
                            setAssignRoleIds((staff.roles || []).map(r => r.id));
                            setAssignError(null);
                            setAssignRoleOpen(true);
                          }}>
                            <UserCog className="w-4 h-4 mr-2" />
                            Manage Roles
                          </DropdownMenuItem>
                          )}
                          {can('staff', 'update') && (
                            <DropdownMenuItem onClick={() => handleResetPassword(staff)}>
                              <KeyRound className="w-4 h-4 mr-2" />
                              Reset Password
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onClick={() => handleDelete(staff.id)}>
                            <Trash2 className="w-4 h-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          
            <div className="py-4 border-t flex items-center justify-between px-4">
              <div className="text-sm text-muted-foreground">
                Showing {paginatedStaff.length > 0 ? (currentPage - 1) * itemsPerPage + 1 : 0} to {Math.min(currentPage * itemsPerPage, filteredStaff.length)} of {filteredStaff.length} entries
              </div>
              <Pagination className="justify-end mx-0 w-auto">
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious 
                      onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                      className={currentPage === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                  {Array.from({ length: Math.max(1, totalPages) }).map((_, i) => (
                    <PaginationItem key={i}>
                      <PaginationLink 
                        onClick={() => setCurrentPage(i + 1)}
                        isActive={currentPage === i + 1}
                        className="cursor-pointer"
                      >
                        {i + 1}
                      </PaginationLink>
                    </PaginationItem>
                  ))}
                  <PaginationItem>
                    <PaginationNext 
                      onClick={() => setCurrentPage(p => Math.min(Math.max(1, totalPages), p + 1))}
                      className={currentPage >= Math.max(1, totalPages) ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                    />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>

            {hasMore && (
              <div className="py-3 flex justify-center border-t">
                <Button variant="outline" onClick={loadMore} disabled={isLoading}>
                  {isLoading ? 'Loading...' : 'Load More'}
                </Button>
              </div>
            )}
        </CardContent>
      </Card>

      {/* Create Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create Staff Member</DialogTitle>
            <DialogDescription>Add a new instructor, admin, or accountant to the system.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {formError && <div className="text-red-500 text-sm p-2 bg-red-50 rounded-md">{formError}</div>}
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>First Name</Label>
                <Input value={form.first_name} onChange={e => setForm({...form, first_name: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Last Name</Label>
                <Input value={form.last_name} onChange={e => setForm({...form, last_name: e.target.value})} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Phone (Optional)</Label>
                <Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({...form, role: v})}>
                <SelectTrigger>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="instructor">Instructor</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                  <SelectItem value="operations">Operations &amp; Planning</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>
                Roles &amp; permissions
                {(form.role === 'admin' || form.role === 'operations') && <span className="text-red-500"> *</span>}
              </Label>
              <p className="text-xs text-muted-foreground">
                Administrator and Operations accounts can only do what their roles allow. Instructor and Accountant accounts use their own portal and do not need one.
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto rounded-md border p-2">
                {allRoles.length === 0 ? (
                  <p className="p-2 text-sm text-muted-foreground">
                    {can('roles', 'view') ? 'No roles found.' : 'You need the roles.view permission to choose roles.'}
                  </p>
                ) : (
                  allRoles.map((r) => (
                    <label key={r.id} className="flex cursor-pointer items-start gap-3 rounded-md p-2 hover:bg-muted/50">
                      <Checkbox
                        className="mt-0.5"
                        checked={form.role_ids.includes(r.id)}
                        onCheckedChange={(on) =>
                          setForm({ ...form, role_ids: on ? [...form.role_ids, r.id] : form.role_ids.filter((id) => id !== r.id) })
                        }
                      />
                      <span>
                        <span className="text-sm font-medium">{r.name}</span>
                        {r.description && <span className="block text-xs text-muted-foreground">{r.description}</span>}
                      </span>
                    </label>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t mt-4">
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="default-pass" 
                  checked={form.use_default_password}
                  onCheckedChange={(checked) => setForm({...form, use_default_password: checked as boolean})}
                />
                <label htmlFor="default-pass" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Assign default password ({DEFAULT_STAFF_PASSWORD}) — they must change it at first login
                </label>
              </div>

              {!form.use_default_password && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Custom Password</Label>
                      <PasswordInput value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
                    </div>
                    <div className="space-y-2">
                      <Label>Confirm Password</Label>
                      <PasswordInput value={form.password_confirmation} onChange={e => setForm({...form, password_confirmation: e.target.value})} />
                    </div>
                  </div>
                  <PasswordPolicy />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
            <Button onClick={handleCreateSubmit}>Create Staff</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit Staff Member</DialogTitle>
            <DialogDescription>Update staff details. Leave password unchecked to keep current.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {formError && <div className="text-red-500 text-sm p-2 bg-red-50 rounded-md">{formError}</div>}
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>First Name</Label>
                <Input value={form.first_name} onChange={e => setForm({...form, first_name: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Last Name</Label>
                <Input value={form.last_name} onChange={e => setForm({...form, last_name: e.target.value})} />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Email</Label>
                <Input type="email" value={form.email} onChange={e => setForm({...form, email: e.target.value})} />
              </div>
              <div className="space-y-2">
                <Label>Phone (Optional)</Label>
                <Input value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Role</Label>
              <Select value={form.role} onValueChange={(v) => setForm({...form, role: v})}>
                <SelectTrigger>
                  <SelectValue placeholder="Select role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="instructor">Instructor</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                  <SelectItem value="operations">Operations &amp; Planning</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-4 pt-2 border-t mt-4">
              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="edit-pass" 
                  checked={!form.use_default_password}
                  onCheckedChange={(checked) => setForm({...form, use_default_password: !checked, password: '', password_confirmation: ''})}
                />
                <label htmlFor="edit-pass" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Update Password
                </label>
              </div>

              {!form.use_default_password && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>New Password</Label>
                      <PasswordInput value={form.password} onChange={e => setForm({...form, password: e.target.value})} />
                    </div>
                    <div className="space-y-2">
                      <Label>Confirm Password</Label>
                      <PasswordInput value={form.password_confirmation} onChange={e => setForm({...form, password_confirmation: e.target.value})} />
                    </div>
                  </div>
                  <PasswordPolicy />
                </div>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>Cancel</Button>
            <Button onClick={handleEditSubmit}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    {/* Manage Roles Dialog */}
      <Dialog open={assignRoleOpen} onOpenChange={setAssignRoleOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Manage Roles — {assignTarget ? `${assignTarget.first_name} ${assignTarget.last_name}` : ''}</DialogTitle>
            <DialogDescription>
              Assign dynamic roles that grant admin-panel permissions. Permissions across all roles are combined.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {assignError && <div className="text-red-500 text-sm p-2 bg-red-50 rounded-md">{assignError}</div>}
            <div className="grid grid-cols-1 gap-3">
              {allRoles.map((role) => {
                const checked = assignRoleIds.includes(role.id);
                return (
                  <div key={role.id} className="flex items-center justify-between border rounded-lg p-3">
                    <div>
                      <div className="text-sm font-medium flex items-center gap-2">
                        {role.name}
                        {role.is_system && (
                          <Badge variant="outline" className="text-[10px]">system</Badge>
                        )}
                      </div>
                      {role.description && (
                        <p className="text-xs text-muted-foreground mt-0.5">{role.description}</p>
                      )}
                    </div>
                    <Switch
                      checked={checked}
                      onCheckedChange={(on) =>
                        setAssignRoleIds((prev) =>
                          on ? [...prev, role.id] : prev.filter((id) => id !== role.id)
                        )
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAssignRoleOpen(false)}>Cancel</Button>
            <Button
              disabled={assignSaving}
              onClick={async () => {
                if (!assignTarget) return;
                // Guarded here as well as on the menu item: a hidden menu entry
                // is not a guard.
                if (!guardAssign()) {
                  setAssignError("You don't have permission to assign roles.");
                  return;
                }
                setAssignSaving(true);
                setAssignError(null);
                try {
                  const res: any = await rolesApi.assignRoles(assignTarget.id, assignRoleIds);
                  if (res.error) {
                    setAssignError(describeApiError(res));
                    return;
                  }
                  await fetchStaff();
                  setAssignRoleOpen(false);
                  // The backend now holds new permissions for this user. Tell
                  // them, because they will not see the change until their tab
                  // regains focus or they reload.
                  toast.success('Roles updated', {
                    description:
                      'The new permissions apply the next time that user loads the app or returns to their tab.',
                  });
                } catch (err: any) {
                  setAssignError(err.message || 'Failed to update roles');
                } finally {
                  setAssignSaving(false);
                }
              }}
            >
              {assignSaving ? 'Saving...' : 'Save Roles'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
