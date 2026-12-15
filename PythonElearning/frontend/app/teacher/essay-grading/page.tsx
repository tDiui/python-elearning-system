"use client";

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Save } from 'lucide-react';

interface EssayQuestion {
  submissionId: number;
  question: string;
  answer: string;
  maxPoints: number;
  score: number;
}

interface EssayAttempt {
  attemptId: number;
  status: 'Pending' | 'PendingReview' | 'Draft';
  submittedAt: string;
  currentScore: number;
  maxScore: number;
  feedback: string;
  student: { name: string; email: string; studentId: string | null };
  quizTitle: string;
  courseName: string;
  chapterName: string;
  lessonName: string;
  questions: EssayQuestion[];
}

export default function EssayGradingPage() {
  const [attempts, setAttempts] = useState<EssayAttempt[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [scores, setScores] = useState<Record<number, string>>({});
  const [feedback, setFeedback] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const fetchAttempts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Vui lòng đăng nhập lại.');
      const response = await fetch('http://localhost:5000/api/teacher/essay-attempts', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể tải danh sách bài tự luận.');
      }
      setAttempts(payload.data);
      setSelectedId((current) => current && payload.data.some((attempt: EssayAttempt) => attempt.attemptId === current)
        ? current
        : null);
    } catch (fetchError) {
      console.error('Lỗi tải danh sách bài tự luận:', fetchError);
      setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải danh sách bài tự luận.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchAttempts();
  }, [fetchAttempts]);

  const selectAttempt = (attempt: EssayAttempt) => {
    setSelectedId(attempt.attemptId);
    setScores(Object.fromEntries(attempt.questions.map((question) => [
      question.submissionId,
      String(question.score)
    ])));
    setFeedback(attempt.feedback);
    setError('');
    setNotice('');
  };

  const selectedAttempt = attempts.find((attempt) => attempt.attemptId === selectedId) || null;

  const saveGrades = async (action: 'Draft' | 'Published') => {
    if (!selectedAttempt || saving) return;
    setError('');
    setNotice('');

    const questions = selectedAttempt.questions.flatMap((question) => {
      const rawScore = scores[question.submissionId]?.trim();
      if (rawScore === undefined || rawScore === '') return [];
      const score = Number(rawScore);
      if (!Number.isFinite(score) || score < 0 || score > question.maxPoints) return [];
      return [{ submissionId: question.submissionId, score }];
    });

    if (action === 'Published' && questions.length !== selectedAttempt.questions.length) {
      setError('Vui lòng nhập điểm hợp lệ cho tất cả câu tự luận trước khi công bố.');
      return;
    }
    if (questions.length !== Object.values(scores).filter((value) => value.trim() !== '').length) {
      setError('Có điểm không hợp lệ hoặc vượt quá điểm tối đa của câu hỏi.');
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Vui lòng đăng nhập lại.');
      const response = await fetch(`http://localhost:5000/api/teacher/essay-attempts/${selectedAttempt.attemptId}/grade`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action, feedback, questions })
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể lưu kết quả chấm bài.');
      }
      setNotice(payload.message || 'Đã lưu kết quả chấm bài.');
      if (action === 'Published') {
        setSelectedId(null);
      }
      await fetchAttempts();
    } catch (saveError) {
      console.error('Lỗi lưu kết quả chấm bài:', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu kết quả chấm bài.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl pb-12">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Chấm bài tự luận</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Các câu trả lời trống cũng được giữ trong hàng chờ để giảng viên chấm.</p>
        </div>
        <button type="button" onClick={() => void fetchAttempts()} className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
          <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" /> Làm mới
        </button>
      </header>

      {error && <div role="alert" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-ink)]">{error}</div>}
      {notice && <div role="status" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] p-4 text-sm text-[var(--color-ink)]">{notice}</div>}

      {loading ? (
        <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-[var(--color-muted)]"><RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" /> Đang tải bài cần chấm...</div>
      ) : attempts.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-14 text-center">
          <CheckCircle2 size={36} strokeWidth={1.5} className="mx-auto mb-3 text-[var(--color-accent)]" aria-hidden="true" />
          <h2 className="font-medium text-[var(--color-ink)]">Không có bài tự luận đang chờ chấm</h2>
          <p className="mt-2 text-sm text-[var(--color-muted)]">Bài làm mới sẽ xuất hiện tại đây sau khi học viên nộp.</p>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(280px,0.85fr)_minmax(0,1.7fr)]">
          <section aria-label="Danh sách bài chờ chấm" className="space-y-3">
            {attempts.map((attempt) => (
              <button
                type="button"
                key={attempt.attemptId}
                onClick={() => selectAttempt(attempt)}
                className={`w-full rounded-[var(--radius-control)] border p-4 text-left transition-colors ${selectedId === attempt.attemptId ? 'border-[var(--color-accent-line)] bg-[var(--color-accent-soft)]' : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-hover)]'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--color-ink)]">{attempt.student.name}</span>
                  <span className="rounded-full bg-[var(--color-surface-hover)] px-2 py-0.5 text-[10px] text-[var(--color-muted)]">
                    {attempt.status === 'Draft' ? 'Bản nháp' : 'Chờ chấm'}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--color-muted)]">{attempt.quizTitle}</p>
                <p className="mt-2 text-[11px] text-[var(--color-muted)]">{attempt.courseName} · {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(attempt.submittedAt))}</p>
              </button>
            ))}
          </section>

          {selectedAttempt ? (
            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-7">
              <div className="mb-6 border-b border-[var(--color-line)] pb-5">
                <h2 className="text-xl font-medium text-[var(--color-ink)]">{selectedAttempt.quizTitle}</h2>
                <p className="mt-1 text-sm text-[var(--color-muted)]">{selectedAttempt.student.name} · {selectedAttempt.student.email}</p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  {selectedAttempt.student.studentId ? `MSSV ${selectedAttempt.student.studentId} · ` : ''}
                  {[selectedAttempt.courseName, selectedAttempt.chapterName, selectedAttempt.lessonName].filter(Boolean).join(' · ')}
                </p>
              </div>

              <div className="space-y-5">
                {selectedAttempt.questions.map((question, index) => (
                  <article key={question.submissionId} className="rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h3 className="text-sm font-medium leading-6 text-[var(--color-ink)]">Câu {index + 1}. {question.question}</h3>
                      <span className="shrink-0 text-xs text-[var(--color-muted)]">Tối đa {question.maxPoints} điểm</span>
                    </div>
                    <p className={`mt-3 whitespace-pre-wrap rounded-[var(--radius-control)] p-3 text-sm ${question.answer.trim() ? 'bg-[var(--color-page)] text-[var(--color-ink)]' : 'border border-dashed border-[var(--color-line)] bg-[var(--color-page)] text-[var(--color-muted)]'}`}>
                      {question.answer.trim() || 'Học viên để trống câu trả lời.'}
                    </p>
                    <label className="mt-4 block max-w-xs text-xs font-medium text-[var(--color-secondary)]">
                      Điểm câu này
                      <input
                        type="number"
                        min="0"
                        max={question.maxPoints}
                        step="0.01"
                        value={scores[question.submissionId] ?? ''}
                        onChange={(event) => setScores((current) => ({ ...current, [question.submissionId]: event.target.value }))}
                        className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                      />
                    </label>
                  </article>
                ))}
              </div>

              <label className="mt-5 block text-xs font-medium text-[var(--color-secondary)]">
                Nhận xét chung
                <textarea
                  value={feedback}
                  onChange={(event) => setFeedback(event.target.value)}
                  rows={4}
                  className="mt-1.5 w-full resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                />
              </label>
              <div className="mt-5 flex flex-wrap justify-end gap-3">
                <button type="button" disabled={saving} onClick={() => void saveGrades('Draft')} className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] disabled:opacity-60">
                  <Save size={16} strokeWidth={1.5} aria-hidden="true" /> Lưu bản nháp
                </button>
                <button type="button" disabled={saving} onClick={() => void saveGrades('Published')} className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-60">
                  {saving ? 'Đang lưu...' : 'Lưu và công bố'}
                </button>
              </div>
            </section>
          ) : (
            <div className="flex min-h-64 items-center justify-center rounded-[var(--radius-card)] border border-dashed border-[var(--color-line)] bg-[var(--color-surface)] text-sm text-[var(--color-muted)]">
              Chọn một lượt làm để xem câu trả lời và chấm điểm.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
