"use client";

import { useState, useEffect, useCallback, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft, CalendarDays, Check, Search, X } from 'lucide-react';

interface Enrollment {
  id: number;
  studentUserId: number;
  studentName: string;
  email: string;
  studentId: string;
  courseId: number;
  courseTitle: string;
  status: string;
  enrollmentDate: string;
}

type Course = { id: number; title: string };

export default function EnrollmentsPage() {
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'Pending' | 'Active' | 'Rejected' | 'Removed' | 'All'>('Pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [newStudentId, setNewStudentId] = useState('');
  const [actionError, setActionError] = useState('');
  const [addingStudent, setAddingStudent] = useState(false);

  const fetchEnrollments = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const query = selectedCourseId ? `?courseId=${selectedCourseId}` : '';
      const res = await fetch(`http://localhost:5000/api/teacher/enrollments${query}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không thể tải danh sách học viên.');
      setEnrollments(data.data);
      setCourses(data.courses || []);
      setActionError('');
    } catch (err) {
      console.error(err);
      setActionError(err instanceof Error ? err.message : 'Không thể tải danh sách học viên.');
    } finally {
      setLoading(false);
    }
  }, [selectedCourseId]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchEnrollments(); }, [fetchEnrollments]);

  const handleUpdateStatus = async (id: number, newStatus: 'Active' | 'Rejected') => {
    if (!window.confirm(`Bạn muốn ${newStatus === 'Active' ? 'DUYỆT' : 'TỪ CHỐI'} đơn đăng ký này?`)) return;

    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:5000/api/teacher/enrollments/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Không thể cập nhật trạng thái ghi danh.');
      setEnrollments(prev => prev.map(en => en.id === id ? { ...en, status: newStatus } : en));
      setActionError('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Lỗi cập nhật trạng thái.');
    }
  };

  const handleAddStudent = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selectedCourseId || !newStudentId.trim()) return;
    setAddingStudent(true);
    setActionError('');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:5000/api/teacher/courses/${selectedCourseId}/students`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ studentId: newStudentId.trim() })
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể thêm học viên.');
      setNewStudentId('');
      await fetchEnrollments();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không thể thêm học viên.');
    } finally {
      setAddingStudent(false);
    }
  };

  const handleRemoveStudent = async (enrollment: Enrollment) => {
    if (!window.confirm(`Thu hồi quyền truy cập của ${enrollment.studentName}? Lịch sử ghi danh và tiến độ học tập vẫn được giữ lại.`)) return;
    setActionError('');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:5000/api/teacher/enrollments/${enrollment.id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer ' + token }
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể thu hồi quyền truy cập.');
      setEnrollments((current) => current.map((item) => item.id === enrollment.id ? { ...item, status: 'Removed' } : item));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Không thể thu hồi quyền truy cập.');
    }
  };

  const getInitials = (name: string) => name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

  // Tính toán thống kê
  const pendingCount = enrollments.filter(e => e.status === 'Pending').length;
  const approvedCount = enrollments.filter(e => e.status === 'Active').length;
  const rejectedCount = enrollments.filter(e => e.status === 'Rejected').length;
  const removedCount = enrollments.filter(e => e.status === 'Removed').length;

  // Lọc dữ liệu theo Tab và Search
  const filteredEnrollments = enrollments.filter(e => {
    const matchesTab = activeTab === 'All' || e.status === activeTab;
    const query = searchQuery.toLowerCase();
    const matchesSearch = e.studentName.toLowerCase().includes(query) ||
      e.email.toLowerCase().includes(query) ||
      e.studentId.toLowerCase().includes(query);
    return matchesTab && matchesSearch;
  });

  if (loading) return <p className="p-8 text-sm text-[var(--color-muted)]">Đang tải dữ liệu đăng ký...</p>;

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Quản lý đăng ký</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Học viên theo khóa học · {enrollments.length} ghi danh</p>
        </div>
        <div className="flex gap-3">
          <button className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
            Export
          </button>
          <Link href="/teacher/dashboard" className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> Về dashboard
          </Link>
        </div>
      </div>

      <form onSubmit={handleAddStudent} className="mb-6 flex flex-wrap items-end gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
        <label className="min-w-[220px] flex-1 text-sm font-medium text-[var(--color-secondary)]">
          Khóa học
          <select value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)} className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)]">
            <option value="">Tất cả khóa học</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        <label className="min-w-[200px] flex-1 text-sm font-medium text-[var(--color-secondary)]">
          Mã số sinh viên
          <input value={newStudentId} onChange={(event) => setNewStudentId(event.target.value)} placeholder="Nhập MSSV" className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)]" />
        </label>
        <button type="submit" disabled={!selectedCourseId || !newStudentId.trim() || addingStudent} className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50">
          {addingStudent ? 'Đang thêm...' : 'Thêm học viên'}
        </button>
      </form>

      {actionError && <p role="alert" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]">{actionError}</p>}

      <div className="mb-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <p className="text-2xl font-medium text-[var(--color-ink)]">{pendingCount}</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Chờ duyệt</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <p className="text-2xl font-medium text-[var(--color-ink)]">{approvedCount}</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Đã duyệt</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <p className="text-2xl font-medium text-[var(--color-ink)]">{rejectedCount}</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Từ chối</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <p className="text-2xl font-medium text-[var(--color-ink)]">{removedCount}</p>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Đã thu hồi quyền</p>
        </div>
      </div>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-1">
            {([
              ['Pending', 'Chờ duyệt', pendingCount],
              ['Active', 'Đã duyệt', approvedCount],
              ['Rejected', 'Từ chối', rejectedCount],
              ['Removed', 'Đã thu hồi', removedCount],
              ['All', 'Tất cả', enrollments.length],
            ] as const).map(([tab, label, count]) => (
              <button key={tab} onClick={() => setActiveTab(tab)} className={`rounded-md px-3 py-2 text-sm transition-colors ${activeTab === tab ? 'bg-[var(--color-surface)] font-medium text-[var(--color-ink)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
                {label} <span className="ml-1 rounded-full bg-[var(--color-surface-hover)] px-2 py-0.5 text-xs">{count}</span>
              </button>
            ))}
          </div>
          <div className="relative w-80">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]">
              <Search size={16} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <input 
              type="text" 
              placeholder="Tìm theo tên, email, MSSV..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] py-2.5 pl-10 pr-4 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)] transition-colors"
            />
          </div>
        </div>

        <div className="space-y-3">
          {filteredEnrollments.length === 0 ? (
            <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] py-10 text-center text-sm text-[var(--color-muted)]">
              Không có đơn đăng ký nào phù hợp.
            </div>
          ) : (
            filteredEnrollments.map((en) => (
              <div key={en.id} className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 transition-colors hover:bg-[var(--color-surface-hover)]">
                <div className="flex min-w-[240px] flex-1 items-center gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-sm font-medium text-[var(--color-ink)]">
                    {getInitials(en.studentName)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-sm font-medium text-[var(--color-ink)]">{en.studentName}</h3>
                      <span className="text-xs text-[var(--color-muted)]">· {en.studentId}</span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--color-accent)]">{en.courseTitle}</p>
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-[var(--color-muted)]">
                      <CalendarDays size={12} strokeWidth={1.5} aria-hidden="true" />
                      {new Date(en.enrollmentDate).toLocaleDateString('vi-VN')}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {en.status === 'Pending' && (
                    <>
                      <button onClick={() => handleUpdateStatus(en.id, 'Active')} title="Duyệt" aria-label="Duyệt" className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-accent)] transition-colors hover:bg-[var(--color-accent-soft)]">
                        <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                      <button onClick={() => handleUpdateStatus(en.id, 'Rejected')} title="Từ chối" aria-label="Từ chối" className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
                        <X size={16} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </>
                  )}
                  {en.status === 'Active' && (
                    <>
                      <span className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 py-2 text-xs text-[var(--color-ink)]">Đang hoạt động</span>
                      <button onClick={() => void handleRemoveStudent(en)} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">Thu hồi</button>
                    </>
                  )}
                  {en.status === 'Rejected' && <span className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 py-2 text-xs text-[var(--color-muted)]">Đã từ chối</span>}
                  {en.status === 'Removed' && <span className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 py-2 text-xs text-[var(--color-muted)]">Đã thu hồi</span>}
                  {['Active', 'Removed'].includes(en.status) && (
                    <Link href={`/teacher/dashboard/students/${en.courseId}/${en.studentUserId}`} aria-label={`Xem tiến độ của ${en.studentName}`} className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-[var(--color-line)] text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
                      <ArrowLeft size={16} strokeWidth={1.5} className="rotate-180" aria-hidden="true" />
                    </Link>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
    </div>
  );
}
