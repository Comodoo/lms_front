import type { RegistrationStatus } from '@/lib/college-types';

/**
 * Single source of truth for how a registration status looks and behaves.
 *
 *   draft ──approve──▶ approved (Registered)
 *   pending ─approve─▶ approved (Registered)
 *   draft / pending ─reject─▶ rejected
 *
 * "approved" and "registered" are the same state: approving a registration IS
 * registering the student (login created, registration number issued, bills
 * generated), so the UI calls it "Registered".
 */
/** Default password for new staff accounts (must match User::DEFAULT_STAFF_PASSWORD on the backend). */
export const DEFAULT_STAFF_PASSWORD = 'Zanmetro@27';

/** Shared starting password for student logins. Must match User::DEFAULT_STUDENT_PASSWORD on the server. */
export const DEFAULT_STUDENT_PASSWORD = 'Zanmetro@27';

export const REGISTRATION_STATUSES: RegistrationStatus[] = ['draft', 'pending', 'approved', 'rejected'];

export const STATUS_LABEL: Record<RegistrationStatus, string> = {
  draft: 'Draft',
  pending: 'Pending',
  approved: 'Registered',
  rejected: 'Rejected',
};

export const STATUS_HELP: Record<RegistrationStatus, string> = {
  draft: 'Imported from a spreadsheet. Review, complete the missing details, then register.',
  pending: 'Submitted by the student and waiting for review.',
  approved: 'Registered. The student has a login, a registration number and their bills.',
  rejected: 'Declined. The reason is kept on the record.',
};

export const STATUS_BADGE: Record<RegistrationStatus, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  draft: 'outline',
  pending: 'secondary',
  approved: 'default',
  rejected: 'destructive',
};

export function statusLabel(status: string): string {
  return STATUS_LABEL[status as RegistrationStatus] ?? status;
}

/** Can still be registered or rejected. */
export function isReviewable(status: string): boolean {
  return status === 'draft' || status === 'pending';
}

/**
 * Any registration can be deleted. The server still refuses a registered
 * student who has completed payments or exam results (financial and academic
 * records) and says why.
 */
export function isDeletable(_status: string): boolean {
  return true;
}

/** What a registration needs before it can be registered (email or registration number is checked separately). */
export const REQUIRED_TO_REGISTER = [
  { field: 'firstName', label: 'First name' },
  { field: 'lastName', label: 'Last name' },
  { field: 'programId', label: 'Program' },
] as const;

const isBlank = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

export function missingRequired(registration: Record<string, any>): string[] {
  const missing: string[] = REQUIRED_TO_REGISTER.filter(({ field }) => isBlank(registration[field])).map(({ label }) => label);
  // A student signs in with their email, or with a login generated from their registration number.
  if (isBlank(registration.email) && isBlank(registration.registrationNumber)) {
    missing.push('Email (or registration number)');
  }
  return missing;
}
