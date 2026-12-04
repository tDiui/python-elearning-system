"use client";

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

type CourseDetails = {
  id: number;
  title: string;
  description: string;
  instructor: string;
  category: string;
  chapters: Array<{
    id: number;
    title: string;
    lessons: Array<{ id: number; title: string; durationMinutes: number }>;
  }>;
};

type EnrollmentStatus = 'Pending' | 'Active' | string | null;

export default function ExploreCourseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [course, setCourse] = useState<CourseDetails | null>(null);
  const [enrollmentStatus, setEnrollmentStatus] = useState<EnrollmentStatus>(null);
  const [hasCheckedEnrollment, setHasCheckedEnrollment] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const totalLessons = course?.chapters.reduce((count, chapter) => count + chapter.lessons.length, 0) || 0;
  const firstLessonId = course?.chapters.flatMap(chapter => chapter.lessons)[0]?.id;

  useEffect(() => {
    let active = true;
    const fetchCourse = async () => {
      try {
        const response = await fetch(`http://localhost:5000/api/student/explore/${id}`);
        const payload = await response.json();
        if (!response.ok || !payload.success) {
          throw new Error(payload.message || 'Không thể tải thông tin khóa học.');
        }
        if (!active) return;
        setCourse(payload.data);

        const token = localStorage.getItem('token');
        if (token) {
          setIsAuthenticated(true);
          const enrollmentResponse = await fetch(`http://localhost:5000/api/student/explore/${id}/enrollment`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const enrollmentPayload = await enrollmentResponse.json();
          if (!enrollmentResponse.ok || !enrollmentPayload.success) {
            throw new Error(enrollmentPayload.message || 'Không thể kiểm tra trạng thái ghi danh.');
          }
          if (active) setEnrollmentStatus(enrollmentPayload.data.status);
        }
        if (active) setHasCheckedEnrollment(true);
      } catch (requestError) {
        console.error('Lỗi tải chi tiết khóa học:', requestError);
        if (active) setError(requestError instanceof Error ? requestError.message : 'Không thể tải thông tin khóa học.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchCourse();
    return () => { active = false; };
  }, [id]);

  const requestEnrollment = async () => {
    const returnUrl = `/student/explore/${id}`;
    const token = localStorage.getItem('token');
    if (!token) {
      sessionStorage.setItem('enrollment-return-url', returnUrl);
      router.push(`/login?returnUrl=${encodeURIComponent(returnUrl)}`);
      return;
    }
    if (!course || !window.confirm(`Bạn muốn gửi yêu cầu đăng ký khóa học "${course.title}"?`)) return;

    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('http://localhost:5000/api/student/enroll', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ courseId: course.id }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể gửi yêu cầu đăng ký.');
      }
      setEnrollmentStatus(payload.data?.status || 'Pending');
    } catch (requestError) {
      console.error('Lỗi đăng ký khóa học:', requestError);
      setError(requestError instanceof Error ? requestError.message : 'Không thể gửi yêu cầu đăng ký.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="py-24 text-center text-sm text-[var(--color-secondary)]">Đang tải thông tin khóa học</div>;
  if (error && !course) {
    return <div role="alert" className="mx-auto max-w-3xl rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-secondary)]">{error}</div>;
  }
  if (!course) return <div className="py-24 text-center text-sm text-[var(--color-secondary)]">Không tìm thấy khóa học đang mở.</div>;

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pb-12 sm:px-6">
      <Link href="/student/explore" className="inline-flex items-center gap-2 self-start text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        Quay lại danh sách khóa học
      </Link>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
        <p className="text-xs text-[var(--color-muted)]">{course.category}</p>
        <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)] sm:text-3xl">{course.title}</h1>
        <p className="mt-3 text-sm text-[var(--color-secondary)]">
          Giảng viên: <span className="text-[var(--color-ink)]">{course.instructor}</span>
        </p>
        <p className="mt-4 whitespace-pre-line text-sm leading-7 text-[var(--color-secondary)]">
          {course.description || 'Chưa có mô tả cho khóa học này.'}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--color-line)] pt-6">
          <span className="text-sm tabular-nums text-[var(--color-secondary)]">
            {course.chapters.length} chương · {totalLessons} bài học
          </span>
          {enrollmentStatus === 'Active' ? (
            <button
              type="button"
              onClick={() => firstLessonId && router.push(`/student/lesson/${firstLessonId}`)}
              disabled={!firstLessonId}
              className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Vào học
            </button>
          ) : enrollmentStatus === 'Pending' ? (
            <span className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-5 py-2.5 text-sm text-[var(--color-secondary)]">
              Đang chờ giảng viên duyệt
            </span>
          ) : hasCheckedEnrollment && enrollmentStatus === null && isAuthenticated ? (
            <button
              type="button"
              onClick={() => void requestEnrollment()}
              disabled={submitting}
              className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Đang gửi yêu cầu' : 'Gửi yêu cầu đăng ký'}
            </button>
          ) : enrollmentStatus ? (
            <span className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-5 py-2.5 text-sm text-[var(--color-secondary)]">
              Trạng thái ghi danh: {enrollmentStatus}
            </span>
          ) : (
            <button
              type="button"
              onClick={() => void requestEnrollment()}
              className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              Đăng nhập để đăng ký
            </button>
          )}
        </div>
        {error && <p role="alert" className="mt-4 text-sm text-[var(--color-secondary)]">{error}</p>}
      </section>

      <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
        <h2 className="text-lg font-medium text-[var(--color-ink)]">Chương trình học</h2>
        {course.chapters.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--color-secondary)]">Chưa có chương học được cập nhật.</p>
        ) : (
          <div className="mt-5 flex flex-col gap-4">
            {course.chapters.map((chapter, index) => (
              <details key={chapter.id} open={index === 0} className="rounded-[var(--radius-control)] border border-[var(--color-line)]">
                <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-[var(--color-ink)]">
                  {chapter.title}<span className="ml-2 text-xs font-normal tabular-nums text-[var(--color-muted)]">({chapter.lessons.length} bài)</span>
                </summary>
                <ul className="flex flex-col gap-2 border-t border-[var(--color-line)] px-5 py-4">
                  {chapter.lessons.map(lesson => (
                    <li key={lesson.id} className="flex items-center justify-between gap-4 text-sm text-[var(--color-secondary)]">
                      <span>{lesson.title}</span>
                      <span className="shrink-0 text-xs tabular-nums text-[var(--color-muted)]">
                        {lesson.durationMinutes > 0 ? `${lesson.durationMinutes} phút` : 'Chưa đặt thời lượng'}
                      </span>
                    </li>
                  ))}
                  {chapter.lessons.length === 0 && <li className="text-sm text-[var(--color-muted)]">Chưa có bài học trong chương này.</li>}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
