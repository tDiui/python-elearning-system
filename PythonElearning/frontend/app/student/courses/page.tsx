"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Code2,
  LockKeyhole,
  Play,
} from 'lucide-react';

type Lesson = {
  id: number;
  title: string;
  duration: string;
  status: 'completed' | 'in-progress' | 'not-started' | 'locked';
};

type Chapter = {
  id: number;
  title: string;
  completedLessons: number;
  totalLessons: number;
  status: 'completed' | 'in-progress' | 'not-started' | 'locked';
  lessons: Lesson[];
};

type CourseRequirement = {
  completed?: number;
  passed?: number;
  total: number;
};

type CourseData = {
  id: number;
  title: string;
  category: string;
  description: string;
  instructorName: string;
  instructorAvatar: string;
  totalLessons: number;
  totalExercises: number;
  totalQuizzes: number;
  totalHours: string;
  progressPercent: number;
  completedCount: number;
  completed?: boolean;
  completedAt?: string | null;
  courseCompletion?: {
    lessons: CourseRequirement;
    quizzes: CourseRequirement;
    exercises: CourseRequirement;
  };
  inProgressCount: number;
  remainingCount: number;
  nextLesson: { id: number; chapterName: string; lessonName: string; duration: string } | null;
  availableCourses: Array<{ id: number; title: string; category: string }>;
  chapters: Chapter[];
};

export default function CoursesPage() {
  const router = useRouter();
  const [data, setData] = useState<CourseData | null>(null);
  const [loading, setLoading] = useState(true);
  const [courseError, setCourseError] = useState('');

  const handleLessonClick = (lessonId: number, status: string) => {
    if (status === 'locked') {
      setCourseError('Bài học này đang bị khóa. Bạn cần hoàn thành bài học trước đó');
      return;
    }
    router.push(`/student/lesson/${lessonId}`);
  };

  const selectCourse = async (courseId: number) => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }

    setLoading(true);
    setCourseError('');
    try {
      const response = await fetch(`http://localhost:5000/api/student/courses?courseId=${courseId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Không thể tải khóa học đã chọn.');
      }
      setData(payload.data);
    } catch (requestError) {
      console.error('Lỗi chuyển khóa học:', requestError);
      setCourseError(requestError instanceof Error ? requestError.message : 'Không thể tải khóa học đã chọn.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const fetchCourse = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/student/courses', {
          headers: { 'Authorization': `Bearer ${token}` }
        });

        const result = await response.json();
        if (result.success) {
          setData(result.data);
        }
      } catch (error) {
        console.error('Lỗi tải dữ liệu khóa học:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchCourse();
  }, [router]);

  const renderLessonIcon = (status: string) => {
    if (status === 'completed') {
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-soft)] text-[var(--color-success)]">
          <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
        </span>
      );
    }
    if (status === 'in-progress') {
      return (
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-cyan)] text-white">
          <Play size={16} strokeWidth={1.5} aria-hidden="true" />
        </span>
      );
    }
    if (status !== 'locked') {
      return <span className="h-6 w-6 shrink-0 rounded-full border border-[var(--color-line)]" />;
    }
    return (
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
        <LockKeyhole size={16} strokeWidth={1.5} aria-hidden="true" />
      </span>
    );
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-sm text-[var(--color-secondary)]">Đang tải dữ liệu khóa học</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto flex max-w-6xl flex-col items-center rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-[var(--radius-card)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
          <BookOpen size={18} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <h2 className="text-xl font-medium text-[var(--color-ink)]">Chưa có khóa học nào</h2>
        <p className="mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
          Bạn chưa đăng ký tham gia khóa học Python nào. Hãy khám phá danh mục khóa học để bắt đầu.
        </p>
        <Link href="/student/explore" className="mt-8 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
          Khám phá danh sách khóa học
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 pb-12">
      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="flex flex-wrap items-start justify-between gap-4 p-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-[var(--color-accent)]">
              <Code2 size={18} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div>
              <span className="inline-block rounded-full border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-2.5 py-1 text-xs text-[var(--color-secondary)]">
                {data.category}
              </span>
              <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">{data.title}</h1>
            </div>
          </div>
          <button
            type="button"
            onClick={() => data.nextLesson && router.push(`/student/lesson/${data.nextLesson.id}`)}
            disabled={!data.nextLesson}
            className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Play size={16} strokeWidth={1.5} aria-hidden="true" />
            Tiếp tục học
          </button>
        </div>

        <div className="border-t border-[var(--color-line)] p-6">
          {data.availableCourses.length > 1 && (
            <label className="mb-5 flex max-w-md flex-col gap-2 text-sm text-[var(--color-secondary)]">
              Khóa học đã được ghi danh
              <select
                value={data.id}
                onChange={(event) => void selectCourse(Number(event.target.value))}
                className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
              >
                {data.availableCourses.map(course => (
                  <option key={course.id} value={course.id}>{course.title} · {course.category}</option>
                ))}
              </select>
            </label>
          )}
          {courseError && <p role="alert" className="mb-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-sm text-[var(--color-secondary)]">{courseError}</p>}
          <p className="text-sm leading-6 text-[var(--color-secondary)]">{data.description}</p>

          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-4 border-b border-[var(--color-line)] pb-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-hover)] text-sm font-medium text-[var(--color-accent)]">{data.instructorAvatar}</div>
              <div>
                <p className="text-sm font-medium text-[var(--color-ink)]">{data.instructorName}</p>
                <p className="text-xs text-[var(--color-muted)]">Giảng viên</p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
              <BookOpen size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="tabular-nums">{data.totalLessons} bài học</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
              <Code2 size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="tabular-nums">{data.totalExercises} bài tập</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
              <ClipboardCheck size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="tabular-nums">{data.totalQuizzes} quiz</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
              <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="tabular-nums">{data.totalHours} giờ</span>
            </div>
          </div>

          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between text-sm">
              <span className="text-[var(--color-secondary)]">Tiến độ hoàn thành</span>
              <span className="tabular-nums text-[var(--color-accent)]">{data.progressPercent}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
              <div className={`h-full rounded-full ${data.completed ? 'bg-[var(--color-success)]' : 'bg-[var(--color-cyan)]'}`} style={{ width: `${data.progressPercent}%` }} />
            </div>
            <p className="mt-2 text-xs tabular-nums text-[var(--color-muted)]">
              {data.completedCount}/{data.totalLessons} bài học hoàn thành
            </p>
            {data.courseCompletion && (
              <p className="mt-1 flex flex-wrap gap-x-4 text-xs tabular-nums text-[var(--color-muted)]">
                <span className="text-[var(--color-accent)]">Bài học {data.courseCompletion.lessons.completed ?? 0}/{data.courseCompletion.lessons.total}</span>
                <span className="text-[var(--color-violet)]">Quiz đạt {data.courseCompletion.quizzes.passed ?? 0}/{data.courseCompletion.quizzes.total}</span>
                <span className="text-[var(--color-cyan)]">Bài tập đạt {data.courseCompletion.exercises.passed ?? 0}/{data.courseCompletion.exercises.total}</span>
                {data.completed && <span className="text-[var(--color-success)]">Đã hoàn thành khóa học</span>}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {data.chapters.map((chapter) => (
            <section key={chapter.id} className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] p-5">
                <div>
                  <h3 className="text-base font-medium text-[var(--color-ink)]">{chapter.title}</h3>
                  <p className="mt-1 text-xs tabular-nums text-[var(--color-muted)]">
                    {chapter.completedLessons}/{chapter.totalLessons} bài hoàn thành
                  </p>
                </div>
                {chapter.status === 'completed' && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-success-line)] bg-[var(--color-success-soft)] px-2.5 py-1 text-xs text-[var(--color-success)]">
                    <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
                    Hoàn thành
                  </span>
                )}
                {chapter.status === 'in-progress' && (
                  <span className="rounded-full border border-[var(--color-cyan-line)] bg-[var(--color-cyan-soft)] px-2.5 py-1 text-xs text-[var(--color-cyan)]">
                    Đang học
                  </span>
                )}
              </div>

              <div className="flex flex-col">
                {chapter.lessons.map((lesson) => (
                  <div
                    key={lesson.id}
                    onClick={() => handleLessonClick(lesson.id, lesson.status)}
                    className={`flex cursor-pointer items-center justify-between gap-4 border-b border-[var(--color-line)] px-6 py-4 transition-colors last:border-b-0 hover:bg-[var(--color-surface-hover)] ${
                      lesson.status === 'in-progress' ? 'bg-[var(--color-cyan-soft)]' : ''
                    } ${lesson.status === 'locked' ? 'cursor-not-allowed opacity-60' : ''}`}
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      {renderLessonIcon(lesson.status)}
                      <span className={`truncate text-sm ${lesson.status === 'locked' ? 'text-[var(--color-muted)]' : 'text-[var(--color-ink)]'}`}>
                        {lesson.title}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      {lesson.status === 'in-progress' && (
                        <span className="text-xs text-[var(--color-cyan)]">Đang học</span>
                      )}
                      <div className="flex items-center gap-1 text-xs tabular-nums text-[var(--color-muted)]">
                        <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                        {lesson.duration}
                        <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <div className="flex flex-col gap-6">
          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <h3 className="text-base font-medium text-[var(--color-ink)]">Tiến độ học</h3>
            <p className="mt-4 text-3xl font-medium tabular-nums text-[var(--color-ink)]">{data.progressPercent}%</p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">hoàn thành</p>
            <div className="mt-4 flex flex-col gap-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-secondary)]">Đã hoàn thành</span>
                <span className="tabular-nums text-[var(--color-ink)]">{data.completedCount} bài</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-secondary)]">Đang học</span>
                <span className="tabular-nums text-[var(--color-ink)]">{data.inProgressCount} bài</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-secondary)]">Còn lại</span>
                <span className="tabular-nums text-[var(--color-ink)]">{data.remainingCount} bài</span>
              </div>
            </div>
          </section>

          {data.nextLesson && (
            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
              <h3 className="text-base font-medium text-[var(--color-ink)]">Bài học tiếp theo</h3>
              <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                <p className="text-xs text-[var(--color-accent)]">{data.nextLesson.chapterName}</p>
                <p className="mt-1 text-sm font-medium text-[var(--color-ink)]">{data.nextLesson.lessonName}</p>
                <p className="mt-2 flex items-center gap-2 text-xs text-[var(--color-muted)]">
                  <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span className="tabular-nums">{data.nextLesson.duration}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push(`/student/lesson/${data.nextLesson?.id}`)}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
              >
                <Play size={16} strokeWidth={1.5} aria-hidden="true" />
                Học ngay
              </button>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
