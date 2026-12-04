"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Check,
  CircleAlert,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  ListChecks,
  Pencil,
  RefreshCw,
  Save,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  X,
} from 'lucide-react';

const AUTH_URL = 'http://localhost:5000/api/auth';
const TEACHER_URL = 'http://localhost:5000/api/teacher';

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

type Account = {
  fullName?: string;
  email?: string;
  studentId?: string | null;
  role?: string;
};

type Course = {
  id: number;
  title: string;
};

type LayoutData = {
  fullName?: string;
  notificationCount?: number;
};

type DashboardData = {
  courseId: number;
  courseName: string;
  totalStudentsClass: number;
  publishedLessonCount?: number;
  stats: {
    totalStudents: number;
    activeStudents: number;
    courseCompletion: number;
    completedStudents: number;
    inProgressStudents: number;
    notStartedStudents: number;
    avgScore: number | null;
  };
  pendingApprovals: number;
};

type DashboardEnvelope = ApiEnvelope<DashboardData | null> & {
  courses?: Course[];
};

type EssayAttempt = {
  attemptId: number;
  status: string;
  submittedAt: string;
  currentScore: number;
  maxScore: number;
  student: {
    name: string;
    email: string;
    studentId: string | null;
  };
  quizTitle: string;
  courseName: string;
  chapterName: string;
  lessonName: string;
  questions: unknown[];
};

type TeacherStats = {
  courseCount: number;
  totalStudents: number;
  activeStudents: number;
  completedStudents: number;
  inProgressStudents: number;
  notStartedStudents: number;
  classProgress: number;
  avgScore: number | null;
  pendingApprovals: number;
  pendingGrading: number;
  unreadNotifications: number;
};

type Tab = 'overview' | 'grading' | 'courses';

const DEFAULT_STATS: TeacherStats = {
  courseCount: 0,
  totalStudents: 0,
  activeStudents: 0,
  completedStudents: 0,
  inProgressStudents: 0,
  notStartedStudents: 0,
  classProgress: 0,
  avgScore: null,
  pendingApprovals: 0,
  pendingGrading: 0,
  unreadNotifications: 0,
};

const fetchJson = async <T,>(input: string, init?: RequestInit) => {
  const response = await fetch(input, init);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Máy chủ không trả về dữ liệu JSON. Vui lòng kiểm tra API backend.');
  }
  const payload = (await response.json()) as T;
  return { response, payload };
};

const ensureOk = (response: Response, payload: { success?: boolean; message?: string }) => {
  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'Không thể tải dữ liệu hồ sơ.');
  }
};

const requireEnvelope = <T,>(response: Response, payload: ApiEnvelope<T>) => {
  ensureOk(response, payload);
  return payload.data;
};

const formatNumber = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.max(0, value));

const formatDateTime = (value?: string | null) => {
  if (!value) return 'Không xác định';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN');
};

const readStoredUser = (): Account => {
  if (typeof window === 'undefined') return {};
  const sources = [localStorage.getItem('userInfo'), localStorage.getItem('user')];
  for (const source of sources) {
    if (!source) continue;
    try {
      const parsed = JSON.parse(source) as Account & { user?: Account };
      if (parsed?.user) return parsed.user;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      continue;
    }
  }
  return {};
};

const persistAccount = (account: Account) => {
  const localUser = readStoredUser();
  const nextUser = { ...localUser, ...account };
  const serialized = JSON.stringify(nextUser);
  localStorage.setItem('userInfo', serialized);
  localStorage.setItem('user', serialized);
  window.dispatchEvent(new CustomEvent('account-profile-updated', { detail: nextUser }));
  return nextUser;
};

export default function TeacherProfilePage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [stats, setStats] = useState<TeacherStats>(DEFAULT_STATS);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [essayAttempts, setEssayAttempts] = useState<EssayAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState({ fullName: '', email: '' });
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        router.push('/login');
        return;
      }

      try {
        const headers = { Authorization: `Bearer ${token}` };
        const [accountCall, layoutCall, dashboardCall] = await Promise.all([
          fetchJson<ApiEnvelope<Account>>(`${AUTH_URL}/profile`, { headers }),
          fetchJson<ApiEnvelope<LayoutData>>(`${TEACHER_URL}/layout`, { headers }),
          fetchJson<DashboardEnvelope>(`${TEACHER_URL}/dashboard`, { headers }),
        ]);

        const nextAccount = requireEnvelope(accountCall.response, accountCall.payload) || {};
        const layout = requireEnvelope(layoutCall.response, layoutCall.payload) || {};
        ensureOk(dashboardCall.response, dashboardCall.payload);

        let pendingEssayAttempts: EssayAttempt[] = [];
        try {
          const essayCall = await fetchJson<ApiEnvelope<EssayAttempt[]>>(`${TEACHER_URL}/essay-attempts`, { headers });
          pendingEssayAttempts = requireEnvelope(essayCall.response, essayCall.payload) || [];
        } catch (essayError) {
          console.error('Không thể tải danh sách bài chờ chấm:', essayError);
        }

        if (!active) return;

        const nextUser = persistAccount(nextAccount);
        const dashboard = dashboardCall.payload.data;
        const availableCourses = dashboardCall.payload.courses || [];
        const classStats = dashboard?.stats;

        setAccount(nextUser);
        setDashboardData(dashboard ?? null);
        setCourses(availableCourses);
        setEssayAttempts(pendingEssayAttempts);
        setFormData({
          fullName: nextAccount.fullName || nextUser.fullName || '',
          email: nextAccount.email || nextUser.email || '',
        });
        setStats({
          courseCount: availableCourses.length,
          totalStudents: classStats?.totalStudents || 0,
          activeStudents: classStats?.activeStudents || 0,
          completedStudents: classStats?.completedStudents || 0,
          inProgressStudents: classStats?.inProgressStudents || 0,
          notStartedStudents: classStats?.notStartedStudents || 0,
          classProgress: classStats?.courseCompletion || 0,
          avgScore: classStats?.avgScore ?? null,
          pendingApprovals: dashboard?.pendingApprovals || 0,
          pendingGrading: pendingEssayAttempts.length,
          unreadNotifications: layout.notificationCount || 0,
        });
      } catch (loadError) {
        console.error('Lỗi tải hồ sơ giảng viên:', loadError);
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Không thể tải hồ sơ giảng viên.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadProfile();
    return () => {
      active = false;
    };
  }, [router, refreshKey]);

  const classProgress = Math.min(100, Math.max(0, stats.classProgress));
  const currentCourseName = dashboardData?.courseName || 'Chưa có khóa học đang quản lý';

  const progressRows = useMemo(() => [
    { label: 'Đã hoàn thành', value: stats.completedStudents, icon: Award },
    { label: 'Đang học', value: stats.inProgressStudents, icon: TrendingUp },
    { label: 'Chưa bắt đầu', value: stats.notStartedStudents, icon: BookOpen },
  ], [stats.completedStudents, stats.inProgressStudents, stats.notStartedStudents]);

  const submitProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice('');
    setError('');

    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      setSaving(false);
      return;
    }

    try {
      const updateCall = await fetchJson<ApiEnvelope<Account>>(`${AUTH_URL}/profile`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fullName: formData.fullName.trim(),
          email: formData.email.trim(),
        }),
      });
      const nextAccount = requireEnvelope(updateCall.response, updateCall.payload);
      if (!nextAccount) {
        throw new Error('Không thể cập nhật thông tin tài khoản.');
      }

      const nextUser = persistAccount(nextAccount);
      setAccount(nextUser);
      setFormData({ fullName: nextAccount.fullName || '', email: nextAccount.email || '' });
      setIsEditing(false);
      setNotice(updateCall.payload.message || 'Đã cập nhật thông tin tài khoản.');
    } catch (saveError) {
      console.error('Lỗi cập nhật hồ sơ giảng viên:', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Không thể cập nhật thông tin tài khoản.');
    } finally {
      setSaving(false);
    }
  };

  const closeEdit = () => {
    setIsEditing(false);
    setNotice('');
    setFormData({ fullName: account?.fullName || '', email: account?.email || '' });
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải hồ sơ giảng viên
        </span>
      </div>
    );
  }

  const displayName = account?.fullName || 'Giảng viên PyLearn';
  const initials = displayName.trim().split(/\s+/).slice(-2).map((part) => part[0]).join('').toUpperCase();

  return (
    <div className="mx-auto max-w-6xl pb-12">
      {error && (
        <div role="alert" className="mb-6 flex flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)] sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError('');
              setRefreshKey((key) => key + 1);
            }}
            className="shrink-0 text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
          >
            Thử lại
          </button>
        </div>
      )}

      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="border-b border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5 sm:p-7">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <div
                aria-hidden="true"
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] text-lg font-medium text-[var(--color-ink)] sm:h-20 sm:w-20 sm:text-xl"
              >
                {initials}
              </div>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-medium text-[var(--color-ink)] sm:text-2xl">{displayName}</h1>
                <p className="mt-1 truncate text-sm text-[var(--color-secondary)]">{account?.email || 'Chưa cập nhật email'}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted)]">
                  <span className="inline-flex items-center gap-2">
                    <UserRound size={16} strokeWidth={1.5} aria-hidden="true" />
                    Mã tài khoản {account?.studentId || 'Chưa cập nhật'}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                    Vai trò {account?.role || 'Giảng viên'}
                  </span>
                </div>
              </div>
            </div>
            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-2 self-start rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
              >
                <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
                Chỉnh sửa hồ sơ
              </button>
            )}
          </div>
        </div>

        {notice && (
          <p role="status" className="border-b border-[var(--color-line)] bg-[var(--color-accent-soft)] px-5 py-3 text-sm text-[var(--color-accent)] sm:px-7">{notice}</p>
        )}

        {isEditing ? (
          <form onSubmit={submitProfile} className="p-5 sm:p-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-2 text-sm text-[var(--color-secondary)]">
                Họ và tên
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={formData.fullName}
                  onChange={(event) => setFormData({ ...formData, fullName: event.target.value })}
                  className="h-10 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent-line)] focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-2 text-sm text-[var(--color-secondary)]">
                Email
                <input
                  type="email"
                  required
                  maxLength={150}
                  value={formData.email}
                  onChange={(event) => setFormData({ ...formData, email: event.target.value })}
                  className="h-10 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 text-sm text-[var(--color-ink)] focus:border-[var(--color-accent-line)] focus:outline-none"
                />
              </label>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
              >
                <Save size={16} strokeWidth={1.5} aria-hidden="true" />
                {saving ? 'Đang lưu' : 'Lưu thay đổi'}
              </button>
              <button
                type="button"
                onClick={closeEdit}
                className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-5 py-2.5 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
              >
                <X size={16} strokeWidth={1.5} aria-hidden="true" />
                Hủy
              </button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-wrap gap-1 border-b border-[var(--color-line)] bg-[var(--color-surface-hover)] px-5 sm:px-7">
              {([
                ['overview', 'Tổng quan', UserRound],
                ['grading', 'Chờ chấm', ClipboardCheck],
                ['courses', 'Khóa học', BookOpen],
              ] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm transition-colors ${
                    activeTab === key
                      ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                      : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                  {label}
                  {key === 'grading' && stats.pendingGrading > 0 && (
                    <span className="rounded-full bg-[var(--color-accent-soft)] px-2 py-0.5 text-xs tabular-nums text-[var(--color-accent)]">
                      {stats.pendingGrading}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-7">
              {activeTab === 'overview' && (
                <div className="flex flex-col gap-7">
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <BookOpen size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.courseCount)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Khóa học phụ trách</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <GraduationCap size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.totalStudents)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Học viên lớp hiện tại</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <Clock3 size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.pendingApprovals)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Đơn ghi danh chờ duyệt</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <ListChecks size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.pendingGrading)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Bài tự luận chờ chấm</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="text-sm font-medium text-[var(--color-ink)]">Tiến độ lớp hiện tại</h2>
                        <span className="text-sm tabular-nums text-[var(--color-secondary)]">{classProgress}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]" role="progressbar" aria-label="Tiến độ lớp hiện tại" aria-valuenow={classProgress} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${classProgress}%` }} />
                      </div>
                      <p className="mt-3 text-xs leading-6 text-[var(--color-secondary)]">{currentCourseName}</p>
                    </section>
                    <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                      <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
                        <Sparkles size={16} strokeWidth={1.5} className="text-[var(--color-accent)]" aria-hidden="true" />
                        Kết quả lớp hiện tại
                      </div>
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">
                        {stats.avgScore === null ? '—' : `${stats.avgScore}%`}
                      </p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">
                        Điểm trung bình · {stats.activeStudents}/{stats.totalStudents} học viên đang học
                      </p>
                    </section>
                  </div>

                  <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <h2 className="text-sm font-medium text-[var(--color-ink)]">Tình trạng học viên</h2>
                    <div className="mt-4 flex flex-col gap-4">
                      {progressRows.map(({ label, value, icon: Icon }) => {
                        const percent = stats.totalStudents > 0 ? Math.round((value / stats.totalStudents) * 100) : 0;
                        return (
                          <div key={label}>
                            <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                              <span className="inline-flex items-center gap-2 text-[var(--color-secondary)]">
                                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                                {label}
                              </span>
                              <span className="tabular-nums text-[var(--color-ink)]">{value} học viên · {percent}%</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
                              <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${percent}%` }} />
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3 text-xs">
                        <span className="inline-flex items-center gap-2 text-[var(--color-secondary)]">
                          <ClipboardCheck size={16} strokeWidth={1.5} aria-hidden="true" />
                          Thông báo chưa đọc
                        </span>
                        <span className="tabular-nums text-[var(--color-ink)]">{formatNumber(stats.unreadNotifications)}</span>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <h2 className="text-sm font-medium text-[var(--color-ink)]">Thông tin tài khoản</h2>
                    <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                        <dt className="text-xs text-[var(--color-muted)]">Email</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{account?.email || 'Chưa cập nhật'}</dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                        <dt className="text-xs text-[var(--color-muted)]">Mã tài khoản</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{account?.studentId || 'Chưa cập nhật'}</dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3 sm:col-span-2">
                        <dt className="text-xs text-[var(--color-muted)]">Vai trò</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{account?.role || 'Giảng viên'}</dd>
                      </div>
                    </dl>
                  </section>
                </div>
              )}

              {activeTab === 'grading' && (
                essayAttempts.length === 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-6 py-12 text-center">
                    <Check size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
                    <h2 className="text-base font-medium text-[var(--color-ink)]">Không có bài nào chờ chấm</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
                      Bài tự luận của học viên sẽ xuất hiện tại đây sau khi nộp bài kiểm tra.
                    </p>
                  </div>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {essayAttempts.map((attempt) => (
                      <li key={attempt.attemptId} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--color-ink)]">{attempt.quizTitle}</p>
                            <p className="mt-1 text-xs text-[var(--color-secondary)]">
                              {attempt.student.name || attempt.student.email} · {attempt.courseName}
                            </p>
                          </div>
                          <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-1 text-xs text-[var(--color-accent)]">
                            {attempt.currentScore}/{attempt.maxScore} điểm
                          </span>
                        </div>
                        <p className="mt-3 text-xs text-[var(--color-muted)]">Nộp lúc {formatDateTime(attempt.submittedAt)}</p>
                      </li>
                    ))}
                    <li className="pt-1">
                      <Link href="/teacher/essay-grading" className="inline-flex items-center gap-2 text-sm text-[var(--color-accent)] hover:underline">
                        Mở trang chấm bài
                        <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
                      </Link>
                    </li>
                  </ol>
                )
              )}

              {activeTab === 'courses' && (
                courses.length === 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-6 py-12 text-center">
                    <BookOpen size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
                    <h2 className="text-base font-medium text-[var(--color-ink)]">Chưa có khóa học</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
                      Các khóa học bạn phụ trách sẽ hiển thị tại đây.
                    </p>
                  </div>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {courses.map((course) => (
                      <li key={course.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--color-ink)]">{course.title}</p>
                          {dashboardData?.courseId === course.id && (
                            <p className="mt-1 text-xs text-[var(--color-muted)]">Lớp đang xem trong dashboard</p>
                          )}
                        </div>
                        <Link href="/teacher/courses" className="inline-flex items-center gap-2 text-sm text-[var(--color-accent)] hover:underline">
                          Quản lý
                          <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ol>
                )
              )}
            </div>
          </>
        )}
      </section>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
        <Target size={16} strokeWidth={1.5} aria-hidden="true" />
        {currentCourseName} · {formatNumber(stats.totalStudents)} học viên · {stats.avgScore === null ? 'Chưa có điểm' : `${stats.avgScore}% điểm trung bình`}
      </div>
    </div>
  );
}
