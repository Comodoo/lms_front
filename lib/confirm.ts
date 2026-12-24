import Swal from 'sweetalert2';

/** SweetAlert confirmation used for deletes and other irreversible actions. Resolves true when confirmed. */
export async function confirmAction(opts: { title: string; text?: string; confirmText?: string; danger?: boolean }): Promise<boolean> {
  const result = await Swal.fire({
    title: opts.title,
    text: opts.text,
    icon: opts.danger === false ? 'question' : 'warning',
    showCancelButton: true,
    confirmButtonColor: opts.danger === false ? '#0D7377' : '#dc2626',
    cancelButtonColor: '#aaa',
    confirmButtonText: opts.confirmText ?? 'Yes, delete it',
    reverseButtons: true,
  });
  return result.isConfirmed;
}

export function showError(message: string) {
  return Swal.fire('Error!', message, 'error');
}
