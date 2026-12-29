import { redirect } from 'next/navigation';

// Students no longer register themselves: staff register them and hand over the login.
export default function RegistrationPage() {
  redirect('/dashboard');
}
