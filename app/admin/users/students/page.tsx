'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Search, Filter, MoreVertical, Edit, Trash2, UserPlus, Eye, CheckCircle, XCircle, Key, Download } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DEFAULT_STUDENT_PASSWORD } from '@/lib/registration-status';
import { getStudents, resetStudentPassword } from '@/lib/api-client';
import { registrationsApi } from '@/lib/api';
import { TablePagination, usePagination } from '@/components/shared/table-pagination';
import { useToast } from '@/components/ui/use-toast';
import Swal from 'sweetalert2';
import * as XLSX from 'xlsx';

export default function AdminStudentsPage() {
  const router = useRouter();
  const { user, can } = useAuth();
  const { toast } = useToast();
  const [mounted, setMounted] = useState(false);
  const [students, setStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Filters
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [programFilter, setProgramFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [intakeFilter, setIntakeFilter] = useState('All');
  const [semesterFilter, setSemesterFilter] = useState('All');

  useEffect(() => {
    setMounted(true);
    loadStudents();
  }, []);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const data = await getStudents();
      const mapped = (Array.isArray(data) ? data : []).map((s: any) => ({
        id: s.id,
        registrationNumber: s.registration_number || `ZMS-26-${String(s.id).padStart(4, '0')}`,
        firstName: s.first_name,
        lastName: s.last_name,
        email: s.email,
        // The login account's id. (s.id is the registration id, which is a different number.)
        userId: s.user_id,
        registrationId: s.registration_id,
        programName: s.program_name || 'Not Assigned',
        department: s.department || 'N/A',
        intake: s.intake || 'Main Intake',
        studyMode: s.study_mode || 'full_time',
        currentYear: s.current_year || 1,
        currentSemester: s.current_semester || 1,
        status: s.registration_status === 'approved'
          ? 'active'
          : (s.registration_status || 'registered'),
      }));
      setStudents(mapped);
    } catch (err) {
      console.error('Failed to load students:', err);
      setStudents([]);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    const result = await Swal.fire({
      title: 'Are you sure?',
      text: "You won't be able to revert this!",
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#d33',
      cancelButtonColor: '#3085d6',
      confirmButtonText: 'Yes, delete it!'
    });

    if (result.isConfirmed) {
      const student = students.find((s) => s.id === id);
      if (student?.registrationId) {
        // The server refuses to delete students with completed payments or exam results.
        const response: any = await registrationsApi.delete(student.registrationId);
        if (response?.error) {
          Swal.fire('Cannot delete', response.error, 'error');
          return;
        }
      }
      setStudents((prev) => prev.filter((s) => s.id !== id));
      Swal.fire(
        'Deleted!',
        'Student profile has been deleted.',
        'success'
      );
    }
  };

  const handleResetPassword = async (userId: string, studentName: string) => {
    const result = await Swal.fire({
      title: 'Reset Password?',
      text: `Reset the password for ${studentName} to the default "${DEFAULT_STUDENT_PASSWORD}"? They will be signed out and must choose a new password at their next login.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#3085d6',
      cancelButtonColor: '#d33',
      confirmButtonText: 'Yes, reset it!'
    });

    if (result.isConfirmed) {
      try {
        await resetStudentPassword(userId);
        Swal.fire(
          'Reset!',
          `The password is now "${DEFAULT_STUDENT_PASSWORD}". The student must change it when they sign in.`,
          'success'
        );
      } catch (error: any) {
        Swal.fire(
          'Error!',
          error?.message || 'An error occurred while resetting the password.',
          'error'
        );
      }
    }
  };

  const filteredStudents = students.filter(s => {
    const matchesSearch = s.registrationNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.programName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.firstName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.lastName?.toLowerCase().includes(searchTerm.toLowerCase());
                          
    const matchesDepartment = departmentFilter === 'All' || s.department === departmentFilter;
    const matchesProgram = programFilter === 'All' || s.programName === programFilter;
    const matchesYear = yearFilter === 'All' || `Year ${s.currentYear}` === yearFilter;
    
    const matchesIntake = intakeFilter === 'All' || s.intake === intakeFilter;
    const matchesSemester = semesterFilter === 'All' || `Semester ${s.currentSemester}` === semesterFilter;

    return matchesSearch && matchesDepartment && matchesProgram && matchesYear && matchesIntake && matchesSemester;
  });

  const pagination = usePagination(filteredStudents, [searchTerm, departmentFilter, programFilter, yearFilter, intakeFilter, semesterFilter]);

  // Extract unique values for filters
  const departments = ['All', ...Array.from(new Set(students.map(s => s.department).filter(Boolean)))];
  const programs = ['All', ...Array.from(new Set(students.map(s => s.programName).filter(Boolean)))];
  const years = ['All', ...Array.from(new Set(students.map(s => `Year ${s.currentYear}`)))].sort();
  const intakes = ['All', ...Array.from(new Set(students.map(s => s.intake).filter((i: string) => i && i !== 'Main Intake')))];

  const exportStudents = () => {
    const rows = filteredStudents.map(s => ({
      'Registration No.': s.registrationNumber,
      'First Name': s.firstName ?? '',
      'Last Name': s.lastName ?? '',
      'Email': s.email ?? '',
      'Course': s.programName,
      'Department': s.department,
      'Intake': s.intake,
      'Year': s.currentYear,
      'Semester': s.currentSemester,
      'Status': s.status,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = Array(10).fill({ wch: 20 });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');
    XLSX.writeFile(wb, `Students_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  if (!mounted) return null;

  return (
    <div className="container mx-auto py-8 px-4">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-2">Student Management</h1>
          <p className="text-muted-foreground">View and manage all enrolled students</p>
        </div>
      </div>

      <Card className="mb-6">
        <CardContent className="pt-6">
          <div className="flex flex-col md:flex-row gap-4 mb-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Search by reg number, name or program..."
                value={searchTerm || ''}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            
            <div className="flex gap-2">
              <select 
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
              >
                {departments.map(d => <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>)}
              </select>

              <select 
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background max-w-[200px] truncate"
                value={programFilter}
                onChange={(e) => setProgramFilter(e.target.value)}
              >
                {programs.map(p => <option key={p} value={p}>{p === 'All' ? 'All Courses' : p}</option>)}
              </select>

              <select 
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
              >
                {years.map(y => <option key={y} value={y}>{y === 'All' ? 'All Years' : y}</option>)}
              </select>

              <select
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                value={semesterFilter}
                onChange={(e) => setSemesterFilter(e.target.value)}
              >
                {['All', 'Semester 1', 'Semester 2'].map(v => <option key={v} value={v}>{v === 'All' ? 'All Semesters' : v}</option>)}
              </select>

              <select
                className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background"
                value={intakeFilter}
                onChange={(e) => setIntakeFilter(e.target.value)}
              >
                {intakes.map(i => <option key={i} value={i}>{i === 'All' ? 'All Intakes' : i}</option>)}
              </select>

              <Button variant="outline" onClick={exportStudents} disabled={filteredStudents.length === 0}>
                <Download className="w-4 h-4 mr-2" /> Export
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Reg. Number</TableHead>
                <TableHead>Student Name</TableHead>
                <TableHead>Department</TableHead>
                <TableHead>Course</TableHead>
                <TableHead>Year / Sem</TableHead>
                <TableHead>Intake</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    Loading...
                  </TableCell>
                </TableRow>
              ) : filteredStudents.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                    No students found
                  </TableCell>
                </TableRow>
              ) : (
                pagination.pageItems.map((student) => (
                  <TableRow key={student.id}>
                    <TableCell className="font-medium">{student.registrationNumber}</TableCell>
                    <TableCell>{student.firstName} {student.lastName}</TableCell>
                    <TableCell>{student.department}</TableCell>
                    <TableCell>{student.programName}</TableCell>
                    <TableCell>Year {student.currentYear} · Sem {student.currentSemester}</TableCell>
                    <TableCell>{student.intake}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {student.status === 'active' ? (
                          <CheckCircle className="w-3.5 h-3.5 text-green-500" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-red-500" />
                        )}
                        <span className="capitalize text-sm">{student.status}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuLabel>Actions</DropdownMenuLabel>
                          <DropdownMenuItem onClick={() => router.push(`/admin/users/students/${student.registrationId || student.id}`)}>
                            <Eye className="w-4 h-4 mr-2" />
                            View Profile
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => router.push(`/admin/users/edit/${student.registrationId || student.id}`)}>
                            <Edit className="w-4 h-4 mr-2" />
                            Edit Student
                          </DropdownMenuItem>
                          
                          {student.userId && can('students', 'reset_password') && (
                            <DropdownMenuItem onClick={() => handleResetPassword(student.userId, `${student.firstName ?? ''} ${student.lastName ?? ''}`.trim() || 'this student')}>
                              <Key className="w-4 h-4 mr-2" />
                              Reset Password
                            </DropdownMenuItem>
                          )}
                          
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-red-600" onClick={() => handleDelete(student.id)}>
                            <Trash2 className="w-4 h-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          <TablePagination
            page={pagination.page}
            pageSize={pagination.pageSize}
            totalPages={pagination.totalPages}
            start={pagination.start}
            total={pagination.total}
            onPageChange={pagination.setPage}
            onPageSizeChange={pagination.setPageSize}
          />
        </CardContent>
      </Card>
    </div>
  );
}
