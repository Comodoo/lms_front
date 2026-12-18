'use client';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { AlertTriangle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

type FieldDef = { key: string; label: string; type?: 'text' | 'email' | 'tel' | 'date' | 'gender' | 'idtype'; optional?: boolean };

const SECTIONS: { title: string; fields: FieldDef[] }[] = [
  {
    title: 'Personal details',
    fields: [
      { key: 'gender', label: 'Gender', type: 'gender' },
      { key: 'date_of_birth', label: 'Date of birth', type: 'date' },
      { key: 'national_id', label: 'National ID / passport / certificate number' },
      { key: 'national_id_type', label: 'ID type', type: 'idtype', optional: true },
    ],
  },
  {
    title: 'Contact',
    fields: [
      { key: 'phone', label: 'Phone number', type: 'tel' },
      { key: 'email', label: 'Email address', type: 'email' },
      { key: 'address', label: 'Address' },
      { key: 'city', label: 'City' },
      { key: 'country', label: 'Country' },
    ],
  },
  {
    title: 'Guardian',
    fields: [
      { key: 'guardian_name', label: 'Guardian name' },
      { key: 'guardian_relationship', label: 'Relationship (e.g. Father, Mother, Uncle)' },
      { key: 'guardian_phone', label: 'Guardian phone', type: 'tel' },
      { key: 'guardian_email', label: 'Guardian email', type: 'email', optional: true },
      { key: 'guardian_address', label: 'Guardian address' },
    ],
  },
];

const homeFor = (role?: string) =>
  role === 'admin' ? '/admin'
  : role === 'instructor' ? '/instructor'
  : role === 'accountant' ? '/accountant/dashboard'
  : role === 'operations' ? '/operations/dashboard'
  : '/dashboard';

export default function CompleteProfilePage() {
  const router = useRouter();
  const { user, isAuthenticated, isLoading, refreshProfile, logout } = useAuth();

  const [values, setValues] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState<string[]>([]);
  const [summary, setSummary] = useState<{ name: string; number: string; program: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) router.replace('/login');
  }, [isLoading, isAuthenticated, router]);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    if (user?.mustChangePassword) {
      router.replace('/change-password');
      return;
    }
    let cancelled = false;
    apiClient
      .getStudentProfile()
      .then((data) => {
        if (cancelled) return;
        // Nothing left to fill in: go to the portal.
        if (data.missing.length === 0) {
          router.replace(homeFor(user?.role));
          return;
        }
        const initial: Record<string, string> = {};
        for (const section of SECTIONS) {
          for (const f of section.fields) {
            const v = data.registration[f.key];
            initial[f.key] = v ? String(v).slice(0, f.type === 'date' ? 10 : undefined) : '';
          }
        }
        setValues(initial);
        setMissing(data.missing);
        setSummary({
          name: [data.registration.first_name, data.registration.last_name].filter(Boolean).join(' '),
          number: data.registration.registration_number ?? '',
          program: data.registration.program_name ?? '',
        });
        setLoading(false);
      })
      .catch(() => {
        // Staff, or no registration to complete.
        if (!cancelled) router.replace(homeFor(user?.role));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isAuthenticated]);

  const set = (key: string, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSaving(true);
    try {
      const body: Record<string, string | null> = {};
      for (const section of SECTIONS) for (const f of section.fields) body[f.key] = values[f.key]?.trim() || null;
      await apiClient.updateStudentProfile(body);
      await refreshProfile();
      router.replace(homeFor(user?.role));
    } catch (err: any) {
      if (err?.errors) {
        const mapped: Record<string, string> = {};
        for (const [k, msgs] of Object.entries(err.errors as Record<string, string[]>)) mapped[k] = msgs[0];
        setFieldErrors(mapped);
      }
      setError(err?.message || 'Could not save your details. Please check the fields marked below.');
      setSaving(false);
    }
  };

  if (isLoading || !isAuthenticated || loading) return null;

  const renderField = (f: FieldDef) => {
    const isMissing = missing.includes(f.key);
    return (
      <div key={f.key} className="space-y-1.5">
        <Label htmlFor={f.key}>
          {f.label}
          {!f.optional && <span className="text-red-600"> *</span>}
          {isMissing && !f.optional && <span className="ml-2 text-xs font-normal text-amber-600">to fill in</span>}
        </Label>
        {f.type === 'gender' ? (
          <Select value={values[f.key] || undefined} onValueChange={(v) => set(f.key, v)}>
            <SelectTrigger id={f.key}>
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="male">Male</SelectItem>
              <SelectItem value="female">Female</SelectItem>
              <SelectItem value="other">Other</SelectItem>
            </SelectContent>
          </Select>
        ) : f.type === 'idtype' ? (
          <Select value={values[f.key] || undefined} onValueChange={(v) => set(f.key, v)}>
            <SelectTrigger id={f.key}>
              <SelectValue placeholder="Select" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="national_id">National ID</SelectItem>
              <SelectItem value="passport">Passport</SelectItem>
              <SelectItem value="birth_certificate">Birth certificate</SelectItem>
            </SelectContent>
          </Select>
        ) : (
          <Input
            id={f.key}
            type={f.type ?? 'text'}
            value={values[f.key] ?? ''}
            onChange={(e) => set(f.key, e.target.value)}
            max={f.type === 'date' ? new Date().toISOString().slice(0, 10) : undefined}
            aria-invalid={!!fieldErrors[f.key]}
          />
        )}
        {fieldErrors[f.key] && <p className="text-xs text-red-600">{fieldErrors[f.key]}</p>}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-muted/30">
      <Card className="w-full max-w-3xl">
        <CardHeader>
          <CardTitle>Complete your details</CardTitle>
          <CardDescription>
            {summary?.name ? <strong>{summary.name}</strong> : 'Your'} record was set up by the college and some information is still
            empty. Please fill in everything marked <span className="text-red-600">*</span> before you continue.
            {summary?.number && (
              <span className="block mt-1">
                Registration number: {summary.number}
                {summary.program ? ` · ${summary.program}` : ''}
              </span>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-8">
            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>Not saved</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {SECTIONS.map((section) => (
              <section key={section.title} className="space-y-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{section.title}</h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{section.fields.map(renderField)}</div>
              </section>
            ))}
            <div className="flex items-center justify-between gap-3">
              <Button type="button" variant="ghost" onClick={() => logout()}>
                Sign out
              </Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save and continue'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
