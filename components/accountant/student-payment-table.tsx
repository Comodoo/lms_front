'use client';

import React, { useState } from 'react';
import Swal from 'sweetalert2';
import { CheckCircle, ChevronDown, ChevronUp, Printer, Undo2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

export function StudentPaymentTable({ payments, onApproved, onDisapproved, limit, pageSize = 10 }: StudentPaymentTableProps) {
  const { can } = useAuth();
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [approvingId, setApprovingId] = useState<number | null>(null);

  const allStudents = groupByStudent(payments);
  const students = limit ? allStudents.slice(0, limit) : allStudents;
  const totalPages = Math.max(1, Math.ceil(students.length / pageSize));
  // Filters can shrink the list while a later page is selected.
  const page = Math.min(currentPage, totalPages);
  const visible = students.slice((page - 1) * pageSize, page * pageSize);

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
      <div className="overflow-x-auto">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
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
                <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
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
                      <TableCell colSpan={7} className="p-0">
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
