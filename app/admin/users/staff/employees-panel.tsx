'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { KeyRound, Search, UserCheck, UserPlus, Users } from 'lucide-react';
import { staffApi, RoleRecord, describeApiError } from '@/lib/api';
import { DEFAULT_STAFF_PASSWORD } from '@/lib/registration-status';
import { useAuth } from '@/lib/auth-context';
import { toast } from 'sonner';

/**
 * Every employee on record in HR, with only what is needed to manage access: whether they can sign in,
 * under which account type and roles, and a password reset. Full employee details stay in HR.
 */
export function EmployeesPanel({ roles, onChanged }: { roles: RoleRecord[]; onChanged?: () => void }) {
  const { can } = useAuth();
  const canGrant = can('staff', 'create');
  const canReset = can('staff', 'update');

  const [summary, setSummary] = useState({ total: 0, with_access: 0, without_access: 0 });
  const [rows, setRows] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [search, setSearch] = useState('');
  const [access, setAccess] = useState('all');
  const [loading, setLoading] = useState(true);

  const [target, setTarget] = useState<any | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('instructor');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res: any = await staffApi.getEmployees({ page, per_page: 10, search, access: access === 'all' ? '' : access });
      if (res?.error) throw new Error(res.error);
      const body = res?.data ?? {};
      if (body.summary) setSummary(body.summary);
      setRows(body.employees?.data || []);
      setLastPage(body.employees?.last_page || 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : describeApiError(e));
    } finally {
      setLoading(false);
    }
  }, [page, search, access]);

  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  useEffect(() => { setPage(1); }, [search, access]);

  const needsRoles = role === 'admin' || role === 'operations';

  const openGrant = (row: any) => {
    setTarget(row);
    setEmail('');
    setRole('instructor');
    setRoleIds([]);
    setError(null);
  };

  const submitGrant = async () => {
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      const res: any = await staffApi.grantAccess(target.id, { email, role, role_ids: roleIds });
      if (res?.error) throw new Error(res.error);
      toast.success(`Access created. Default password: ${DEFAULT_STAFF_PASSWORD} (changed at first login)`);
      setTarget(null);
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : describeApiError(e));
    } finally {
      setSaving(false);
    }
  };

  const resetPassword = async (row: any) => {
    if (!row.user) return;
    if (!confirm(`Reset the password for ${row.first_name} ${row.last_name} to the default?`)) return;
    try {
      const res: any = await staffApi.resetPassword(row.user.id);
      if (res?.error) throw new Error(res.error);
      toast.success(`Password reset to ${DEFAULT_STAFF_PASSWORD}. They must change it at next login.`);
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : describeApiError(e));
    }
  };

  const stat = (label: string, value: number, icon: React.ReactNode) => (
    <Card>
      <CardContent className="pt-6 flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-3xl font-bold">{value}</p>
        </div>
        {icon}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4 mt-10">
      <div>
        <h2 className="text-2xl font-bold">Employees &amp; System Access</h2>
        <p className="text-muted-foreground">
          All employees on record in HR. Give access to those who need to sign in, and reset passwords. Full details are managed in HR.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {stat('Total employees', summary.total, <Users className="h-6 w-6 text-muted-foreground" />)}
        {stat('With system access', summary.with_access, <UserCheck className="h-6 w-6 text-green-600" />)}
        {stat('Without access', summary.without_access, <UserPlus className="h-6 w-6 text-amber-600" />)}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input className="pl-10 h-9" placeholder="Search name, phone, position or employee no..." value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={access} onValueChange={setAccess}>
              <SelectTrigger className="h-9 w-full sm:w-[200px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All employees</SelectItem>
                <SelectItem value="with">With system access</SelectItem>
                <SelectItem value="without">Without access</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Employee</TableHead>
                <TableHead>Position</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>System access</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={5} className="text-center py-6 text-muted-foreground">Loading...</TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={5} className="text-center py-6 text-muted-foreground">No employees found.</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <div className="font-medium">{r.first_name} {r.last_name}</div>
                    <div className="text-xs text-muted-foreground">{r.employee_number}</div>
                  </TableCell>
                  <TableCell>
                    <div>{r.position_title || '—'}</div>
                    {r.unit && <div className="text-xs text-muted-foreground">{r.unit}</div>}
                  </TableCell>
                  <TableCell>{r.phone || '—'}</TableCell>
                  <TableCell>
                    {r.has_access ? (
                      <div className="space-y-1">
                        <div className="text-sm">{r.user?.email}</div>
                        <div className="flex flex-wrap gap-1">
                          <Badge variant="secondary" className="capitalize">{r.user?.role}</Badge>
                          {(r.user?.roles || []).map((ro: any) => <Badge key={ro.id} variant="outline">{ro.name}</Badge>)}
                          {r.user?.must_change_password && <Badge variant="outline" className="text-amber-700 border-amber-300">Default password</Badge>}
                        </div>
                      </div>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">No access</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.has_access ? (
                      canReset && (
                        <Button size="sm" variant="outline" onClick={() => resetPassword(r)}>
                          <KeyRound className="w-4 h-4 mr-1" /> Reset password
                        </Button>
                      )
                    ) : (
                      canGrant && (
                        <Button size="sm" onClick={() => openGrant(r)}>
                          <UserPlus className="w-4 h-4 mr-1" /> Give access
                        </Button>
                      )
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {lastPage > 1 && (
            <div className="flex items-center justify-between p-3 border-t text-sm">
              <span className="text-muted-foreground">Page {page} of {lastPage}</span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Give system access — {target?.first_name} {target?.last_name}</DialogTitle>
            <DialogDescription>
              Creates a login with the default password <strong>{DEFAULT_STAFF_PASSWORD}</strong>. They must change it at first login.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="space-y-2">
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@zmc.ac.tz" />
            </div>
            <div className="space-y-2">
              <Label>Account type</Label>
              <Select value={role} onValueChange={setRole}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="instructor">Instructor</SelectItem>
                  <SelectItem value="accountant">Accountant</SelectItem>
                  <SelectItem value="operations">Operations &amp; Planning</SelectItem>
                  <SelectItem value="admin">Administrator</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Roles{needsRoles ? ' (required)' : ' (optional)'}</Label>
              <div className="max-h-40 overflow-y-auto rounded-md border p-2 space-y-1">
                {roles.map((ro) => (
                  <label key={ro.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={roleIds.includes(ro.id)}
                      onCheckedChange={(c) => setRoleIds((prev) => (c ? [...prev, ro.id] : prev.filter((x) => x !== ro.id)))}
                    />
                    {ro.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
            <Button onClick={submitGrant} disabled={saving || !email || (needsRoles && roleIds.length === 0)}>
              {saving ? 'Creating...' : 'Create access'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
