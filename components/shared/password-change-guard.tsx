'use client';

import { useAuth } from '@/lib/auth-context';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const CHANGE_PASSWORD_PATH = '/change-password';
const COMPLETE_PROFILE_PATH = '/complete-profile';

/**
 * First-login gate for students, in this order:
 *   1. still on the default password -> /change-password
 *   2. personal details missing (bulk imports leave many empty) -> /complete-profile
 * Whatever URL they open, they are sent to the step they still owe. The server
 * enforces step 1 on every API call; step 2 is enforced here.
 */
export function PasswordChangeGuard() {
  const { user, isAuthenticated, isLoading, refreshProfile } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const mustChange = isAuthenticated && !!user?.mustChangePassword;
  const mustComplete = isAuthenticated && !mustChange && (user?.profileMissing?.length ?? 0) > 0;

  useEffect(() => {
    if (isLoading) return;
    if (mustChange && pathname !== CHANGE_PASSWORD_PATH) router.replace(CHANGE_PASSWORD_PATH);
    else if (mustComplete && pathname !== COMPLETE_PROFILE_PATH) router.replace(COMPLETE_PROFILE_PATH);
  }, [isLoading, mustChange, mustComplete, pathname, router]);

  // The API answered "password change required": our local copy is stale.
  useEffect(() => {
    const onRequired = () => {
      refreshProfile();
    };
    window.addEventListener('auth:password-change-required', onRequired);
    return () => window.removeEventListener('auth:password-change-required', onRequired);
  }, [refreshProfile]);

  return null;
}
