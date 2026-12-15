"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  CheckCircle2,
  Clock3,
  GraduationCap,
  LockKeyhole,
  LockKeyholeOpen,
  Pencil,
  Plus,
  Search,
  Tag,
  Trash2,
  X
} from 'lucide-react';
import { Input } from '@/components/ui/Input';

type Category = { id: number; name: string; description: string | null; courseCount: number };
type Instructor = { id: number; fullName: string; email: string };
type CourseStatus = 'Draft' | 'Pending' | 'Published' | 'Archived';
type Course = {
  id: number;
  title: string;
  description: string | null;
  status: CourseStatus;
  createdAt: string;
  category: { id: number; name: string };
  instructor: Instructor;
  chapterCount: number;
  studentCount: number;
  completedStudentCount: number;
};
type ManagementData = {
  courses: Course[];
  categories: Category[];
  instructors: Instructor[];
  stats: { totalCourses: number; publishedCourses: number; pendingCourses: number; activeEnrollments: number };
  statusCounts: Record<'all' | CourseStatus, number>;
};
type ApiResponse<T> = { success: boolean; message?: string; data: T };
type CourseForm = { title: string; description: string; categoryId: string; instructorId: string; status: CourseStatus };
type CategoryForm = { name: string; description: string };

const courseStatuses: CourseStatus[] = ['Published', 'Pending', 'Draft', 'Archived'];
const courseStatusLabels: Record<CourseStatus, string> = {
  Published: 'Đã xuất bản',
  Pending: 'Chờ duyệt',
  Draft: 'Bản nháp',
  Archived: 'Đã lưu trữ'
};

const cardClass = 'rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6';
const controlClass = 'rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus-visible:border-[var(--color-accent-line)]';
const modalControlClass = 'w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]';
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50';
const rowAction = 'rounded-[var(--radius-control)] p-2 text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] focus-visible:bg-[var(--color-surface-hover)] disabled:opacity-50';

const subscribeToUser = (callback: () => void) => {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
};
const getTokenSnapshot = () => localStorage.getItem('token') || '';

async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
  const response = await fetch(`http://localhost:5000/api/admin${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init.headers
    }
  });
  const result = await response.json() as ApiResponse<T>;
  if (!response.ok || !result.success) throw new Error(result.message || 'Không thể hoàn tất yêu cầu.');
  return result;
}

function statusDot(status: CourseStatus) {
  if (status === 'Published') return 'bg-[var(--color-success)]';
  if (status === 'Pending') return 'bg-[var(--color-warning)]';
  if (status === 'Archived') return 'bg-[var(--color-muted)]';
  return 'bg-[var(--color-admin)]';
}

export default function AdminCoursesPage() {
  const token = useSyncExternalStore(subscribeToUser, getTokenSnapshot, () => '');
  const [data, setData] = useState<ManagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activeTab, setActiveTab] = useState<'courses' | 'categories'>('courses');
  const [statusFilter, setStatusFilter] = useState<'all' | CourseStatus>('all');
  const [search, setSearch] = useState('');
  const [instructorFilter, setInstructorFilter] = useState('all');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [modal, setModal] = useState<'course' | 'category' | null>(null);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [courseForm, setCourseForm] = useState<CourseForm>({
    title: '', description: '', categoryId: '', instructorId: '', status: 'Draft'
  });
  const [categoryForm, setCategoryForm] = useState<CategoryForm>({ name: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [actionId, setActionId] = useState<number | null>(null);

  useEffect(() => {
    let ignoreResult = false;
    adminRequest<ManagementData>('/courses')
      .then((result) => {
        if (ignoreResult) return;
        setData(result.data);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (ignoreResult) return;
        const message = loadError instanceof Error ? loadError.message : 'Không thể tải dữ liệu khóa học.';
        setError(message);
        setLoading(false);
        if (message.includes('đăng nhập lại')) window.location.replace('/login');
      });
    return () => {
      ignoreResult = true;
    };
  }, [refreshKey, token]);

  const visibleCourses = useMemo(() => {
    if (!data) return [];
    const query = search.trim().toLocaleLowerCase();
    return data.courses.filter((course) => {
      const matchesStatus = statusFilter === 'all' || course.status === statusFilter;
      const matchesInstructor = instructorFilter === 'all' || String(course.instructor.id) === instructorFilter;
      const matchesSearch = !query || [
        course.title,
        course.description || '',
        course.category.name,
        course.instructor.fullName,
        course.instructor.email
      ].some((value) => value.toLocaleLowerCase().includes(query));
      return matchesStatus && matchesInstructor && matchesSearch;
    });
  }, [data, statusFilter, instructorFilter, search]);

  function openCreateCourse() {
    setEditingCourse(null);
    setCourseForm({
      title: '',
      description: '',
      categoryId: data?.categories[0] ? String(data.categories[0].id) : '',
      instructorId: data?.instructors[0] ? String(data.instructors[0].id) : '',
      status: 'Draft'
    });
    setError('');
    setModal('course');
  }

  function openEditCourse(course: Course) {
    setEditingCourse(course);
    setCourseForm({
      title: course.title,
      description: course.description || '',
      categoryId: String(course.category.id),
      instructorId: String(course.instructor.id),
      status: course.status
    });
    setError('');
    setModal('course');
  }

  function openCreateCategory() {
    setEditingCategory(null);
    setCategoryForm({ name: '', description: '' });
    setError('');
    setModal('category');
  }

  function openEditCategory(category: Category) {
    setEditingCategory(category);
    setCategoryForm({ name: category.name, description: category.description || '' });
    setError('');
    setModal('category');
  }

  async function submitCourse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await adminRequest<{ id?: number }>(
        editingCourse ? `/courses/${editingCourse.id}` : '/courses',
        {
          method: editingCourse ? 'PUT' : 'POST',
          body: JSON.stringify({
            title: courseForm.title,
            description: courseForm.description,
            categoryId: Number(courseForm.categoryId),
            instructorId: Number(courseForm.instructorId),
            status: courseForm.status
          })
        }
      );
      setNotice(result.message || (editingCourse ? 'Đã cập nhật khóa học.' : 'Đã tạo khóa học.'));
      setModal(null);
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu khóa học.');
    } finally {
      setSaving(false);
    }
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const result = await adminRequest<Category>(
        editingCategory ? `/categories/${editingCategory.id}` : '/categories',
        {
          method: editingCategory ? 'PUT' : 'POST',
          body: JSON.stringify(categoryForm)
        }
      );
      setNotice(result.message || (editingCategory ? 'Đã cập nhật danh mục.' : 'Đã thêm danh mục.'));
      setModal(null);
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu danh mục.');
    } finally {
      setSaving(false);
    }
  }

  async function changeCourseStatus(course: Course, status: CourseStatus) {
    const action = status === 'Published' ? 'xuất bản' : status === 'Draft' ? 'đưa về bản nháp' : 'cập nhật trạng thái';
    if (!window.confirm(`Bạn có chắc muốn ${action} khóa học "${course.title}" không?`)) return;
    setActionId(course.id);
    setError('');
    try {
      const result = await adminRequest<{ id: number; status: CourseStatus }>(`/courses/${course.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice(result.message || 'Đã cập nhật trạng thái khóa học.');
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Không thể cập nhật trạng thái khóa học.');
    } finally {
      setActionId(null);
    }
  }

  async function toggleCourseLock(course: Course) {
    const isLocked = course.status !== 'Archived';
    const action = isLocked ? 'khóa' : 'mở khóa';
    if (!window.confirm(`Bạn có chắc muốn ${action} khóa học "${course.title}" không?${isLocked ? '' : ' Khóa học sẽ trở về trạng thái Draft.'}`)) return;
    setActionId(course.id);
    setError('');
    try {
      const result = await adminRequest<{ id: number; status: CourseStatus }>(`/courses/${course.id}/lock`, {
        method: 'PATCH',
        body: JSON.stringify({ isLocked })
      });
      setNotice(result.message || `Đã ${action} khóa học.`);
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Không thể thay đổi trạng thái khóa học.');
    } finally {
      setActionId(null);
    }
  }

  async function deleteCourse(course: Course) {
    if (!window.confirm(`Xóa khóa học "${course.title}"? Thao tác này không thể hoàn tác.`)) return;
    setActionId(course.id);
    setError('');
    try {
      const result = await adminRequest<null>(`/courses/${course.id}`, { method: 'DELETE' });
      setNotice(result.message || 'Đã xóa khóa học.');
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa khóa học.');
    } finally {
      setActionId(null);
    }
  }

  async function deleteCategory(category: Category) {
    if (!window.confirm(`Xóa danh mục "${category.name}"? Thao tác này không thể hoàn tác.`)) return;
    setActionId(category.id);
    setError('');
    try {
      const result = await adminRequest<null>(`/categories/${category.id}`, { method: 'DELETE' });
      setNotice(result.message || 'Đã xóa danh mục.');
      setLoading(true);
      setRefreshKey((value) => value + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa danh mục.');
    } finally {
      setActionId(null);
    }
  }

  const courseFormReady = Boolean(data?.categories.length && data?.instructors.length);

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 pb-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs text-[var(--color-muted)]">Quản trị <span className="text-[var(--color-accent)]">› Khóa học</span></p>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Quản lý khóa học</h1>
          <p className="mt-1 text-sm text-[var(--color-secondary)]">Kiểm duyệt nội dung và quản lý khóa học, danh mục.</p>
        </div>
        <button
          type="button"
          onClick={activeTab === 'courses' ? openCreateCourse : openCreateCategory}
          className={primaryButton}
        >
          <Plus size={18} strokeWidth={1.5} />
          {activeTab === 'courses' ? 'Tạo khóa học' : 'Thêm danh mục'}
        </button>
      </div>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-success-line)] bg-[var(--color-success-soft)] px-4 py-3 text-sm text-[var(--color-success)]">
          {notice}
          <button type="button" onClick={() => setNotice('')} aria-label="Đóng thông báo" className="rounded-[var(--radius-control)] p-1 text-[var(--color-success)] transition-colors hover:bg-[var(--color-success-line)]">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-danger-line)] bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]">
          {error}
          <button type="button" onClick={() => setError('')} aria-label="Đóng thông báo lỗi" className="rounded-[var(--radius-control)] p-1 text-[var(--color-danger)] transition-colors hover:bg-[var(--color-danger-line)]">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <section aria-label="Thống kê khóa học" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={`${cardClass} flex items-center gap-4`}>
          <BookOpen size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{data?.stats.totalCourses ?? 0}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Tổng khóa học</p>
          </div>
        </div>
        <div className={`${cardClass} flex items-center gap-4`}>
          <CheckCircle2 size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{data?.stats.publishedCourses ?? 0}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Đang hoạt động</p>
          </div>
        </div>
        <div className={`${cardClass} flex items-center gap-4`}>
          <Clock3 size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{data?.stats.pendingCourses ?? 0}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Chờ kiểm duyệt</p>
          </div>
        </div>
        <div className={`${cardClass} flex items-center gap-4`}>
          <GraduationCap size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{data?.stats.activeEnrollments.toLocaleString('vi-VN') ?? 0}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Lượt học đang hoạt động</p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="flex border-b border-[var(--color-line)] px-6">
          <button type="button" onClick={() => setActiveTab('courses')} className={`border-b-2 px-4 py-3.5 text-sm font-medium transition-colors ${activeTab === 'courses' ? 'border-[var(--color-accent)] text-[var(--color-accent)]' : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'}`}>
            Khóa học
          </button>
          <button type="button" onClick={() => setActiveTab('categories')} className={`border-b-2 px-4 py-3.5 text-sm font-medium transition-colors ${activeTab === 'categories' ? 'border-[var(--color-accent)] text-[var(--color-accent)]' : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'}`}>
            Danh mục ({data?.categories.length ?? 0})
          </button>
        </div>

        {activeTab === 'courses' ? (
          <>
            <div className="flex flex-col gap-3 border-b border-[var(--color-line)] p-4 xl:flex-row xl:items-center">
              <div className="flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-1">
                {(['all', ...courseStatuses] as const).map((status) => {
                  const label = status === 'all' ? 'Tất cả' : courseStatusLabels[status];
                  const count = data?.statusCounts[status] ?? 0;
                  return (
                    <button key={status} type="button" onClick={() => setStatusFilter(status)} className={`rounded-[var(--radius-control)] px-3 py-2 text-xs font-medium transition-colors ${statusFilter === status ? 'bg-[var(--color-surface)] text-[var(--color-accent)]' : 'text-[var(--color-secondary)] hover:text-[var(--color-ink)]'}`}>
                      {label} <span className="ml-1 font-mono text-[var(--color-muted)]">{count}</span>
                    </button>
                  );
                })}
              </div>
              <div className="relative min-w-0 flex-1">
                <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
                <input aria-label="Tìm khóa học" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm khóa học" className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] py-2.5 pl-9 pr-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus-visible:border-[var(--color-accent-line)]" />
              </div>
              <select aria-label="Lọc theo giảng viên" value={instructorFilter} onChange={(event) => setInstructorFilter(event.target.value)} className={controlClass}>
                <option value="all">Tất cả giảng viên</option>
                {data?.instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.fullName}</option>)}
              </select>
            </div>
            {loading ? (
              <div className="px-6 py-12 text-center text-sm text-[var(--color-secondary)]">Đang tải khóa học...</div>
            ) : visibleCourses.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-[var(--color-muted)]">{data?.courses.length ? 'Không tìm thấy khóa học phù hợp.' : 'Chưa có khóa học nào trong hệ thống.'}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[var(--color-surface-hover)] text-xs font-medium text-[var(--color-muted)]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Khóa học</th>
                      <th className="px-3 py-3 font-medium">Danh mục</th>
                      <th className="px-3 py-3 font-medium">Giảng viên</th>
                      <th className="px-3 py-3 font-medium">Học viên</th>
                      <th className="px-3 py-3 font-medium">Hoàn thành</th>
                      <th className="px-3 py-3 font-medium">Trạng thái</th>
                      <th className="px-3 py-3 font-medium">Ngày tạo</th>
                      <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-line)]">
                    {visibleCourses.map((course) => (
                      <tr key={course.id} className="transition-colors hover:bg-[var(--color-surface-hover)]">
                        <td className="px-4 py-3.5">
                          <p className="max-w-[200px] truncate font-medium text-[var(--color-ink)]" title={course.title}>{course.title}</p>
                          <p className="mt-1 text-xs text-[var(--color-muted)]">{course.chapterCount} chương</p>
                        </td>
                        <td className="max-w-[140px] truncate px-3 py-3.5 text-[var(--color-secondary)]" title={course.category.name}>{course.category.name}</td>
                        <td className="px-3 py-3.5">
                          <p className="max-w-[150px] truncate font-medium text-[var(--color-secondary)]" title={course.instructor.fullName}>{course.instructor.fullName}</p>
                          <p className="mt-0.5 max-w-[150px] truncate text-xs text-[var(--color-muted)]" title={course.instructor.email}>{course.instructor.email}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 font-medium text-[var(--color-secondary)]">{course.studentCount.toLocaleString('vi-VN')}</td>
                        <td className="whitespace-nowrap px-3 py-3.5 font-medium text-[var(--color-secondary)]">{course.completedStudentCount.toLocaleString('vi-VN')}</td>
                        <td className="px-3 py-3.5">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-[var(--color-secondary)]">
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusDot(course.status)}`} />
                            {courseStatusLabels[course.status]}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3.5 font-mono text-xs text-[var(--color-muted)]">{new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(course.createdAt))}</td>
                        <td className="whitespace-nowrap px-4 py-3.5">
                          <div className="flex justify-end gap-1">
                            {course.status === 'Pending' && (
                              <>
                                <button type="button" disabled={actionId === course.id} onClick={() => void changeCourseStatus(course, 'Published')} title="Duyệt và xuất bản" aria-label={`Duyệt ${course.title}`} className="rounded-[var(--radius-control)] p-2 text-emerald-700 transition-colors hover:bg-emerald-50 focus-visible:bg-emerald-50 disabled:opacity-50">
                                  <Check size={16} strokeWidth={1.5} />
                                </button>
                                <button type="button" disabled={actionId === course.id} onClick={() => void changeCourseStatus(course, 'Draft')} title="Từ chối và chuyển về Draft" aria-label={`Từ chối ${course.title}`} className="rounded-[var(--radius-control)] px-2 py-1 text-xs font-medium text-amber-700 transition-colors hover:bg-amber-50 focus-visible:bg-amber-50 disabled:opacity-50">
                                  Từ chối
                                </button>
                              </>
                            )}
                            <button type="button" onClick={() => openEditCourse(course)} title="Chỉnh sửa khóa học" aria-label={`Chỉnh sửa ${course.title}`} className={rowAction}>
                              <Pencil size={16} strokeWidth={1.5} />
                            </button>
                            <button type="button" disabled={actionId === course.id} onClick={() => void toggleCourseLock(course)} title={course.status === 'Archived' ? 'Mở khóa khóa học' : 'Khóa khóa học'} aria-label={`${course.status === 'Archived' ? 'Mở khóa' : 'Khóa'} ${course.title}`} className={`${rowAction} disabled:cursor-not-allowed`}>
                              {course.status === 'Archived' ? <LockKeyholeOpen size={16} strokeWidth={1.5} /> : <LockKeyhole size={16} strokeWidth={1.5} />}
                            </button>
                            <button type="button" disabled={actionId === course.id} onClick={() => void deleteCourse(course)} title="Xóa khóa học" aria-label={`Xóa ${course.title}`} className={`${rowAction} hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed`}>
                              <Trash2 size={16} strokeWidth={1.5} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="border-t border-[var(--color-line)] px-6 py-3 text-xs text-[var(--color-muted)]">Hiển thị {visibleCourses.length} / {data?.courses.length ?? 0} khóa học</div>
          </>
        ) : (
          <>
            {loading ? (
              <div className="px-6 py-12 text-center text-sm text-[var(--color-secondary)]">Đang tải danh mục...</div>
            ) : !data?.categories.length ? (
              <div className="px-6 py-12 text-center text-sm text-[var(--color-muted)]">Chưa có danh mục nào. Hãy thêm danh mục trước khi tạo khóa học.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-[var(--color-surface-hover)] text-xs font-medium text-[var(--color-muted)]">
                    <tr>
                      <th className="px-6 py-3 font-medium">Danh mục</th>
                      <th className="px-4 py-3 font-medium">Mô tả</th>
                      <th className="px-4 py-3 font-medium">Khóa học</th>
                      <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-line)]">
                    {data.categories.map((category) => (
                      <tr key={category.id} className="transition-colors hover:bg-[var(--color-surface-hover)]">
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center gap-2 font-medium text-[var(--color-ink)]">
                            <Tag size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" />
                            {category.name}
                          </span>
                        </td>
                        <td className="max-w-lg px-4 py-4 text-[var(--color-secondary)]">{category.description || '—'}</td>
                        <td className="px-4 py-4 text-[var(--color-secondary)]">{category.courseCount}</td>
                        <td className="px-4 py-4">
                          <div className="flex justify-end gap-1">
                            <button type="button" onClick={() => openEditCategory(category)} title="Chỉnh sửa danh mục" aria-label={`Chỉnh sửa ${category.name}`} className={rowAction}>
                              <Pencil size={16} strokeWidth={1.5} />
                            </button>
                            <button type="button" disabled={actionId === category.id || category.courseCount > 0} onClick={() => void deleteCategory(category)} title={category.courseCount ? 'Không thể xóa danh mục đang có khóa học' : 'Xóa danh mục'} aria-label={`Xóa ${category.name}`} className={`${rowAction} hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40`}>
                              <Trash2 size={16} strokeWidth={1.5} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>

      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setModal(null);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="admin-course-form-title" className={`${cardClass} my-auto w-full max-w-xl`}>
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="admin-course-form-title" className="text-lg font-medium text-[var(--color-ink)]">
                  {modal === 'course'
                    ? editingCourse ? 'Chỉnh sửa khóa học' : 'Tạo khóa học'
                    : editingCategory ? 'Chỉnh sửa danh mục' : 'Thêm danh mục'}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-secondary)]">
                  {modal === 'course' ? 'Thông tin được lưu vào dữ liệu khóa học hiện có.' : 'Cập nhật tên và mô tả danh mục.'}
                </p>
              </div>
              <button type="button" disabled={saving} onClick={() => setModal(null)} aria-label="Đóng biểu mẫu" className="rounded-[var(--radius-control)] p-2 text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>
            {modal === 'course' ? (
              <form onSubmit={submitCourse} className="flex flex-col gap-4">
                <Input label="Tên khóa học" value={courseForm.title} onChange={(event) => setCourseForm({ ...courseForm, title: event.target.value })} maxLength={200} required />
                <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                  Mô tả
                  <textarea value={courseForm.description} onChange={(event) => setCourseForm({ ...courseForm, description: event.target.value })} rows={3} className="resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-3 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]" />
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                  Danh mục
                  <select required value={courseForm.categoryId} onChange={(event) => setCourseForm({ ...courseForm, categoryId: event.target.value })} className={modalControlClass}>
                    <option value="" disabled>Chọn danh mục</option>
                    {data?.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                  Giảng viên phụ trách
                  <select required value={courseForm.instructorId} onChange={(event) => setCourseForm({ ...courseForm, instructorId: event.target.value })} className={modalControlClass}>
                    <option value="" disabled>Chọn giảng viên</option>
                    {data?.instructors.map((instructor) => <option key={instructor.id} value={instructor.id}>{instructor.fullName} — {instructor.email}</option>)}
                  </select>
                </label>
                {editingCourse && (
                  <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                    Trạng thái
                    <select value={courseForm.status} onChange={(event) => setCourseForm({ ...courseForm, status: event.target.value as CourseStatus })} className={modalControlClass}>
                      {courseStatuses.map((status) => <option key={status} value={status}>{courseStatusLabels[status]}</option>)}
                    </select>
                  </label>
                )}
                {!courseFormReady && <p className="rounded-[var(--radius-control)] bg-amber-50 px-3 py-2 text-sm text-amber-800">Cần có ít nhất một danh mục và một giảng viên đang hoạt động để tạo khóa học.</p>}
                {error && <p role="alert" className="rounded-[var(--radius-control)] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <div className="mt-2 flex justify-end gap-3">
                  <button type="button" disabled={saving} onClick={() => setModal(null)} className={secondaryButton}>Hủy</button>
                  <button type="submit" disabled={saving || !courseFormReady} className={primaryButton}>{saving ? 'Đang lưu...' : editingCourse ? 'Lưu thay đổi' : 'Tạo khóa học'}</button>
                </div>
              </form>
            ) : (
              <form onSubmit={submitCategory} className="flex flex-col gap-4">
                <Input label="Tên danh mục" value={categoryForm.name} onChange={(event) => setCategoryForm({ ...categoryForm, name: event.target.value })} maxLength={100} required />
                <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                  Mô tả
                  <textarea value={categoryForm.description} onChange={(event) => setCategoryForm({ ...categoryForm, description: event.target.value })} rows={4} className="resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-3 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]" />
                </label>
                {error && <p role="alert" className="rounded-[var(--radius-control)] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
                <div className="mt-2 flex justify-end gap-3">
                  <button type="button" disabled={saving} onClick={() => setModal(null)} className={secondaryButton}>Hủy</button>
                  <button type="submit" disabled={saving} className={primaryButton}>{saving ? 'Đang lưu...' : editingCategory ? 'Lưu thay đổi' : 'Thêm danh mục'}</button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
