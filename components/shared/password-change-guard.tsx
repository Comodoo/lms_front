'use client';

import { useAuth } from '@/lib/auth-context';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

const CHANGE_PASSWORD_PATH = '/change-password';

/**
 * Sends anyone whose account still has the default password to the
 * change-password page, whatever URL they open. The server enforces the same
 * rule on every API call; this keeps the browser in step with it.
 */
export function PasswordChangeGuard() {
  const { user, isAuthenticated, isLoading, refreshProfile } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  const mustChange = isAuthenticated && !!user?.mustChangePassword;

  useEffect(() => {
    if (!isLoading && mustChange && pathname !== CHANGE_PASSWORD_PATH) {
      router.replace(CHANGE_PASSWORD_PATH);
    }
  }, [isLoading, mustChange, pathname, router]);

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
