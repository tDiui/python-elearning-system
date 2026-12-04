"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpenCheck, RefreshCw } from 'lucide-react';

interface QuizItem {
  id: number;
  title: string;
  courseName: string;
  chapterName: string;
  tags: string[];
  questionCount: number;
  timeLimit: number;
  passScore: number | null;
  maxScore: number;
  attemptCount: number;
}

export default function StudentQuizPage() {
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const fetchQuizzes = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/student/quizzes', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Không thể tải danh sách bài kiểm tra.');
        }

        setQuizzes(result.data);
      } catch (fetchError) {
        console.error('Lỗi tải danh sách bài kiểm tra:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải danh sách bài kiểm tra.');
      } finally {
        setLoading(false);
      }
    };

    void fetchQuizzes();
  }, [router]);

  const courseNames = Array.from(new Set(quizzes.map((quiz) => quiz.courseName).filter(Boolean)));
  const headingCourse = courseNames.length === 1 ? courseNames[0] : 'Bài kiểm tra theo khóa học';

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải bài kiểm tra
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl pb-12">
      <div className="mb-8">
        <p className="text-xs text-[var(--color-muted)]">{headingCourse}</p>
        <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">Bài kiểm tra của bạn</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-secondary)]">
          Nội dung được lấy từ các bài kiểm tra đã publish trong những khóa học bạn đã được duyệt tham gia.
        </p>
        <div className="mt-4 inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] px-4 py-3 text-sm text-[var(--color-secondary)]">
          <span className="tabular-nums">{quizzes.length} quiz</span>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm text-[var(--color-secondary)]">{error}</div>
      ) : quizzes.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-14 text-center">
          <BookOpenCheck size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
          <h2 className="text-base font-medium text-[var(--color-ink)]">Chưa có bài kiểm tra được publish</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[var(--color-secondary)]">
            Các bài kiểm tra sẽ xuất hiện ở đây khi giảng viên publish quiz thuộc khóa học bạn đã được duyệt tham gia.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          {quizzes.map((quiz, index) => (
            <article key={quiz.id} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 transition-colors hover:border-[var(--color-violet-line)] sm:p-6">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-violet-soft)] text-[var(--color-violet)]">
                    <BookOpenCheck size={18} strokeWidth={1.5} aria-hidden="true" />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-[var(--color-success-line)] bg-[var(--color-success-soft)] px-2.5 py-1 text-xs text-[var(--color-success)]">Đã publish</span>
                    {quiz.chapterName && (
                      <span className="rounded-full border border-[var(--color-violet-line)] bg-[var(--color-violet-soft)] px-2.5 py-1 text-xs text-[var(--color-violet)]">{quiz.chapterName}</span>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-[var(--color-muted)]">Q{index + 1}</span>
              </div>

              {quiz.courseName && <p className="mb-1 text-xs text-[var(--color-muted)]">{quiz.courseName}</p>}
              <h2 className="mb-4 text-lg font-medium text-[var(--color-ink)]">{quiz.title}</h2>

              <div className="mb-5 flex min-h-7 flex-wrap gap-2">
                {quiz.tags.map((tag, tagIndex) => (
                  <span key={`${tag}-${tagIndex}`} className="rounded-full bg-[var(--color-surface-hover)] px-2.5 py-1 text-xs text-[var(--color-secondary)]">{tag}</span>
                ))}
              </div>

              <div className="mb-5 grid grid-cols-3 gap-2 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-2 sm:gap-3 sm:p-3">
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2 py-3 text-center">
                  <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{quiz.questionCount}</p>
                  <p className="text-xs text-[var(--color-muted)]">Câu hỏi</p>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2 py-3 text-center">
                  <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{quiz.timeLimit} phút</p>
                  <p className="text-xs text-[var(--color-muted)]">Thời gian</p>
                </div>
                <div className="rounded-[var(--radius-control)] bg-[var(--color-surface)] px-2 py-3 text-center">
                  <p className="text-base font-medium tabular-nums text-[var(--color-ink)]">{quiz.passScore === null ? '—' : `${quiz.passScore}%`}</p>
                  <p className="text-xs text-[var(--color-muted)]">Điểm đạt</p>
                </div>
              </div>

              <div className="flex flex-col gap-3 border-t border-[var(--color-line)] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs tabular-nums text-[var(--color-secondary)]">
                  {quiz.maxScore} điểm · {quiz.attemptCount} lượt làm
                </p>
                {quiz.questionCount > 0 ? (
                  <Link
                    href={`/student/quiz/${quiz.id}`}
                    className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
                  >
                    Bắt đầu <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                ) : (
                  <span className="text-xs text-[var(--color-secondary)]">Quiz chưa có câu hỏi</span>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
