"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowUpRight,
  Award,
  BookOpen,
  CheckCircle2,
  Clock3,
  ListChecks,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';

type QuizAttempt = {
  id: number;
  quizTitle: string;
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  timeSpentSeconds: number;
  submittedAt: string;
};

type ExerciseSubmission = {
  id: number;
  exerciseTitle: string;
  score: number | null;
  maxScore: number;
  status: string;
  timeSpentSeconds: number | null;
  submittedAt: string;
};

type LearningLog = {
  id: string;
  date: string;
  secondsSpent: number;
  minutesSpent: number;
  entityType: string;
};

type AnalyticsData = {
  currentWeek?: number;
  quizAttempts?: QuizAttempt[];
  exerciseSubmissions?: ExerciseSubmission[];
  learningLogs?: LearningLog[];
  courseProgress?: Array<{ courseTitle: string; progressPercent: number }>;
};

type ChartPoint = {
  weekLabel: string;
  value: number;
  correct: number;
  incorrect: number;
};

const API_BASE_URL = 'http://localhost:5000/api/student';
const getChartReferenceTime = () => Date.now() + 60 * 1000;

const formatTotalStudyTime = (totalSeconds: number) => {
  if (totalSeconds <= 0) return '0 phút';
  if (totalSeconds < 3600) return `${Math.max(1, Math.round(totalSeconds / 60))} phút`;
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.round((totalSeconds % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}p` : `${hours}h`;
};

const formatDuration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes} phút ${remainingSeconds} giây`;
};

const formatDateTime = (value: string) => new Date(value).toLocaleString('vi-VN');

export default function AnalyticsPage() {
  const router = useRouter();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedMetric, setSelectedMetric] = useState<'time' | 'quiz' | 'exercise'>('time');

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const headers = { Authorization: `Bearer ${token}` };
        const [response, coursesResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/results`, { headers }),
          fetch(`${API_BASE_URL}/courses`, { headers }).catch(() => null),
        ]);
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Máy chủ không trả về dữ liệu JSON. Vui lòng kiểm tra API backend.');
        }

        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Không thể tải dữ liệu phân tích.');
        }

        let loadedCourseProgress: Array<{ courseTitle: string; progressPercent: number }> = [];
        if (coursesResponse && coursesResponse.ok) {
          const coursesJson = await coursesResponse.json().catch(() => null);
          const primaryCourse = coursesJson?.data;
          if (primaryCourse && typeof primaryCourse.title === 'string') {
            const available: Array<{ id: number; title: string }> = Array.isArray(primaryCourse.availableCourses)
              ? primaryCourse.availableCourses
              : [{ id: primaryCourse.id, title: primaryCourse.title }];
            const extraCourses = await Promise.all(
              available
                .filter((c) => c.id !== primaryCourse.id)
                .map((c) =>
                  fetch(`${API_BASE_URL}/courses?courseId=${c.id}`, { headers })
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null)
                )
            );
            loadedCourseProgress = [
              { courseTitle: primaryCourse.title, progressPercent: Number(primaryCourse.progressPercent) || 0 },
              ...extraCourses
                .filter((item) => item?.success && item?.data?.title)
                .map((item) => ({
                  courseTitle: String(item.data.title),
                  progressPercent: Number(item.data.progressPercent) || 0,
                })),
            ];
          }
        }

        const results = Array.isArray(result.data?.results) ? result.data.results : [];
        const getTimeSpentSeconds = (item: {
          startTime: string;
          endTime: string | null;
        }) => {
          if (!item.endTime) return 0;
          const start = new Date(item.startTime).getTime();
          const end = new Date(item.endTime).getTime();
          return Number.isFinite(start) && Number.isFinite(end)
            ? Math.max(0, Math.round((end - start) / 1000))
            : 0;
        };

        const quizAttempts: QuizAttempt[] = results
          .filter((item: { type: string; percentage: number | null }) => item.type === 'Quiz' && item.percentage !== null)
          .map((item: {
            attemptId: number;
            title: string;
            startTime: string;
            endTime: string | null;
            score: number | null;
            maxScore: number;
            percentage: number;
            passed: boolean | null;
          }) => ({
            id: item.attemptId,
            quizTitle: item.title,
            score: item.score ?? 0,
            maxScore: item.maxScore,
            percentage: item.percentage,
            passed: item.passed === true,
            timeSpentSeconds: getTimeSpentSeconds(item),
            submittedAt: item.startTime,
          }));

        const exerciseSubmissions: ExerciseSubmission[] = results
          .filter((item: { type: string }) => item.type === 'Practice')
          .map((item: {
            attemptId: number;
            title: string;
            startTime: string;
            endTime: string | null;
            score: number | null;
            maxScore: number;
            passed: boolean | null;
          }) => ({
            id: item.attemptId,
            exerciseTitle: item.title,
            score: item.score,
            maxScore: item.maxScore,
            status: item.passed === true ? 'passed' : item.passed === false ? 'failed' : 'pending',
            timeSpentSeconds: getTimeSpentSeconds(item),
            submittedAt: item.startTime,
          }));

        const studyLogs = Array.isArray(result.data?.studyLogs) ? result.data.studyLogs : [];
        const lessonLogs: LearningLog[] = studyLogs.map((item: {
          id: number;
          date: string;
          timeSpentSeconds: number;
          title?: string;
        }) => {
          const sec = Math.max(0, Math.round(Number(item.timeSpentSeconds) || 0));
          return {
            id: `study-${item.id}`,
            date: item.date,
            secondsSpent: sec,
            minutesSpent: sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0,
            entityType: item.title ? `Bài học: ${item.title}` : 'Bài học',
          };
        });
        const attemptLogs: LearningLog[] = results.map((item: {
          attemptId: number;
          type: string;
          startTime: string;
          endTime: string | null;
        }) => {
          const sec = getTimeSpentSeconds(item);
          return {
            id: `attempt-${item.attemptId}`,
            date: item.startTime,
            secondsSpent: sec,
            minutesSpent: sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0,
            entityType: item.type === 'Quiz' ? 'Quiz' : 'Bài tập',
          };
        });
        const learningLogs: LearningLog[] = [...lessonLogs, ...attemptLogs];

        setData({ quizAttempts, exerciseSubmissions, learningLogs, courseProgress: loadedCourseProgress });
      } catch (fetchError) {
        console.error('Lỗi tải dữ liệu phân tích:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải dữ liệu phân tích.');
      } finally {
        setLoading(false);
      }
    };

    void fetchData();
  }, [router]);

  const {
    quizAttempts,
    exerciseSubmissions,
    learningLogs,
    courseProgress,
  } = useMemo(() => {
    const safeData = data || {};
    return {
      quizAttempts: safeData.quizAttempts || [],
      exerciseSubmissions: safeData.exerciseSubmissions || [],
      learningLogs: safeData.learningLogs || [],
      courseProgress: safeData.courseProgress || [],
    };
  }, [data]);

  const completedQuizzes = quizAttempts.length;
  const passedQuizzes = quizAttempts.filter((attempt) => attempt.passed).length;
  const quizAccuracy = completedQuizzes > 0
    ? Math.round((quizAttempts.reduce((sum, attempt) => sum + (attempt.score || 0), 0)
      / quizAttempts.reduce((sum, attempt) => sum + (attempt.maxScore || 0), 0)) * 100)
    : 0;
  const avgQuizScore = completedQuizzes > 0
    ? Math.round(quizAttempts.reduce((sum, attempt) => sum + (attempt.percentage || 0), 0) / completedQuizzes)
    : 0;
  const avgQuizTime = completedQuizzes > 0
    ? Math.round(quizAttempts.reduce((sum, attempt) => sum + (attempt.timeSpentSeconds || 0), 0) / completedQuizzes)
    : 0;
  const totalExerciseScore = exerciseSubmissions.reduce((sum, item) => sum + (item.score || 0), 0);
  const totalExerciseMaxScore = exerciseSubmissions.reduce((sum, item) => sum + (item.maxScore || 0), 0);
  const exerciseAccuracy = totalExerciseMaxScore > 0 ? Math.round((totalExerciseScore / totalExerciseMaxScore) * 100) : 0;
  const exercisePassed = exerciseSubmissions.filter((item) => item.status === 'passed' || (item.score !== null && item.maxScore > 0 && item.score >= item.maxScore * 0.8)).length;
  const totalLearningSeconds = learningLogs.reduce((sum, item) => sum + (item.secondsSpent || 0), 0);
  const activeTimeLogs = learningLogs.filter((item) => item.secondsSpent > 0);
  const avgLearningMinutes = activeTimeLogs.length > 0
    ? Math.max(1, Math.round(totalLearningSeconds / 60 / activeTimeLogs.length))
    : 0;
  const avgExerciseTime = exerciseSubmissions.length > 0
    ? Math.round(exerciseSubmissions.reduce((sum, item) => sum + (item.timeSpentSeconds || 0), 0) / exerciseSubmissions.length)
    : 0;
  const recentActivity = [...learningLogs]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5);

  const chartData = useMemo<ChartPoint[]>(() => {
    const chartReferenceTime = getChartReferenceTime();
    const weekCount = 8;
    const weeks = Array.from({ length: weekCount }, (_, index) => {
      const weekIndex = index + 1;
      return {
        weekLabel: `Tuần ${weekIndex}`,
        startDate: new Date(chartReferenceTime - (weekCount - index) * 7 * 24 * 60 * 60 * 1000),
        endDate: new Date(chartReferenceTime - (weekCount - index - 1) * 7 * 24 * 60 * 60 * 1000),
      };
    });

    return weeks.map((week) => {
      let value = 0;
      let correct = 0;
      let incorrect = 0;
      const inWeek = (dateString: string) => {
        const date = new Date(dateString);
        return date >= week.startDate && date < week.endDate;
      };

      if (selectedMetric === 'time') {
        const weekSeconds = learningLogs
          .filter((log) => inWeek(log.date))
          .reduce((sum, log) => sum + (log.secondsSpent || 0), 0);
        value = weekSeconds > 0 ? Math.max(1, Math.round(weekSeconds / 60)) : 0;
      } else if (selectedMetric === 'quiz') {
        const attempts = quizAttempts.filter((attempt) => inWeek(attempt.submittedAt));
        correct = attempts.filter((attempt) => attempt.passed).length;
        incorrect = attempts.length - correct;
        value = correct + incorrect;
      } else {
        const submissions = exerciseSubmissions.filter((submission) => inWeek(submission.submittedAt));
        correct = submissions.filter((item) => item.status === 'passed' || (item.score !== null && item.maxScore > 0 && item.score >= item.maxScore * 0.8)).length;
        incorrect = submissions.length - correct;
        value = correct + incorrect;
      }

      return { weekLabel: week.weekLabel, value, correct, incorrect };
    });
  }, [exerciseSubmissions, learningLogs, quizAttempts, selectedMetric]);

  const maxChartValue = Math.max(...chartData.map((point) => point.value), 1);
  const metricInfo = selectedMetric === 'time'
    ? { label: 'phút học', empty: 'Chưa có dữ liệu thời gian học trong 8 tuần gần đây' }
    : selectedMetric === 'quiz'
      ? { label: 'lượt quiz', empty: 'Chưa có lượt làm quiz trong 8 tuần gần đây' }
      : { label: 'bài tập đã nộp', empty: 'Chưa có bài tập được nộp trong 8 tuần gần đây' };

  const metricTabs = [
    { key: 'time' as const, label: 'Thời gian học', Icon: Clock3 },
    { key: 'quiz' as const, label: 'Quiz', Icon: CheckCircle2 },
    { key: 'exercise' as const, label: 'Bài tập', Icon: ListChecks },
  ];

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải dữ liệu phân tích
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl pb-12">
      <div className="mb-8">
        <p className="text-xs text-[var(--color-muted)]">Dữ liệu học tập thực tế</p>
        <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">Phân tích tiến độ học tập</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-secondary)]">
          Theo dõi thời gian học, kết quả quiz và bài tập để điều chỉnh nhịp học phù hợp.
        </p>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)]">{error}</div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
          <Clock3 size={16} strokeWidth={1.5} className="text-[var(--color-cyan)]" aria-hidden="true" />
          <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)] sm:text-2xl">{formatTotalStudyTime(totalLearningSeconds)}</p>
          <p className="mt-1 text-xs text-[var(--color-secondary)]">Tổng thời gian học</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
          <CheckCircle2 size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
          <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)] sm:text-2xl">{passedQuizzes}/{completedQuizzes}</p>
          <p className="mt-1 text-xs text-[var(--color-secondary)]">Quiz đạt</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
          <Target size={16} strokeWidth={1.5} className="text-[var(--color-success)]" aria-hidden="true" />
          <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)] sm:text-2xl">{quizAccuracy}%</p>
          <p className="mt-1 text-xs text-[var(--color-secondary)]">Độ chính xác quiz</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
            <ListChecks size={16} strokeWidth={1.5} className="text-[var(--color-cyan)]" aria-hidden="true" />
          <p className="mt-3 text-xl font-medium tabular-nums text-[var(--color-ink)] sm:text-2xl">{exercisePassed}/{exerciseSubmissions.length}</p>
          <p className="mt-1 text-xs text-[var(--color-secondary)]">Bài tập đạt</p>
        </div>
      </div>

      <section className="mt-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-medium text-[var(--color-ink)]">Xu hướng 8 tuần gần đây</h2>
            <p className="mt-1 text-xs text-[var(--color-secondary)]">Đếm theo ngày nộp bài và ngày ghi nhận học tập</p>
          </div>
          <div className="inline-flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-1">
            {metricTabs.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedMetric(key)}
                className={`inline-flex items-center gap-2 rounded-[var(--radius-control)] px-3 py-2 text-xs transition-colors ${
                  selectedMetric === key
                    ? 'bg-[var(--color-surface)] text-[var(--color-accent)]'
                    : 'text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {chartData.every((point) => point.value === 0) ? (
          <p className="mt-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-4 py-10 text-center text-sm text-[var(--color-secondary)]">
            {metricInfo.empty}
          </p>
        ) : (
          <>
            <div className="mt-6 flex h-64 items-end gap-2 sm:gap-3">
              {chartData.map((point) => (
                <div key={point.weekLabel} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                  <div
                    className="group relative flex w-full max-w-12 flex-col justify-end rounded-t-[var(--radius-control)] bg-[var(--color-surface-hover)]"
                    style={{ height: `${Math.max(4, (point.value / maxChartValue) * 100)}%` }}
                    title={`${point.weekLabel}: ${point.value} ${metricInfo.label}`}
                  >
                    {selectedMetric !== 'time' && point.correct > 0 && (
                      <div
                        className={`absolute bottom-0 left-0 right-0 rounded-t-[var(--radius-control)] opacity-80 ${selectedMetric === 'quiz' ? 'bg-[var(--color-violet)]' : selectedMetric === 'exercise' ? 'bg-[var(--color-cyan)]' : 'bg-[var(--color-success)]'}`}
                        style={{ height: `${point.value > 0 ? (point.correct / point.value) * 100 : 0}%` }}
                        aria-hidden="true"
                      />
                    )}
                    {selectedMetric === 'time' && (
                      <div className="absolute inset-0 rounded-t-[var(--radius-control)] bg-[var(--color-cyan)] opacity-80" aria-hidden="true" />
                    )}
                    <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs tabular-nums text-[var(--color-ink)] opacity-0 transition-opacity group-hover:opacity-100">
                      {point.value} {metricInfo.label}
                    </span>
                  </div>
                  <span className="text-xs tabular-nums text-[var(--color-muted)]">{point.value}</span>
                </div>
              ))}
            </div>
            <div className="mt-3 flex gap-2 sm:gap-3">
              {chartData.map((point) => (
                <span key={point.weekLabel} className="flex-1 text-center text-xs text-[var(--color-muted)]">
                  {point.weekLabel.replace('Tuần ', 'T')}
                </span>
              ))}
            </div>
          </>
        )}
      </section>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Award size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
            <h2 className="text-base font-medium text-[var(--color-ink)]">Kết quả quiz gần đây</h2>
          </div>
          {quizAttempts.length === 0 ? (
            <p className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-4 py-6 text-center text-sm text-[var(--color-secondary)]">Chưa có lượt làm quiz</p>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              <div className="grid grid-cols-[1fr_4rem_4rem] gap-2 border-b border-[var(--color-line)] pb-2 text-xs text-[var(--color-muted)]">
                <span>Bài kiểm tra</span>
                <span className="text-right">Điểm</span>
                <span className="text-right">Kết quả</span>
              </div>
              {quizAttempts.slice(0, 5).map((attempt) => (
                <div key={attempt.id} className="grid grid-cols-[1fr_4rem_4rem] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-2 py-2 text-sm">
                  <span className="min-w-0 truncate" title={attempt.quizTitle}>{attempt.quizTitle}</span>
                  <span className="text-right tabular-nums text-[var(--color-ink)]">{attempt.percentage}%</span>
                  <span className={`text-right text-xs font-medium ${attempt.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'}`}>
                    {attempt.passed ? 'Đạt' : 'Chưa đạt'}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
              <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{avgQuizScore}%</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Điểm quiz trung bình</p>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
              <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{formatDuration(avgQuizTime)}</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Thời gian trung bình</p>
            </div>
          </div>
        </section>

        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-2">
          <ListChecks size={16} strokeWidth={1.5} className="text-[var(--color-cyan)]" aria-hidden="true" />
            <h2 className="text-base font-medium text-[var(--color-ink)]">Kết quả bài tập gần đây</h2>
          </div>
          {exerciseSubmissions.length === 0 ? (
            <p className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-4 py-6 text-center text-sm text-[var(--color-secondary)]">Chưa có bài tập được nộp</p>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              <div className="grid grid-cols-[1fr_4rem] gap-2 border-b border-[var(--color-line)] pb-2 text-xs text-[var(--color-muted)]">
                <span>Bài tập</span>
                <span className="text-right">Điểm</span>
              </div>
              {exerciseSubmissions.slice(0, 5).map((item) => (
                <div key={item.id} className="grid grid-cols-[1fr_4rem] items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-2 py-2 text-sm">
                  <span className="min-w-0 truncate" title={item.exerciseTitle}>{item.exerciseTitle}</span>
                  <span className="text-right tabular-nums text-[var(--color-ink)]">{item.score ?? '—'}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-5 grid grid-cols-2 gap-3">
            <div className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
              <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{exerciseAccuracy}%</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Độ chính xác bài tập</p>
            </div>
            <div className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
              <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{formatDuration(avgExerciseTime)}</p>
              <p className="mt-1 text-xs text-[var(--color-muted)]">Thời gian trung bình</p>
            </div>
          </div>
        </section>
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Activity size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
            <h2 className="text-base font-medium text-[var(--color-ink)]">Hoạt động gần đây</h2>
          </div>
          {recentActivity.length === 0 ? (
            <p className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-4 py-6 text-center text-sm text-[var(--color-secondary)]">Chưa có hoạt động học tập được ghi nhận</p>
          ) : (
            <div className="mt-4 flex flex-col gap-2">
              {recentActivity.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-3 py-2.5 text-sm">
                  <span className="text-[var(--color-ink)]">{log.entityType}</span>
                  <span className="text-xs tabular-nums text-[var(--color-secondary)]">
                    {log.minutesSpent} phút · {formatDateTime(log.date)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-4 text-xs text-[var(--color-secondary)]">Thời gian học trung bình mỗi phiên: {avgLearningMinutes} phút</p>
        </section>

        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <BookOpen size={16} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
            <h2 className="text-base font-medium text-[var(--color-ink)]">Tiến độ theo khóa học</h2>
          </div>
          {courseProgress.length === 0 ? (
            <p className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] px-4 py-6 text-center text-sm text-[var(--color-secondary)]">Chưa có khóa học đang tham gia</p>
          ) : (
            <div className="mt-4 flex flex-col gap-4">
              {courseProgress.map((course, index) => {
                const progress = Math.min(100, Math.max(0, course.progressPercent || 0));
                return (
                  <div key={`${course.courseTitle}-${index}`}>
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-[var(--color-secondary)]" title={course.courseTitle}>{course.courseTitle}</span>
                      <span className="shrink-0 tabular-nums text-[var(--color-ink)]">{progress}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-surface-hover)]" role="progressbar" aria-label={`Tiến độ khóa học ${course.courseTitle}`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
                      <div className={`h-full rounded-full ${progress === 100 ? 'bg-[var(--color-success)]' : 'bg-[var(--color-accent)]'}`} style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <div className="mt-6 flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5">
        <Sparkles size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-violet)]" aria-hidden="true" />
        <div>
          <p className="text-sm font-medium text-[var(--color-ink)]">Gợi ý từ dữ liệu hiện có</p>
          <p className="mt-1 text-sm leading-6 text-[var(--color-secondary)]">
            {passedQuizzes < completedQuizzes
              ? 'Một số bài kiểm tra chưa đạt. Hãy xem lại đáp án và nội dung liên quan trước khi làm bài tiếp theo.'
              : exerciseAccuracy < 70 && exerciseSubmissions.length > 0
                ? 'Độ chính xác bài tập còn thấp. Hãy chạy thử code và đối chiếu output mong đợi trước khi nộp bài.'
                : 'Tiến độ học ổn định. Tiếp tục duy trì nhịp học và hoàn thành các bài tập tiếp theo.'}
          </p>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-2 text-xs text-[var(--color-muted)]">
        <TrendingUp size={16} strokeWidth={1.5} aria-hidden="true" />
        Tất cả chỉ số được tính từ lượt làm bài và thời gian học đã ghi nhận
        <ArrowUpRight size={16} strokeWidth={1.5} aria-hidden="true" />
      </div>
    </div>
  );
}
