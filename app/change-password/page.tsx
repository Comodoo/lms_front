'use client';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/lib/auth-context';
import { AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const homeFor = (role?: string) =>
  role === 'admin' ? '/admin'
  : role === 'instructor' ? '/instructor'
  : role === 'accountant' ? '/accountant/dashboard'
  : role === 'operations' ? '/operations/dashboard'
  : '/dashboard';

export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, changePassword, logout } = useAuth();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/login');
  }, [isLoading, isAuthenticated, router]);

  // Someone who does not need to change it has no business here.
  useEffect(() => {
    if (!isLoading && isAuthenticated && user && !user.mustChangePassword && !saving) {
      router.replace(homeFor(user.role));
    }
  }, [isLoading, isAuthenticated, user, saving, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (next.length < 8) return setError('The new password must be at least 8 characters.');
    if (next !== confirm) return setError('The new password and its confirmation do not match.');
    if (next === current) return setError('The new password must be different from the current one.');

    setSaving(true);
    const result = await changePassword(current, next);
    if (result.success) {
      // Missing personal details come next, before the student can use the portal.
      router.replace(user?.profileMissing && user.profileMissing.length > 0 ? '/complete-profile' : homeFor(user?.role));
    } else {
      setError(result.message);
      setSaving(false);
    }
  };

  if (isLoading || !isAuthenticated) return null;

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Choose your own password</CardTitle>
          <CardDescription>
            You signed in with the default password. For your security, set a new one before you continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-2">
              <Label htmlFor="current">Current (default) password</Label>
              <Input id="current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="next">New password</Label>
              <Input id="next" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} />
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm">Confirm new password</Label>
              <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
            </div>
            <Button type="submit" className="w-full" disabled={saving}>
              {saving ? 'Saving...' : 'Change password and continue'}
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => logout()}>
              Sign out
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
