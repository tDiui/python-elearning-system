"use client";

import { useState, useEffect, type ChangeEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  LoaderCircle,
  LockKeyhole,
  Map,
  Sparkles,
  Target,
  TerminalSquare,
} from 'lucide-react';

type KnowledgeSkill = {
  name: string;
  score: number;
  color: string;
  warning?: string;
};

type PathItem = {
  id: number;
  title: string;
  difficulty: string;
  reason: string;
  durationMinutes: number;
  isLocked: boolean;
  isCompleted?: boolean;
  targetType?: 'Lesson' | 'Exercise' | 'Quiz';
  targetId?: number | null;
};

type CourseRequirement = {
  completed?: number;
  passed?: number;
  total: number;
};

type CurrentCourseProgress = {
  courseId: number;
  courseName: string;
  chapterInfo: string;
  progressPercent: number;
  completedLessons: number;
  totalLessons: number;
  nextLessonId?: number | null;
  completed?: boolean;
  courseCompletion?: {
    lessons: CourseRequirement;
    quizzes: CourseRequirement;
    exercises: CourseRequirement;
  };
};

type DashboardCourse = {
  id: number;
  title: string;
  completed?: boolean;
};

type StudentDashboardData = {
  fullName?: string;
  overallMastery?: number;
  hasMasteryData?: boolean;
  totalLessonsLearned?: number;
  avgScore?: number;
  hasScoreData?: boolean;
  studyTimeHours?: number;
  hasStudyTimeData?: boolean;
  completedExercises?: number;
  currentCourse?: CurrentCourseProgress | null;
  availableCourses?: DashboardCourse[];
  completedCourses?: DashboardCourse[];
  completedCoursesCount?: number;
  learningPath?: PathItem[];
  learningPathTitle?: string | null;
  learningPathSource?: 'AI' | 'Fallback' | null;
  knowledgeMap?: KnowledgeSkill[];
  aiInsight?: string | null;
};

const difficultyLabel = (difficulty: string) => {
  switch (difficulty.toLowerCase()) {
    case 'easy': return 'Dễ';
    case 'medium': return 'Trung bình';
    case 'hard': return 'Khó';
    default: return difficulty;
  }
};

export default function StudentDashboard() {
  const router = useRouter();
  const [data, setData] = useState<StudentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseError, setCourseError] = useState('');

  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/student/dashboard', {
          headers: { 'Authorization': `Bearer ${token}` }
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Không thể tải dữ liệu Dashboard.');
        }
        setData(result.data);
        setSelectedCourseId(result.data.currentCourse ? String(result.data.currentCourse.courseId) : '');
      } catch (error) {
        console.error('Lỗi tải dữ liệu:', error);
        setError(error instanceof Error ? error.message : 'Không thể tải dữ liệu Dashboard.');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [router]);

  const handleCourseChange = async (event: ChangeEvent<HTMLSelectElement>) => {
    const courseId = event.currentTarget.value;
    if (!courseId) return;

    const previousCourseId = selectedCourseId;
    setSelectedCourseId(courseId);
    setCourseLoading(true);
    setCourseError('');

    try {
      const token = localStorage.getItem('token');
      if (!token) {
        router.push('/login');
        return;
      }

      const response = await fetch(
        `http://localhost:5000/api/student/dashboard?courseId=${encodeURIComponent(courseId)}`,
        { headers: { Authorization: ['Bearer', token].join(' ') } }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Không thể tải tiến độ khóa học.');
      }

      setData(result.data);
      setSelectedCourseId(String(result.data.currentCourse?.courseId || courseId));
    } catch (requestError) {
      console.error('Lỗi tải tiến độ khóa học trên Dashboard:', requestError);
      setSelectedCourseId(previousCourseId);
      setCourseError(requestError instanceof Error ? requestError.message : 'Không thể tải tiến độ khóa học.');
    } finally {
      setCourseLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <LoaderCircle size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải dữ liệu học tập
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="mx-auto max-w-6xl rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <p className="text-sm text-[var(--color-ink)]">{error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
        >
          Tải lại trang
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="text-xs text-[var(--color-muted)]">Xin chào</p>
            <h1 className="mt-1 text-2xl font-medium text-[var(--color-ink)]">
              Chào bạn, {data?.fullName ? data.fullName.split(' ').pop() : '...'}
            </h1>
            <p className="mt-1 text-sm text-[var(--color-secondary)]">Tiếp tục học Python của bạn.</p>
          </div>
          <div className="flex gap-8">
            <div>
              <p className="text-2xl font-medium tabular-nums text-[var(--color-ink)]">
                {data?.hasMasteryData ? `${data.overallMastery ?? 0}%` : '—'}
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Mức độ nắm vững</p>
            </div>
            <div>
              <p className="text-2xl font-medium tabular-nums text-[var(--color-ink)]">{data?.totalLessonsLearned ?? 0}</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Bài đã học</p>
            </div>
          </div>
        </div>

        {data?.currentCourse ? (
          <div className="mt-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                {(data.availableCourses?.length || 0) > 1 && (
                  <label className="mb-3 flex flex-wrap items-center gap-2 text-xs text-[var(--color-secondary)]">
                    <span>Khóa học đang xem</span>
                    <select
                      value={selectedCourseId || String(data.currentCourse.courseId)}
                      onChange={handleCourseChange}
                      disabled={courseLoading}
                      className="max-w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)] disabled:opacity-70"
                    >
                      {data.availableCourses?.map((availableCourse) => (
                        <option key={availableCourse.id} value={availableCourse.id}>
                          {availableCourse.title}
                        </option>
                      ))}
                    </select>
                    {courseLoading && <span role="status">Đang tải</span>}
                  </label>
                )}
                {courseError && <p role="alert" className="mb-2 text-xs text-[var(--color-secondary)]">{courseError}</p>}
                <p className="text-sm font-medium text-[var(--color-ink)]">{data.currentCourse.courseName}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">{data.currentCourse.chapterInfo}</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--color-line)]">
                  <div
                    className={`h-full rounded-full ${data.currentCourse.completed ? 'bg-[var(--color-success)]' : 'bg-[var(--color-accent)]'}`}
                    style={{ width: `${Math.min(100, Math.max(0, data.currentCourse.progressPercent))}%` }}
                  />
                </div>
                <p className="mt-2 flex flex-wrap gap-x-4 text-xs tabular-nums text-[var(--color-muted)]">
                  <span>{data.currentCourse.progressPercent}% hoàn thành</span>
                  <span>{data.currentCourse.completedLessons}/{data.currentCourse.totalLessons} bài</span>
                </p>
                {data.currentCourse.courseCompletion && (
                  <p className="mt-1 flex flex-wrap gap-x-4 text-xs tabular-nums text-[var(--color-muted)]">
                    <span>Bài học {data.currentCourse.courseCompletion.lessons.completed ?? 0}/{data.currentCourse.courseCompletion.lessons.total}</span>
                    <span>Quiz đạt {data.currentCourse.courseCompletion.quizzes.passed ?? 0}/{data.currentCourse.courseCompletion.quizzes.total}</span>
                    <span>Bài tập đạt {data.currentCourse.courseCompletion.exercises.passed ?? 0}/{data.currentCourse.courseCompletion.exercises.total}</span>
                    {data.currentCourse.completed && (
                      <span className="font-medium text-[var(--color-success)]">Đã hoàn thành khóa học</span>
                    )}
                  </p>
                )}
              </div>
              {data.currentCourse.nextLessonId ? (
                <button
                  type="button"
                  onClick={() => router.push(`/student/lesson/${data.currentCourse?.nextLessonId}`)}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
                >
                  <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  Tiếp tục học
                </button>
              ) : (
                <Link href="/student/courses" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
                  Xem khóa học
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-6 flex flex-col items-center rounded-[var(--radius-control)] border border-dashed border-[var(--color-line)] p-6 text-center">
            <p className="text-sm text-[var(--color-ink)]">Bạn chưa tham gia khóa học nào.</p>
            <Link href="/student/explore" className="mt-4 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
              Khám phá khóa học
            </Link>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-medium text-[var(--color-ink)]">Lộ trình hôm nay</h2>
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  {data?.learningPathTitle || 'Gợi ý dựa trên kết quả học tập của bạn.'}
                </p>
              </div>
              {data?.learningPath && data.learningPath.length > 0 && (
                <span className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-2.5 py-1 text-xs text-[var(--color-secondary)]">
                  {data.learningPathSource === 'Fallback' ? 'Lộ trình tiêu chuẩn' : 'Lộ trình AI'}
                </span>
              )}
            </div>

            {data?.learningPath && data.learningPath.length > 0 ? (
              <div className="flex flex-col gap-3">
                {data.learningPath.map((item, index) => (
                  <div key={item.id} className="flex flex-wrap items-center gap-4 rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface-hover)] text-xs tabular-nums text-[var(--color-secondary)]">
                      {item.isCompleted ? (
                        <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
                      ) : item.isLocked ? (
                        <LockKeyhole size={16} strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        index + 1
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-[var(--color-ink)]">{item.title}</p>
                        <span className="rounded-full bg-[var(--color-surface-hover)] px-2 py-0.5 text-xs text-[var(--color-secondary)]">
                          {difficultyLabel(item.difficulty)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-muted)]">{item.reason}</p>
                    </div>
                    <div className="flex items-center gap-1 text-xs tabular-nums text-[var(--color-muted)]">
                      {item.durationMinutes > 0 && (
                        <>
                          <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                          {item.durationMinutes} phút
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={item.isLocked || item.isCompleted || !item.targetId}
                      onClick={() => {
                        if (item.targetId && item.targetType) {
                          router.push(item.targetType === 'Lesson'
                            ? `/student/lesson/${item.targetId}`
                            : item.targetType === 'Quiz'
                              ? `/student/quiz/${item.targetId}`
                              : `/student/exercises/${item.targetId}`);
                        }
                      }}
                      className={`rounded-[var(--radius-control)] px-4 py-2 text-sm font-medium transition-colors ${
                        item.isLocked || item.isCompleted || !item.targetId
                          ? 'cursor-not-allowed bg-[var(--color-surface-hover)] text-[var(--color-muted)]'
                          : 'bg-[var(--color-accent)] text-white hover:bg-[var(--color-accent-hover)]'
                      }`}
                    >
                      {item.isCompleted ? 'Hoàn thành' : item.isLocked ? 'Chưa mở' : 'Học ngay'}
                    </button>
                  </div>
                ))}
                <Link href="/student/learning-path" className="inline-flex items-center gap-1 self-start text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                  Xem toàn bộ lộ trình
                  <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </div>
            ) : (
              <div className="flex flex-col items-center py-12 text-center">
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
                  <Map size={18} strokeWidth={1.5} aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-[var(--color-ink)]">Chưa có lộ trình học tập</p>
                <p className="mt-1 max-w-xs text-xs text-[var(--color-muted)]">
                  Tạo lộ trình học tập để nhận các gợi ý phù hợp với kết quả và nội dung khóa học.
                </p>
                <Link href="/student/learning-path" className="mt-4 text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                  Tạo lộ trình học tập
                </Link>
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <h3 className="text-base font-medium text-[var(--color-ink)]">Tiến độ học tập</h3>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                <Target size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
                <p className="mt-2 text-xl font-medium tabular-nums text-[var(--color-ink)]">
                  {data?.hasScoreData ? `${data.avgScore ?? 0}%` : '—'}
                </p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Điểm trung bình</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                <Clock3 size={16} strokeWidth={1.5} className="text-[var(--color-cyan)]" aria-hidden="true" />
                <p className="mt-2 text-xl font-medium tabular-nums text-[var(--color-ink)]">
                  {data?.hasStudyTimeData ? `${data.studyTimeHours ?? 0}h` : '—'}
                </p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Thời gian học</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                <CheckCircle2 size={16} strokeWidth={1.5} className="text-[var(--color-success)]" aria-hidden="true" />
                <p className="mt-2 text-xl font-medium tabular-nums text-[var(--color-ink)]">{data?.totalLessonsLearned ?? 0}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Bài đã hoàn thành</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-3">
                <TerminalSquare size={16} strokeWidth={1.5} className="text-[var(--color-cyan)]" aria-hidden="true" />
                <p className="mt-2 text-xl font-medium tabular-nums text-[var(--color-ink)]">{data?.completedExercises ?? 0}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">Bài tập hoàn thành</p>
              </div>
            </div>
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <h3 className="text-base font-medium text-[var(--color-ink)]">Bản đồ kiến thức</h3>
            {data?.knowledgeMap && data.knowledgeMap.length > 0 ? (
              <div className="mt-4 flex flex-col gap-3">
                {data.knowledgeMap.map((skill: KnowledgeSkill, idx: number) => (
                  <div key={idx} className="flex flex-wrap items-center gap-3 text-xs">
                    <span className="w-20 truncate text-[var(--color-secondary)]" title={skill.name}>{skill.name}</span>
                    <div className="min-w-16 flex-1 rounded-full bg-[var(--color-surface-hover)]">
                      <div
                        className={`h-1.5 rounded-full ${skill.warning ? 'bg-[var(--color-warning)]' : 'bg-[var(--color-success)]'}`}
                        style={{ width: `${Math.min(100, Math.max(0, skill.score))}%` }}
                      />
                    </div>
                    <span className="w-8 text-right tabular-nums text-[var(--color-secondary)]">{skill.score}%</span>
                    {skill.warning && (
                        <span className="rounded-full bg-[var(--color-warning-soft)] px-2 py-0.5 text-xs font-medium text-[var(--color-warning)]">
                          {skill.warning}
                        </span>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-4 text-center text-xs text-[var(--color-muted)]">Chưa có dữ liệu phân tích kỹ năng.</p>
            )}
          </section>

          {data?.aiInsight && (
            <section className="rounded-[var(--radius-card)] border border-[var(--color-violet-line)] bg-[var(--color-violet-soft)] p-5">
              <div className="flex gap-3">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-surface)] text-[var(--color-violet)]">
                  <Sparkles size={16} strokeWidth={1.5} aria-hidden="true" />
                </div>
                <div>
                  <h4 className="text-sm font-medium text-[var(--color-ink)]">Nhận định học tập</h4>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--color-secondary)]">{data.aiInsight}</p>
                  <Link href="/student/learning-path" className="mt-2 inline-flex items-center gap-1 text-xs text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                    Xem lộ trình
                    <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
