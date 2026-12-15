"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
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
const API_URL = 'http://localhost:5000/api/student';

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

type User = {
  fullName?: string;
  email?: string;
  studentId?: string | null;
  role?: string;
  phone?: string;
  dateOfBirth?: string;
  address?: string;
  bio?: string;
};

type Stats = {
  coursesEnrolled: number;
  coursesCompleted: number;
  lessonsCompleted: number;
  exercisesCompleted: number;
  quizzesPassed: number;
  avgQuizScore: number;
  totalLearningMinutes: number;
  currentStreak: number;
  overallProgress: number;
  overallMastery: number;
  completedExercises: number;
  studyConsistency: number;
  consistencyFreq: string;
  masteryLevel: string;
};

type Activity = {
  type: 'enrollment' | 'lesson' | 'exercise' | 'quiz' | string;
  title: string;
  date: string;
};

type Certificate = {
  courseTitle: string;
  score: number;
  completionDate: string;
};

type Dashboard = {
  overallMastery?: number;
  totalLessonsLearned?: number;
  avgScore?: number;
  studyTimeHours?: number;
  completedExercises?: number;
  availableCourses?: { id: number; title: string }[];
  completedCourses?: { id: number; title: string }[];
  completedCoursesCount?: number;
  currentCourse?: {
    courseId: number;
    courseName: string;
    progressPercent: number;
    completedLessons: number;
    totalLessons: number;
    completed?: boolean;
  } | null;
};

type LearningProfile = {
  overallMastery?: number;
  masteryLevel?: string;
  avgScore?: number;
  studyConsistency?: number;
  consistencyFreq?: string;
  totalStudyTime?: string;
  streak?: number;
  knowledgeMastery?: { name: string; score: number; status: string }[];
};

type ResultItem = {
  attemptId: number;
  title: string;
  type: string;
  startTime: string;
  endTime: string | null;
  score: number | null;
  maxScore: number;
  percentage: number | null;
  passed: boolean | null;
};

type ResultsData = {
  results?: ResultItem[];
};

const DEFAULT_STATS: Stats = {
  coursesEnrolled: 0,
  coursesCompleted: 0,
  lessonsCompleted: 0,
  exercisesCompleted: 0,
  quizzesPassed: 0,
  avgQuizScore: 0,
  totalLearningMinutes: 0,
  currentStreak: 0,
  overallProgress: 0,
  overallMastery: 0,
  completedExercises: 0,
  studyConsistency: 0,
  consistencyFreq: 'Chưa có dữ liệu hoạt động',
  masteryLevel: 'Chưa có dữ liệu',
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

const requireEnvelope = <T,>(response: Response, payload: ApiEnvelope<T>) => {
  if (!response.ok || payload.success === false) {
    throw new Error(payload.message || 'Không thể tải dữ liệu hồ sơ.');
  }
  return payload.data;
};

const parseStudyMinutes = (value?: string) => {
  if (!value) return null;
  const match = value.match(/^([\d.,]+)\s*(giờ|phút)$/);
  if (!match) return null;
  const amount = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(amount)) return null;
  return match[2] === 'giờ' ? Math.round(amount * 60) : Math.round(amount);
};

const formatNumber = (value: number) => new Intl.NumberFormat('vi-VN').format(Math.max(0, value));

const formatDate = (value?: string | null) => {
  if (!value) return 'Chưa cập nhật';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Chưa cập nhật' : date.toLocaleDateString('vi-VN');
};

const formatDateTime = (value?: string | null) => {
  if (!value) return 'Không xác định';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Không xác định' : date.toLocaleString('vi-VN');
};

const readStoredUser = (): User => {
  if (typeof window === 'undefined') return {};
  const sources = [localStorage.getItem('userInfo'), localStorage.getItem('user')];
  for (const source of sources) {
    if (!source) continue;
    try {
      const parsed = JSON.parse(source) as User & { user?: User };
      if (parsed?.user) return parsed.user;
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      continue;
    }
  }
  return {};
};

const persistAccount = (account: User) => {
  const localUser = readStoredUser();
  const nextUser = { ...localUser, ...account };
  const serialized = JSON.stringify(nextUser);
  localStorage.setItem('userInfo', serialized);
  localStorage.setItem('user', serialized);
  window.dispatchEvent(new CustomEvent('account-profile-updated', { detail: nextUser }));
  return nextUser;
};

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<User>({});
  const [stats, setStats] = useState<Stats>(DEFAULT_STATS);
  const [recentResults, setRecentResults] = useState<ResultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'overview' | 'activity' | 'certificates'>('overview');
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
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
        const [accountCall, learningCall, dashboardCall] = await Promise.all([
          fetchJson<ApiEnvelope<User>>(`${AUTH_URL}/profile`, { headers }),
          fetchJson<ApiEnvelope<LearningProfile>>(`${API_URL}/profile`, { headers }),
          fetchJson<ApiEnvelope<Dashboard>>(`${API_URL}/dashboard`, { headers }),
        ]);

        const account = requireEnvelope(accountCall.response, accountCall.payload) || {};
        const learning = requireEnvelope(learningCall.response, learningCall.payload) || {};
        const dash = requireEnvelope(dashboardCall.response, dashboardCall.payload) || {};

        let results: ResultItem[] = [];
        try {
          const resultsCall = await fetchJson<ApiEnvelope<ResultsData>>(`${API_URL}/results`, { headers });
          results = requireEnvelope(resultsCall.response, resultsCall.payload)?.results || [];
        } catch (resultsError) {
          console.error('Không thể tải kết quả học tập cho hồ sơ:', resultsError);
        }

        if (!active) return;

        const nextUser = persistAccount(account);
        const completedExercises = dash.completedExercises || 0;
        const gradedQuizPercentages = results
          .filter((item) => item.type === 'Quiz' && item.percentage !== null)
          .map((item) => Number(item.percentage) || 0);
        const avgScore = gradedQuizPercentages.length > 0
          ? gradedQuizPercentages.reduce((sum, val) => sum + val, 0) / gradedQuizPercentages.length
          : (dash.avgScore ?? learning.avgScore ?? 0);

        setUser(nextUser);
        setRecentResults(results);
        setFormData({
          fullName: account.fullName || nextUser.fullName || '',
          email: account.email || nextUser.email || '',
        });
        setStats({
          ...DEFAULT_STATS,
          coursesEnrolled: dash.availableCourses?.length || 0,
          coursesCompleted: dash.completedCoursesCount ?? dash.completedCourses?.length ?? (dash.currentCourse?.completed ? 1 : 0),
          lessonsCompleted: dash.totalLessonsLearned || 0,
          exercisesCompleted: completedExercises,
          completedExercises,
          quizzesPassed: results.filter((item) => item.type === 'Quiz' && item.passed === true).length,
          avgQuizScore: Math.round(avgScore),
          totalLearningMinutes: parseStudyMinutes(learning.totalStudyTime) ?? Math.round((dash.studyTimeHours || 0) * 60),
          currentStreak: learning.streak || 0,
          overallProgress: dash.currentCourse?.progressPercent ?? learning.overallMastery ?? dash.overallMastery ?? 0,
          overallMastery: learning.overallMastery ?? dash.overallMastery ?? 0,
          studyConsistency: learning.studyConsistency || 0,
          consistencyFreq: learning.consistencyFreq || 'Chưa có dữ liệu hoạt động',
          masteryLevel: learning.masteryLevel || 'Chưa có dữ liệu',
        });
      } catch (loadError) {
        console.error('Lỗi tải hồ sơ người dùng:', loadError);
        if (active) {
          setError(loadError instanceof Error ? loadError.message : 'Không thể tải hồ sơ người dùng.');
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

  const activityList = useMemo<Activity[]>(() => recentResults.map((item) => ({
    type: item.type === 'Quiz' ? 'quiz' : 'exercise',
    title: `${item.title} · ${item.percentage !== null ? `${item.percentage}%` : `${item.score ?? 0}/${item.maxScore} điểm`}`,
    date: item.startTime,
  })), [recentResults]);

  const certificateList: Certificate[] = [];
  const overallProgress = Math.min(100, Math.max(0, stats.overallProgress));
  const quizPercent = Math.min(100, Math.max(0, stats.avgQuizScore));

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
      const updateCall = await fetchJson<ApiEnvelope<User>>(`${AUTH_URL}/profile`, {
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
      const account = requireEnvelope(updateCall.response, updateCall.payload);
      if (!account) {
        throw new Error('Không thể cập nhật thông tin tài khoản.');
      }

      const nextUser = persistAccount(account);
      setUser(nextUser);
      setFormData({ fullName: account.fullName || '', email: account.email || '' });
      setIsEditing(false);
      setNotice(updateCall.payload.message || 'Đã cập nhật thông tin tài khoản.');
    } catch (saveError) {
      console.error('Lỗi cập nhật hồ sơ:', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Không thể cập nhật hồ sơ.');
    } finally {
      setSaving(false);
    }
  };

  const closeEdit = () => {
    setIsEditing(false);
    setNotice('');
    setFormData({ fullName: user.fullName || '', email: user.email || '' });
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải hồ sơ
        </span>
      </div>
    );
  }

  const displayName = user.fullName || 'Học viên PyLearn';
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
                <p className="mt-1 truncate text-sm text-[var(--color-secondary)]">{user.email || 'Chưa cập nhật email'}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--color-muted)]">
                  <span className="inline-flex items-center gap-2">
                    <UserRound size={16} strokeWidth={1.5} aria-hidden="true" />
                    Mã học viên {user.studentId || 'Chưa cập nhật'}
                  </span>
                  <span className="inline-flex items-center gap-2">
                    <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                    Tỷ lệ học {stats.studyConsistency}% · {stats.consistencyFreq}
                  </span>
                </div>
              </div>
            </div>
            {!isEditing && (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex shrink-0 whitespace-nowrap items-center gap-2 self-start rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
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
                ['activity', 'Hoạt động', TrendingUp],
                ['certificates', 'Chứng nhận', Award],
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
                </button>
              ))}
            </div>

            <div className="p-5 sm:p-7">
              {activeTab === 'overview' && (
                <div className="flex flex-col gap-7">
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <GraduationCap size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.coursesEnrolled)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Khóa học đã đăng ký</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <Check size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.coursesCompleted)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Khóa học hoàn thành</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <BookOpen size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.lessonsCompleted)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Bài học hoàn thành</p>
                    </div>
                    <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                      <Award size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.quizzesPassed)}</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Quiz đã đạt</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <h2 className="text-sm font-medium text-[var(--color-ink)]">Tiến độ tổng thể</h2>
                        <span className="text-sm tabular-nums text-[var(--color-secondary)]">{overallProgress}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]" role="progressbar" aria-label="Tiến độ tổng thể" aria-valuenow={overallProgress} aria-valuemin={0} aria-valuemax={100}>
                        <div className={`h-full rounded-full ${overallProgress >= 100 ? 'bg-[var(--color-success)]' : 'bg-[var(--color-cyan)]'}`} style={{ width: `${overallProgress}%` }} />
                      </div>
                      <p className="mt-3 text-xs leading-6 text-[var(--color-secondary)]">
                        Dựa trên số bài học và bài tập bạn đã hoàn thành trong hệ thống.
                      </p>
                    </section>
                    <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                      <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
                        <Sparkles size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
                        Nhịp học hiện tại
                      </div>
                      <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{formatNumber(stats.currentStreak)} ngày liên tiếp</p>
                      <p className="mt-1 text-xs text-[var(--color-secondary)]">Tổng thời gian học {formatNumber(stats.totalLearningMinutes)} phút</p>
                    </section>
                  </div>

                  <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <h2 className="text-sm font-medium text-[var(--color-ink)]">Kết quả thực hành</h2>
                    <div className="mt-4 flex flex-col gap-4">
                      <div>
                        <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                          <span className="inline-flex items-center gap-2 text-[var(--color-secondary)]">
                            <ClipboardCheck size={16} strokeWidth={1.5} aria-hidden="true" />
                            Điểm quiz trung bình
                          </span>
                          <span className="tabular-nums text-[var(--color-ink)]">{quizPercent}%</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
                          <div className="h-full rounded-full bg-[var(--color-violet)]" style={{ width: `${quizPercent}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3 text-xs">
                        <span className="inline-flex items-center gap-2 text-[var(--color-secondary)]">
                          <ListChecks size={16} strokeWidth={1.5} aria-hidden="true" />
                          Bài tập đã hoàn thành
                        </span>
                        <span className="tabular-nums text-[var(--color-ink)]">{formatNumber(stats.completedExercises)} bài</span>
                      </div>
                    </div>
                  </section>

                  <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
                    <h2 className="text-sm font-medium text-[var(--color-ink)]">Thông tin tài khoản</h2>
                    <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                        <dt className="text-xs text-[var(--color-muted)]">Email</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{user.email || 'Chưa cập nhật'}</dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                        <dt className="text-xs text-[var(--color-muted)]">Mã học viên</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{user.studentId || 'Chưa cập nhật'}</dd>
                      </div>
                      <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3 sm:col-span-2">
                        <dt className="text-xs text-[var(--color-muted)]">Vai trò</dt>
                        <dd className="mt-1 text-[var(--color-ink)]">{user.role || 'Học viên'}</dd>
                      </div>
                    </dl>
                  </section>
                </div>
              )}

              {activeTab === 'activity' && (
                activityList.length === 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-6 py-12 text-center">
                    <TrendingUp size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
                    <h2 className="text-base font-medium text-[var(--color-ink)]">Chưa có hoạt động gần đây</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
                      Hoạt động học tập sẽ được ghi nhận khi bạn tham gia khóa học, hoàn thành bài học hoặc làm bài kiểm tra.
                    </p>
                  </div>
                ) : (
                  <ol className="flex flex-col gap-2">
                    {activityList.map((item, index) => (
                      <li key={`${item.type}-${item.date}-${index}`} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                        <span className="text-sm text-[var(--color-ink)]">{item.title}</span>
                        <span className="text-xs tabular-nums text-[var(--color-muted)]">{formatDateTime(item.date)}</span>
                      </li>
                    ))}
                  </ol>
                )
              )}

              {activeTab === 'certificates' && (
                certificateList.length === 0 ? (
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-6 py-12 text-center">
                    <Award size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
                    <h2 className="text-base font-medium text-[var(--color-ink)]">Chưa có chứng nhận</h2>
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
                      Chứng nhận sẽ xuất hiện sau khi bạn hoàn thành khóa học và đạt yêu cầu đánh giá.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {certificateList.map((item, index) => (
                      <div key={`${item.courseTitle}-${index}`} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                        <div className="flex items-start gap-3">
                          <Award size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--color-ink)]">{item.courseTitle}</p>
                            <p className="mt-1 text-xs tabular-nums text-[var(--color-secondary)]">Điểm hoàn thành {item.score}</p>
                            <p className="mt-1 text-xs text-[var(--color-muted)]">Hoàn thành {formatDate(item.completionDate)}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              )}
            </div>
          </>
        )}
      </section>

      <div className="mt-5 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
        <Target size={16} strokeWidth={1.5} aria-hidden="true" />
        {stats.masteryLevel} · Mức độ nắm vững {Math.round(stats.overallMastery)}% · {formatNumber(stats.completedExercises)} bài tập đã hoàn thành
      </div>
    </div>
  );
}
