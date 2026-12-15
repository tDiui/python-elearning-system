"use client";

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  GraduationCap,
  LoaderCircle,
  Map,
  RefreshCw,
  Sparkles,
  Target,
} from 'lucide-react';

const API_BASE_URL = 'http://localhost:5000/api/student';
const GENERATE_PATH_ENDPOINT = `${API_BASE_URL}/learning-path/generate`;

type ApiResponse<T> = {
  success: boolean;
  message?: string;
  data?: T;
};

type Course = {
  id: number;
  title: string;
  description?: string;
  progressPercent?: number;
  totalLessons?: number;
};

type KnowledgeSkill = {
  name: string;
  score: number;
  color?: string;
};

type LearningPathStep = {
  id: number;
  title: string;
  difficulty: string;
  reason: string;
  durationMinutes: number;
  isCompleted: boolean;
  isLocked: boolean;
  targetType: 'Lesson' | 'Exercise' | 'Quiz';
  targetId: number | null;
};

type Dashboard = {
  overallMastery?: number;
  avgScore?: number;
  hasScoreData?: boolean;
  studyTimeHours?: number;
  hasStudyTimeData?: boolean;
  totalLessonsLearned?: number;
  completedExercises?: number;
  hasLearningActivity?: boolean;
  learningPathStatus?: 'ready' | 'not_created';
  knowledgeMap?: KnowledgeSkill[];
  learningPath?: LearningPathStep[];
  learningPathTitle?: string | null;
  learningPathSource?: 'AI' | 'Fallback' | null;
};

type GeneratedPath = {
  pathId?: number;
  title: string;
  usedFallback: boolean;
  itemsCount: number;
  items: LearningPathStep[];
};

type GeneratedPathResult = Omit<GeneratedPath, 'items'> & { pathId: number };

const getSavedPath = (dashboard: Dashboard | null): GeneratedPath | null => {
  const items = dashboard?.learningPath || [];
  if (!items.length) return null;

  return {
    title: dashboard?.learningPathTitle || 'Lộ trình học tập cá nhân hóa',
    usedFallback: dashboard?.learningPathSource === 'Fallback',
    itemsCount: items.length,
    items
  };
};

const readApiResponse = async <T,>(response: Response): Promise<ApiResponse<T>> => {
  let payload: ApiResponse<T>;
  try {
    payload = await response.json() as ApiResponse<T>;
  } catch {
    if (response.status === 404) {
      throw new Error('API này chưa được khai báo. Vui lòng kiểm tra lại sau khi backend cập nhật route lộ trình.');
    }
    throw new Error(`Máy chủ trả về phản hồi không hợp lệ (HTTP ${response.status}).`);
  }
  if (!response.ok || !payload.success) {
    throw new Error(payload.message || 'Không thể tải dữ liệu. Vui lòng thử lại.');
  }
  return payload;
};

export default function LearningPathPage() {
  const router = useRouter();
  const [course, setCourse] = useState<Course | null>(null);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [generatedPath, setGeneratedPath] = useState<GeneratedPath | null>(null);
  const [generatedMessage, setGeneratedMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  const requestPageData = useCallback(async (token: string, signal?: AbortSignal) => {
    const headers = { Authorization: `Bearer ${token}` };
    const [courseResponse, dashboardResponse] = await Promise.all([
      fetch(`${API_BASE_URL}/courses`, { headers, signal }),
      fetch(`${API_BASE_URL}/dashboard`, { headers, signal }),
    ]);
    const [coursePayload, dashboardPayload] = await Promise.all([
      readApiResponse<Course | null>(courseResponse),
      readApiResponse<Dashboard>(dashboardResponse),
    ]);

    return {
      course: coursePayload.data || null,
      dashboard: dashboardPayload.data || null,
    };
  }, []);

  const handleReload = () => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return;
    }

    setError('');
    setLoading(true);
    void requestPageData(token)
      .then(({ course: nextCourse, dashboard: nextDashboard }) => {
        setCourse(nextCourse);
        setDashboard(nextDashboard);
        setGeneratedPath(getSavedPath(nextDashboard));
        setGeneratedMessage(nextDashboard?.learningPath?.length
          ? 'Đang hiển thị lộ trình đã lưu cho khóa học này.'
          : '');
      })
      .catch((fetchError: unknown) => {
        console.error('Lỗi tải dữ liệu trang lộ trình học tập:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải dữ liệu học tập.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const controller = new AbortController();
    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return () => controller.abort();
    }

    void requestPageData(token, controller.signal)
      .then(({ course: nextCourse, dashboard: nextDashboard }) => {
        setCourse(nextCourse);
        setDashboard(nextDashboard);
        setGeneratedPath(getSavedPath(nextDashboard));
        setGeneratedMessage(nextDashboard?.learningPath?.length
          ? 'Đang hiển thị lộ trình đã lưu cho khóa học này.'
          : '');
      })
      .catch((fetchError: unknown) => {
        if (controller.signal.aborted || (fetchError instanceof Error && fetchError.name === 'AbortError')) return;
        console.error('Lỗi tải dữ liệu trang lộ trình học tập:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải dữ liệu học tập.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [requestPageData, router]);

  const handleGeneratePath = async () => {
    if (!course || generating) return;

    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return;
    }

    setGenerating(true);
    setError('');
    setGeneratedMessage('');

    try {
      const response = await fetch(GENERATE_PATH_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ courseId: course.id }),
      });
      const payload = await readApiResponse<GeneratedPathResult>(response);

      if (!payload.data || !Number.isInteger(payload.data.pathId)) {
        throw new Error('Phản hồi tạo lộ trình không có dữ liệu hợp lệ.');
      }

      setGeneratedMessage(payload.message || 'Đã tạo lộ trình học tập.');
      try {
        const refreshedData = await requestPageData(token);
        setCourse(refreshedData.course);
        setDashboard(refreshedData.dashboard);
        setGeneratedPath(getSavedPath(refreshedData.dashboard));
      } catch (refreshError) {
        console.error('Lộ trình đã tạo nhưng không tải lại được các bước:', refreshError);
      }
    } catch (generationError) {
      console.error('Lỗi tạo lộ trình học tập:', generationError);
      setError(generationError instanceof Error
        ? generationError.message
        : 'Không thể tạo lộ trình. Vui lòng thử lại.');
    } finally {
      setGenerating(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <LoaderCircle size={16} strokeWidth={1.5} className="animate-spin text-[var(--color-accent)]" aria-hidden="true" />
          Đang tải dữ liệu học tập
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 pb-12">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-7 sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-3 py-1.5 text-xs text-[var(--color-accent)]">
              <Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />
              Học tập cá nhân hóa
            </div>
            <h1 className="text-2xl font-medium text-[var(--color-ink)] sm:text-3xl">Lộ trình học tập của tôi</h1>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--color-secondary)]">
              Tạo kế hoạch học phù hợp với tiến độ và kết quả thực tế của bạn trong khóa học.
            </p>
          </div>
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-[var(--radius-card)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
            <Map size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)] sm:flex-row sm:items-center sm:justify-between">
          <p>{error}</p>
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex shrink-0 items-center gap-2 font-medium text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
          >
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
            Tải lại dữ liệu
          </button>
        </div>
      )}

      {!course ? (
        <section className="flex min-h-[360px] flex-col items-center justify-center rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
          <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-card)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
            <BookOpen size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <h2 className="text-lg font-medium text-[var(--color-ink)]">Bạn chưa có khóa học đang tham gia</h2>
          <p className="mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
            Hãy đăng ký và được duyệt vào một khóa học trước khi tạo lộ trình học tập cá nhân.
          </p>
          <Link
            href="/student/explore"
            className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            Khám phá khóa học
            <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-7">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
                    <GraduationCap size={18} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs text-[var(--color-muted)]">Khóa học đang học</p>
                    <h2 className="mt-1 text-lg font-medium text-[var(--color-ink)]">{course.title}</h2>
                    {course.description && (
                      <p className="mt-2 line-clamp-2 text-sm leading-5 text-[var(--color-secondary)]">{course.description}</p>
                    )}
                  </div>
                </div>
                <Link href="/student/courses" className="shrink-0 text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                  Xem khóa học
                </Link>
              </div>

              <div className="mt-6">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="text-[var(--color-secondary)]">Tiến độ khóa học</span>
                  <span className="tabular-nums text-[var(--color-ink)]">{Math.round(course.progressPercent || 0)}%</span>
                </div>
                <div
                  className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]"
                  role="progressbar"
                  aria-label="Tiến độ khóa học"
                  aria-valuenow={Math.min(100, Math.max(0, course.progressPercent || 0))}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className="h-full rounded-full bg-[var(--color-accent)]"
                    style={{ width: `${Math.min(100, Math.max(0, course.progressPercent || 0))}%` }}
                  />
                </div>
                {typeof course.totalLessons === 'number' && (
                  <p className="mt-2 text-xs tabular-nums text-[var(--color-muted)]">{course.totalLessons} bài học trong khóa học</p>
                )}
              </div>
            </section>

            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-7">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
                  <BrainCircuit size={18} strokeWidth={1.5} aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-lg font-medium text-[var(--color-ink)]">Tạo lộ trình bằng AI</h2>
                  <p className="mt-1 text-sm leading-5 text-[var(--color-secondary)]">
                    AI sẽ dựa trên dữ liệu tiến độ, kết quả theo chủ đề và nội dung khóa học để đề xuất các bước tiếp theo.
                  </p>
                </div>
              </div>

              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4">
                  <Target size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                  <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">
                    {dashboard?.hasScoreData ? `${dashboard.avgScore ?? 0}%` : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Điểm trung bình</p>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4">
                  <CheckCircle2 size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                  <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">{dashboard?.totalLessonsLearned ?? 0}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Bài học đã hoàn thành</p>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4">
                  <Clock3 size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                  <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)]">
                    {dashboard?.hasStudyTimeData ? `${dashboard.studyTimeHours ?? 0}h` : '—'}
                  </p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Thời gian học</p>
                </div>
              </div>

              {!dashboard?.hasLearningActivity && (
                <p className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-sm text-[var(--color-secondary)]">
                  Hãy ghi nhận thời gian học, hoàn thành một bài học hoặc nộp bài tập/quiz trong khóa học trước khi tạo lộ trình.
                </p>
              )}

              <button
                type="button"
                onClick={handleGeneratePath}
                disabled={generating || !dashboard?.hasLearningActivity}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {generating ? (
                  <>
                    <LoaderCircle size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
                    AI có tối đa 15 giây để phản hồi trước khi dùng phương án dự phòng
                  </>
                ) : (
                  <>
                    <Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />
                    {generatedPath ? 'Tạo lại lộ trình' : 'Tạo lộ trình học tập'}
                  </>
                )}
              </button>

              {generatedPath && (
                <div role="status" className="mt-5 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] p-4">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-accent)]" aria-hidden="true" />
                    <div>
                      <p className="font-medium text-[var(--color-ink)]">{generatedPath.title}</p>
                      <p className="mt-1 text-sm leading-5 text-[var(--color-secondary)]">{generatedMessage}</p>
                      <p className="mt-2 text-xs tabular-nums text-[var(--color-secondary)]">
                        {generatedPath.itemsCount} bước học
                        {generatedPath.usedFallback ? ' · Được tạo bằng phương án dự phòng' : ' · Được cá nhân hóa bằng AI'}
                      </p>
                      {generatedPath.items.length > 0 && (
                        <ol className="mt-4 flex flex-col gap-2 border-t border-[var(--color-accent-line)] pt-3">
                          {generatedPath.items.map((item, index) => {
                            const href = item.targetId
                              ? item.targetType === 'Lesson'
                                ? `/student/lesson/${item.targetId}`
                                : item.targetType === 'Quiz'
                                  ? `/student/quiz/${item.targetId}`
                                  : `/student/exercises/${item.targetId}`
                              : null;
                            return (
                              <li key={item.id} className="rounded-[var(--radius-control)] bg-[var(--color-surface)] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="text-sm font-medium text-[var(--color-ink)]">
                                    {index + 1}. {item.title}
                                  </p>
                                  <span className="text-xs tabular-nums text-[var(--color-muted)]">
                                    {item.targetType === 'Lesson' ? 'Bài học' : item.targetType === 'Quiz' ? 'Quiz' : 'Bài tập'}
                                    {item.durationMinutes > 0 ? ` · ${item.durationMinutes} phút` : ''}
                                  </span>
                                </div>
                                <p className="mt-1 text-xs leading-5 text-[var(--color-secondary)]">{item.reason}</p>
                                {href && (
                                  <Link
                                    href={href}
                                    className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
                                  >
                                    Mở nội dung <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                                  </Link>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  </div>
                </div>
              )}
              {!generatedPath && dashboard?.learningPathStatus === 'not_created' && (
                <p className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-sm text-[var(--color-secondary)]">
                  Khóa học này chưa có lộ trình đang hoạt động.
                </p>
              )}
            </section>
          </div>

          <aside className="flex flex-col gap-6">
            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
              <h2 className="text-base font-medium text-[var(--color-ink)]">Tổng quan học tập</h2>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4">
                  <p className="text-xl font-medium tabular-nums text-[var(--color-ink)]">{dashboard?.overallMastery ?? 0}%</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Mức độ nắm vững</p>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4">
                  <p className="text-xl font-medium tabular-nums text-[var(--color-ink)]">{dashboard?.completedExercises ?? 0}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Bài tập hoàn thành</p>
                </div>
              </div>
            </section>

            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="text-base font-medium text-[var(--color-ink)]">Bản đồ kiến thức</h2>
                <span className="text-xs text-[var(--color-muted)]">Dữ liệu hiện có</span>
              </div>
              {dashboard?.knowledgeMap?.length ? (
                <div className="flex flex-col gap-4">
                  {dashboard.knowledgeMap.slice(0, 6).map((skill) => (
                    <div key={skill.name}>
                      <div className="mb-2 flex items-center justify-between gap-3 text-xs">
                        <span className="truncate text-[var(--color-secondary)]" title={skill.name}>{skill.name}</span>
                        <span className="shrink-0 tabular-nums text-[var(--color-ink)]">{Math.round(skill.score)}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
                        <div
                          className="h-full rounded-full bg-[var(--color-accent)]"
                          style={{ width: `${Math.min(100, Math.max(0, skill.score))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-4 py-5 text-center text-sm leading-6 text-[var(--color-secondary)]">
                  Chưa có dữ liệu bản đồ kiến thức. Hãy tiếp tục học và làm bài tập để hệ thống ghi nhận tiến độ.
                </p>
              )}
            </section>
          </aside>
        </div>
      )}
    </div>
  );
}
