'use client';

import React, { useState } from 'react';
import Swal from 'sweetalert2';
import { CheckCircle, ChevronDown, ChevronUp, Printer, Undo2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Pagination, PaginationContent, PaginationItem, PaginationNext, PaginationPrevious } from '@/components/ui/pagination';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { paymentsApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { printReceipts, ReceiptItem } from '@/lib/print-receipts';

interface StudentPaymentTableProps {
  payments: any[];
  /** Called after the backend confirms an approval, so the page can update its data. */
  onApproved: (paymentId: number) => void;
  /** Called after an approval is reversed, so the payment goes back to pending. */
  onDisapproved?: (paymentId: number) => void;
  /** Show only this many students, most recent activity first. */
  limit?: number;
  pageSize?: number;
  /** Show tick boxes to approve or disapprove several students at once. */
  selectable?: boolean;
}

function studentName(payment: any) {
  const reg = payment.registration;
  return reg ? `${reg.first_name} ${reg.last_name}` : payment.student_name || 'Unknown';
}

function registrationNumber(payment: any) {
  const reg = payment.registration;
  if (!reg) return 'N/A';
  if (reg.registration_number) return reg.registration_number;
  const year = new Date(reg.created_at || payment.created_at || Date.now()).getFullYear();
  return `ZMC-${String(year).slice(-2)}-01-${String(reg.id).padStart(4, '0')}`;
}

const sumAmounts = (list: any[]) => list.reduce((sum, p) => sum + Number(p.amount), 0);

function groupByStudent(payments: any[]) {
  const groups = new Map<string, any[]>();
  payments.forEach((p) => {
    const key = p.registration_id ? `reg-${p.registration_id}` : `payment-${p.id}`;
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  });

  return Array.from(groups, ([key, list]) => {
    const sorted = [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    const totalDue = sumAmounts(sorted);
    const totalPaid = sumAmounts(sorted.filter((p) => p.status === 'completed'));
    return {
      key,
      payments: sorted,
      latest: new Date(sorted[0].created_at).getTime(),
      name: studentName(sorted[0]),
      registrationNumber: registrationNumber(sorted[0]),
      program: sorted[0].registration?.program_name || 'N/A',
      totalDue,
      totalPaid,
      balance: totalDue - totalPaid,
    };
  }).sort((a, b) => b.latest - a.latest);
}

/** The data a printed receipt needs, for one payment. */
export function toReceiptItem(payment: any): ReceiptItem {
  return { payment, studentName: studentName(payment), registrationNumber: registrationNumber(payment) };
}

function summaryBadge(totalDue: number, totalPaid: number) {
  if (totalDue > 0 && totalPaid >= totalDue) return <Badge className="bg-green-100 text-green-800 border-green-200">Fully Paid</Badge>;
  if (totalPaid > 0) return <Badge className="bg-blue-100 text-blue-800 border-blue-200">Partially Paid</Badge>;
  return <Badge className="bg-red-100 text-red-800 border-red-200">Payment Due</Badge>;
}

const statusClasses: Record<string, string> = {
  completed: 'text-green-700 bg-green-50 border-green-200',
  pending: 'text-yellow-700 bg-yellow-50 border-yellow-200',
  failed: 'text-red-700 bg-red-50 border-red-200',
};

export function StudentPaymentTable({ payments, onApproved, onDisapproved, limit, pageSize = 10, selectable = false }: StudentPaymentTableProps) {
  const { can } = useAuth();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const allStudents = groupByStudent(payments);
  const students = limit ? allStudents.slice(0, limit) : allStudents;
  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  // Filters can shrink the list while a later page is selected.
  const page = Math.min(currentPage, totalPages);
  const visible = students.slice((page - 1) * pageSize, page * pageSize);

  const canVerify = selectable && can('payments', 'verify');
  const picked = students.filter((s) => selected.has(s.key));
  const pendingTargets = picked.flatMap((s) => s.payments.filter((p) => p.status === 'pending').map((p) => ({ payment: p, name: s.name })));
  const completedTargets = picked.flatMap((s) => s.payments.filter((p) => p.status === 'completed').map((p) => ({ payment: p, name: s.name })));
  const allTicked = students.length > 0 && students.every((s) => selected.has(s.key));

  const toggleStudent = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  const toggleAll = () => setSelected(allTicked ? new Set() : new Set(students.map((s) => s.key)));

  // Runs the single-payment call for every target, a few at a time, and reports what failed.
  const runBulk = async (kind: 'approve' | 'disapprove') => {
    const targets = kind === 'approve' ? pendingTargets : completedTargets;
    if (targets.length === 0) return;
    const studentCount = new Set(targets.map((t) => t.name + t.payment.registration_id)).size;
    const amount = sumAmounts(targets.map((t) => t.payment));

    const confirmation = await Swal.fire({
      title: kind === 'approve' ? `Approve ${targets.length} payment(s)?` : `Disapprove ${targets.length} payment(s)?`,
      text:
        kind === 'approve'
          ? `Confirm that TSH ${amount.toLocaleString()} from ${studentCount} student(s) has been received.`
          : `TSH ${amount.toLocaleString()} from ${studentCount} student(s) will go back to pending.`,
      icon: kind === 'approve' ? 'question' : 'warning',
      input: kind === 'disapprove' ? 'text' : undefined,
      inputPlaceholder: 'Reason (optional), e.g. approved the wrong students',
      showCancelButton: true,
      confirmButtonColor: kind === 'disapprove' ? '#dc2626' : undefined,
      confirmButtonText: kind === 'approve' ? 'Approve all' : 'Yes, disapprove all',
      reverseButtons: kind === 'disapprove',
    });
    if (!confirmation.isConfirmed) return;

    const failures: string[] = [];
    let done = 0;
    let next = 0;
    setProgress({ done: 0, total: targets.length });

    const worker = async () => {
      while (next < targets.length) {
        const { payment, name } = targets[next++];
        const res: any =
          kind === 'approve'
            ? await paymentsApi.verifyCashPayment(payment.id, {})
            : await paymentsApi.unverifyPayment(payment.id, { reason: confirmation.value || undefined });
        if (res.error) failures.push(`${name}: ${res.error}`);
        else (kind === 'approve' ? onApproved : onDisapproved)?.(payment.id);
        setProgress({ done: ++done, total: targets.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker));

    setProgress(null);
    setSelected(new Set());
    const ok = targets.length - failures.length;
    Swal.fire({
      title: failures.length ? 'Finished with problems' : 'Done',
      html: `${ok} of ${targets.length} payment(s) ${kind === 'approve' ? 'approved' : 'disapproved'}.${
        failures.length ? `<br><br><small>${failures.slice(0, 5).map((f) => f.replace(/</g, '&lt;')).join('<br>')}${failures.length > 5 ? `<br>and ${failures.length - 5} more` : ''}</small>` : ''
      }`,
      icon: failures.length ? 'warning' : 'success',
    });
  };

  const approve = async (payment: any, name: string) => {
    const confirmation = await Swal.fire({
      title: 'Approve payment?',
      text: `Confirm that TSH ${Number(payment.amount).toLocaleString()} from ${name} has been received.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Approve',
    });
    if (!confirmation.isConfirmed) return;

    setApprovingId(payment.id);
    const res: any = await paymentsApi.verifyCashPayment(payment.id, {});
    setApprovingId(null);

    if (res.error) {
      Swal.fire('Error', res.error, 'error');
      return;
    }
    onApproved(payment.id);
    Swal.fire('Approved', 'The payment has been marked as completed.', 'success');
  };

  const disapprove = async (payment: any, name: string) => {
    const confirmation = await Swal.fire({
      title: 'Disapprove payment?',
      text: `TSH ${Number(payment.amount).toLocaleString()} from ${name} will go back to pending.`,
      icon: 'warning',
      input: 'text',
      inputPlaceholder: 'Reason (optional), e.g. approved the wrong student',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      confirmButtonText: 'Yes, disapprove',
      reverseButtons: true,
    });
    if (!confirmation.isConfirmed) return;

    setApprovingId(payment.id);
    const res: any = await paymentsApi.unverifyPayment(payment.id, { reason: confirmation.value || undefined });
    setApprovingId(null);

    if (res.error) {
      Swal.fire('Error', res.error, 'error');
      return;
    }
    onDisapproved?.(payment.id);
    Swal.fire('Done', 'The approval has been reversed. The payment is pending again.', 'success');
  };

  return (
    <div>
      {canVerify && selected.size > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-3">
          <span className="text-sm font-medium">
            {picked.length} student(s) selected
            <span className="ml-2 text-muted-foreground">
              {pendingTargets.length} pending · {completedTargets.length} approved
            </span>
          </span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {progress && <span className="text-sm text-muted-foreground">Working… {progress.done}/{progress.total}</span>}
            <Button size="sm" disabled={!!progress || pendingTargets.length === 0} onClick={() => runBulk('approve')}>
              <CheckCircle className="mr-2 h-4 w-4" />
              Approve selected ({pendingTargets.length})
            </Button>
            {onDisapproved && (
              <Button size="sm" variant="outline" className="border-red-200 text-red-600 hover:bg-red-50" disabled={!!progress || completedTargets.length === 0} onClick={() => runBulk('disapprove')}>
                <Undo2 className="mr-2 h-4 w-4" />
                Disapprove selected ({completedTargets.length})
              </Button>
            )}
            <Button size="sm" variant="ghost" disabled={!!progress} onClick={() => setSelected(new Set())}>Clear</Button>
          </div>
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              {canVerify && (
                <TableHead className="w-10">
                  <Checkbox checked={allTicked} onCheckedChange={toggleAll} aria-label="Select all students" disabled={students.length === 0} />
                </TableHead>
              )}
              <TableHead className="w-12"></TableHead>
              <TableHead>Student</TableHead>
              <TableHead>Program</TableHead>
              <TableHead className="text-right">Total Due</TableHead>
              <TableHead className="text-right">Total Paid</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="text-center">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-muted-foreground">
                  No payments found
                </TableCell>
              </TableRow>
            )}
            {visible.map((student) => {
              const isOpen = !!expanded[student.key];
              const toggle = () => setExpanded((prev) => ({ ...prev, [student.key]: !prev[student.key] }));
              return (
                <React.Fragment key={student.key}>
                  <TableRow className="cursor-pointer hover:bg-muted/50" onClick={toggle}>
                    {canVerify && (
                      <TableCell className="w-10" onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selected.has(student.key)} onCheckedChange={() => toggleStudent(student.key)} aria-label={`Select ${student.name}`} />
                      </TableCell>
                    )}
                    <TableCell className="p-4">
                      <button type="button" aria-expanded={isOpen} aria-label={`Show payments for ${student.name}`} className="flex">
                        {isOpen ? (
                          <ChevronUp className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <ChevronDown className="h-5 w-5 text-muted-foreground" />
                        )}
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="font-semibold">{student.name}</div>
                      <div className="text-xs text-muted-foreground mt-0.5">{student.registrationNumber}</div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{student.program}</TableCell>
                    <TableCell className="text-right font-medium">TSH {student.totalDue.toLocaleString()}</TableCell>
                    <TableCell className="text-right font-medium text-green-600">TSH {student.totalPaid.toLocaleString()}</TableCell>
                    <TableCell className="text-right font-bold text-red-500">TSH {student.balance.toLocaleString()}</TableCell>
                    <TableCell className="text-center">{summaryBadge(student.totalDue, student.totalPaid)}</TableCell>
                  </TableRow>

                  {isOpen && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={8} className="p-0">
                        <div className="p-4 ml-8 border-l-2 border-primary/20 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="font-semibold text-sm uppercase tracking-wider text-muted-foreground">
                              Transaction Details ({student.payments.length})
                            </h4>
                            {student.payments.some((p) => p.status === 'completed') && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => printReceipts(student.payments.filter((p) => p.status === 'completed').map(toReceiptItem))}
                              >
                                <Printer className="h-4 w-4 mr-2" />
                                Print all receipts ({student.payments.filter((p) => p.status === 'completed').length})
                              </Button>
                            )}
                          </div>
                          <div className="rounded-md border bg-card">
                            <Table>
                              <TableHeader className="bg-muted/30">
                                <TableRow>
                                  <TableHead>Fee Type</TableHead>
                                  <TableHead>Control Number</TableHead>
                                  <TableHead>Method</TableHead>
                                  <TableHead>Amount</TableHead>
                                  <TableHead>Date</TableHead>
                                  <TableHead>Status</TableHead>
                                  <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {student.payments.map((payment) => (
                                  <TableRow key={payment.id}>
                                    <TableCell className="font-semibold capitalize">{payment.fee_type?.replace(/_/g, ' ')}</TableCell>
                                    <TableCell className="font-mono text-xs text-muted-foreground">{payment.control_number}</TableCell>
                                    <TableCell className="capitalize">{payment.method?.replace(/_/g, ' ')}</TableCell>
                                    <TableCell className="font-bold">TSH {Number(payment.amount).toLocaleString()}</TableCell>
                                    <TableCell>{new Date(payment.paid_at || payment.created_at).toLocaleDateString()}</TableCell>
                                    <TableCell>
                                      <Badge variant="outline" className={statusClasses[payment.status]}>
                                        {payment.status}
                                      </Badge>
                                    </TableCell>
                                    <TableCell className="text-right">
                                      {payment.status === 'pending' && can('payments', 'verify') ? (
                                        <Button size="sm" disabled={approvingId !== null} onClick={() => approve(payment, student.name)}>
                                          <CheckCircle className="h-4 w-4 mr-2" />
                                          {approvingId === payment.id ? 'Approving…' : 'Approve'}
                                        </Button>
                                      ) : payment.status === 'completed' ? (
                                        <div className="flex justify-end gap-2">
                                          <Button size="sm" variant="outline" onClick={() => printReceipts([toReceiptItem(payment)])}>
                                            <Printer className="h-4 w-4 mr-2" />
                                            Print
                                          </Button>
                                          {can('payments', 'verify') && onDisapproved && (
                                            <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50" disabled={approvingId !== null} onClick={() => disapprove(payment, student.name)}>
                                              <Undo2 className="h-4 w-4 mr-2" />
                                              Disapprove
                                            </Button>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="text-muted-foreground">—</span>
                                      )}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </React.Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex justify-end">
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  onClick={() => setCurrentPage(Math.max(1, page - 1))}
                  className={page === 1 ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
              <PaginationItem>
                <span className="text-sm px-4">Page {page} of {totalPages}</span>
              </PaginationItem>
              <PaginationItem>
                <PaginationNext
                  onClick={() => setCurrentPage(Math.min(totalPages, page + 1))}
                  className={page === totalPages ? 'pointer-events-none opacity-50' : 'cursor-pointer'}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}
