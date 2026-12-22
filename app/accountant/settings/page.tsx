'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/shared/password-input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { User, Lock, CheckCircle, AlertCircle, Save } from 'lucide-react';
import { authApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

type Message = { type: 'success' | 'error'; text: string };

const emptyPasswords = { currentPassword: '', newPassword: '', confirmPassword: '' };

export default function AccountantSettingsPage() {
  const { user, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('profile');
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profile, setProfile] = useState({ firstName: '', lastName: '', phone: '' });
  const [passwords, setPasswords] = useState(emptyPasswords);

  // Load the saved values, so saving never overwrites them with blanks.
  useEffect(() => {
    authApi.me().then((res: any) => {
      const saved = res.data?.user;
      if (!saved) {
        setMessage({ type: 'error', text: res.error || 'Could not load your profile' });
        return;
      }
      setProfile({ firstName: saved.first_name || '', lastName: saved.last_name || '', phone: saved.phone || '' });
      setProfileLoaded(true);
    });
  }, []);

  const saveProfile = async () => {
    const res: any = await authApi.updateProfile({
      first_name: profile.firstName.trim(),
      last_name: profile.lastName.trim(),
      phone: profile.phone.trim() || null,
    });
    if (res.error) return setMessage({ type: 'error', text: res.error });
    await refreshProfile();
    setMessage({ type: 'success', text: 'Profile saved' });
  };

  const savePassword = async () => {
    if (passwords.newPassword !== passwords.confirmPassword) {
      return setMessage({ type: 'error', text: 'The new passwords do not match' });
    }
    const res: any = await authApi.changePassword({
      current_password: passwords.currentPassword,
      password: passwords.newPassword,
      password_confirmation: passwords.confirmPassword,
    });
    if (res.error) return setMessage({ type: 'error', text: res.error });
    setPasswords(emptyPasswords);
    setMessage({ type: 'success', text: 'Password changed' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    await (activeTab === 'profile' ? saveProfile() : savePassword());
    setIsSaving(false);
  };

  const canSave =
    activeTab === 'profile'
      ? profileLoaded && !!profile.firstName.trim() && !!profile.lastName.trim()
      : !!passwords.currentPassword && passwords.newPassword.length >= 8 && !!passwords.confirmPassword;

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Account Settings</h1>
          <p className="text-muted-foreground">Manage your profile and password</p>
        </div>
        <Button type="submit" disabled={isSaving || !canSave}>
          <Save className="h-4 w-4 mr-2" />
          {isSaving ? 'Saving...' : activeTab === 'profile' ? 'Save Profile' : 'Change Password'}
        </Button>
      </div>

      {message && (
        <div role="status" className={`flex items-center gap-2 text-sm font-medium ${message.type === 'success' ? 'text-green-600' : 'text-red-600'}`}>
          {message.type === 'success' ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {message.text}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={(tab) => { setActiveTab(tab); setMessage(null); }}>
        <TabsList className="grid w-full grid-cols-2 max-w-[300px]">
          <TabsTrigger value="profile" className="gap-2">
            <User className="h-4 w-4" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Lock className="h-4 w-4" />
            Security
          </TabsTrigger>
        </TabsList>

        {/* Profile Settings */}
        <TabsContent value="profile" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
              <CardDescription>Update your personal details here.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="firstName">First Name</Label>
                  <Input id="firstName" value={profile.firstName} onChange={(e) => setProfile({ ...profile, firstName: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Last Name</Label>
                  <Input id="lastName" value={profile.lastName} onChange={(e) => setProfile({ ...profile, lastName: e.target.value })} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email Address</Label>
                  <Input id="email" type="email" value={user?.email || ''} disabled />
                  <p className="text-xs text-muted-foreground">Ask an administrator to change your email.</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phone">Phone Number</Label>
                  <Input id="phone" value={profile.phone} placeholder="+255 XXX XXX XXX" onChange={(e) => setProfile({ ...profile, phone: e.target.value })} />
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Security Settings */}
        <TabsContent value="security" className="space-y-6 mt-6">
          <Card>
            <CardHeader>
              <CardTitle>Change Password</CardTitle>
              <CardDescription>Use at least 8 characters. Changing it signs out your other sessions.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2 max-w-md">
                <Label htmlFor="current">Current Password</Label>
                <PasswordInput id="current" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} />
              </div>
              <div className="space-y-2 max-w-md">
                <Label htmlFor="new">New Password</Label>
                <PasswordInput id="new" autoComplete="new-password" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} />
              </div>
              <div className="space-y-2 max-w-md">
                <Label htmlFor="confirm">Confirm New Password</Label>
                <PasswordInput id="confirm" autoComplete="new-password" value={passwords.confirmPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} />
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </form>
  );
}
