"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileCheck2,
  RefreshCw,
  Send,
  TerminalSquare,
} from 'lucide-react';

type ApiEnvelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
};

type QuizOption = {
  id: string;
  text: string;
};

type QuizQuestion = {
  id: string;
  type: 'multipleChoice' | 'trueFalse' | 'fillIn' | 'essay' | 'code';
  text: string;
  points: number;
  options?: QuizOption[];
  starterCode?: string;
  testCases?: { input: string; expectedOutput: string }[];
};

type QuizData = {
  id: number;
  title: string;
  courseName?: string;
  chapterName?: string;
  timeLimit: number;
  maxScore: number;
  passScore: number | null;
  maxAttempts: number;
  attemptCount: number;
  remainingAttempts: number | null;
  lastAttempt: {
    attemptId: number;
    scoreEarned: number;
    percentage: number;
    gradingStatus: string;
    submittedAt: string | null;
  } | null;
  questions: QuizQuestion[];
};

type SubmitResult = {
  attemptId: number;
  pendingReview: boolean;
  pointsEarned?: number;
  totalPoints?: number;
  percentage?: number;
  maxScore?: number;
  scoreEarned?: number;
  passScore?: number | null;
  passed?: boolean;
};

type CodeTestCaseResult = {
  input: string;
  expectedOutput: string;
  actualOutput?: string;
  passed?: boolean;
};

type QuizAttemptHistoryItem = {
  attemptId: number;
  score: number | null;
  maxScore: number;
  percentage: number | null;
  passed: boolean | null;
  gradingStatus: string | null;
  startTime?: string;
  endTime?: string;
};

type CodeRunState = {
  loading: boolean;
  message: string;
  results: CodeTestCaseResult[];
};

type StudentResultsEnvelope = ApiEnvelope<{ results?: QuizAttemptHistoryItem[] }>;

type ResultDetailQuestion = {
  question: string;
  type: string | null;
  points: number;
  scoreEarned: number;
  isCorrect: boolean;
  selectedAnswer: string | boolean | null;
  correctAnswers: string[];
  explanation: string | null;
  options: {
    content: string;
    isCorrect: boolean;
    isSelected: boolean;
  }[];
  codeSubmitted?: string;
  testCases?: CodeTestCaseResult[];
};

type QuizResultDetail = {
  attemptId: number;
  type: 'Quiz';
  title: string;
  totalScore: number;
  instructorFeedback: string;
  questions: ResultDetailQuestion[];
};

type AnswerValue = string | boolean | null;

const API_BASE_URL = 'http://localhost:5000/api/student';

const fetchJson = async <T,>(input: string, init?: RequestInit) => {
  const response = await fetch(input, init);
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Máy chủ không trả về dữ liệu JSON. Vui lòng kiểm tra API backend.');
  }
  const payload = (await response.json()) as T;
  return { response, payload };
};

const formatTime = (seconds: number) => {
  const safeSeconds = Math.max(0, seconds);
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
};

const displayAnswer = (value: AnswerValue) => {
  if (value === null || value === undefined || value === '') return 'Chưa trả lời';
  if (typeof value === 'boolean') return value ? 'Đúng' : 'Sai';
  return value;
};

export default function StudentQuizAttemptPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const quizId = (params?.id as string) || '';
  const attemptIdParam = searchParams.get('attemptId');
  const isReviewMode = Boolean(attemptIdParam);
  const draftKey = `draft_quiz_${quizId}`;

  const [quiz, setQuiz] = useState<QuizData | null>(null);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [detail, setDetail] = useState<QuizResultDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [codeRuns, setCodeRuns] = useState<Record<string, CodeRunState>>({});
  const [attemptHistory, setAttemptHistory] = useState<QuizAttemptHistoryItem[]>([]);
  const quizStartRef = useRef<number>(Date.now());

  const readAuthHeaders = useCallback(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return null;
    }
    return { Authorization: `Bearer ${token}` };
  }, [router]);

  const loadResultDetail = useCallback(async (attemptId: number) => {
    setDetailLoading(true);
    try {
      const headers = readAuthHeaders();
      if (!headers) return;
      const { response, payload } = await fetchJson<ApiEnvelope<QuizResultDetail>>(
        `${API_BASE_URL}/results/${attemptId}`,
        { headers }
      );
      if (response.ok && payload.success && payload.data) {
        setDetail(payload.data);
      }
    } catch (detailError) {
      console.error('Không thể tải chi tiết kết quả quiz:', detailError);
    } finally {
      setDetailLoading(false);
    }
  }, [readAuthHeaders]);

  const loadAttemptHistory = useCallback(async () => {
    try {
      const headers = readAuthHeaders();
      if (!headers) return;
      const { response, payload } = await fetchJson<StudentResultsEnvelope>(
        `${API_BASE_URL}/results?exerciseId=${quizId}`,
        { headers }
      );
      if (!response.ok || !payload.success || !Array.isArray(payload.data?.results)) return;
      setAttemptHistory(payload.data.results.filter((item) => item.attemptId));
    } catch (historyError) {
      console.error('Không thể tải lịch sử làm bài kiểm tra:', historyError);
    }
  }, [quizId, readAuthHeaders]);

  useEffect(() => {
    if (!attemptIdParam) return;
    const attemptId = Number(attemptIdParam);
    if (!Number.isInteger(attemptId) || attemptId <= 0) return;
    queueMicrotask(() => {
      void loadResultDetail(attemptId);
    });
  }, [attemptIdParam, loadResultDetail]);

  useEffect(() => {
    let active = true;

    const fetchQuiz = async () => {
      try {
        const headers = readAuthHeaders();
        if (!headers) return;

        setLoading(true);
        setError('');
        const { response, payload } = await fetchJson<ApiEnvelope<QuizData>>(
          `${API_BASE_URL}/quiz/${quizId}`,
          { headers }
        );

        if (!response.ok || !payload.success || !payload.data) {
          throw new Error(payload.message || 'Không thể tải bài kiểm tra.');
        }
        if (!active) return;

        const initialAnswers: Record<string, AnswerValue> = {};
        const savedDraft = typeof window !== 'undefined' ? localStorage.getItem(draftKey) : null;
        if (savedDraft) {
          try {
            const parsed = JSON.parse(savedDraft) as Record<string, unknown>;
            Object.entries(parsed).forEach(([questionId, value]) => {
              if (typeof value === 'string' || typeof value === 'boolean' || value === null) {
                initialAnswers[questionId] = value;
              }
            });
          } catch {
            localStorage.removeItem(draftKey);
          }
        }
        payload.data.questions.forEach((question) => {
          if (question.type === 'code' && typeof initialAnswers[question.id] !== 'string') {
            initialAnswers[question.id] = question.starterCode ?? '';
          }
        });
        setAnswers(initialAnswers);

        setQuiz(payload.data);
        quizStartRef.current = Date.now();
        setCodeRuns({});
        if (payload.data.maxAttempts === 0 || payload.data.maxAttempts > 1) {
          void loadAttemptHistory();
        }
        if (!isReviewMode && payload.data.remainingAttempts !== 0 && payload.data.timeLimit > 0) {
          setSecondsLeft(payload.data.timeLimit * 60);
        }
      } catch (fetchError) {
        console.error('Lỗi tải bài kiểm tra:', fetchError);
        if (active) {
          setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải bài kiểm tra.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchQuiz();
    return () => {
      active = false;
    };
  }, [draftKey, isReviewMode, quizId, loadAttemptHistory, readAuthHeaders]);

  const autoSubmitRef = useRef(false);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || result || detail || isReviewMode) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((current) => (current === null ? null : Math.max(0, current - 1)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [secondsLeft, result, detail, isReviewMode]);

  useEffect(() => {
    if (!quiz || result || detail || isReviewMode) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(answers));
    } catch {
      return;
    }
  }, [answers, draftKey, quiz, result, detail, isReviewMode]);

  const runQuestionCode = async (question: QuizQuestion) => {
    const code = typeof answers[question.id] === 'string' ? answers[question.id] as string : question.starterCode ?? '';
    if (!code.trim()) {
      setCodeRuns((current) => ({
        ...current,
        [question.id]: { loading: false, message: 'Vui lòng nhập code trước khi chạy thử.', results: [] },
      }));
      return;
    }

    setCodeRuns((current) => ({
      ...current,
      [question.id]: { loading: true, message: '', results: [] },
    }));

    try {
      const headers = readAuthHeaders();
      if (!headers) {
        setCodeRuns((current) => ({
          ...current,
          [question.id]: { loading: false, message: 'Chưa xác thực. Vui lòng đăng nhập lại.', results: [] },
        }));
        return;
      }
      const testCases = (question.testCases || []).map((testCase) => ({
        input: testCase.input,
        expected: testCase.expectedOutput,
      }));
      const { response, payload } = await fetchJson<{
        success?: boolean;
        message?: string;
        results?: CodeTestCaseResult[];
      }>(`${API_BASE_URL}/execute`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, testCases }),
      });

      const results = payload.results || [];
      const passedCount = results.filter((item) => item.passed).length;
      setCodeRuns((current) => ({
        ...current,
        [question.id]: {
          loading: false,
          message: response.ok && payload.success !== false
            ? `Đã chạy ${results.length} testcase, đạt ${passedCount}/${results.length}.`
            : payload.message || 'Không thể chạy code. Vui lòng thử lại.',
          results: response.ok && payload.success !== false ? results : [],
        },
      }));
    } catch (runError) {
      setCodeRuns((current) => ({
        ...current,
        [question.id]: {
          loading: false,
          message: runError instanceof Error ? runError.message : 'Không thể chạy code. Vui lòng thử lại.',
          results: [],
        },
      }));
    }
  };

  const handleSubmitRef = useRef<() => Promise<void>>(async () => {});
  const handleSubmit = async () => {
    if (!quiz || isSubmitting || result) return;
    setIsSubmitting(true);
    setError('');

    try {
      const headers = readAuthHeaders();
      if (!headers) return;

      const answersPayload = quiz.questions.map((question) => ({
        questionId: question.id,
        value: answers[question.id] ?? null,
      }));

      const { response, payload } = await fetchJson<ApiEnvelope<SubmitResult>>(
        `${API_BASE_URL}/quiz/${quiz.id}/submit`,
        {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            answers: answersPayload,
            timeSpentSeconds: Math.max(1, Math.floor((Date.now() - quizStartRef.current) / 1000)),
          }),
        }
      );

      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Không thể nộp bài kiểm tra.');
      }

      setResult(payload.data);
      localStorage.removeItem(draftKey);
      setQuiz((current) => current ? {
        ...current,
        attemptCount: current.attemptCount + 1,
        remainingAttempts: current.remainingAttempts === null
          ? null
          : Math.max(0, current.remainingAttempts - 1),
      } : current);
      if (quiz.maxAttempts === 0 || quiz.maxAttempts > 1) {
        void loadAttemptHistory();
      }
      if (!payload.data.pendingReview) {
        void loadResultDetail(payload.data.attemptId);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (submitError) {
      console.error('Lỗi nộp bài kiểm tra:', submitError);
      setError(submitError instanceof Error ? submitError.message : 'Không thể nộp bài kiểm tra.');
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    handleSubmitRef.current = handleSubmit;
  });

  useEffect(() => {
    if (
      !quiz ||
      isReviewMode ||
      result ||
      detail ||
      secondsLeft !== 0 ||
      autoSubmitRef.current ||
      isSubmitting ||
      (quiz.maxAttempts > 0 && quiz.remainingAttempts === 0)
    ) return;
    autoSubmitRef.current = true;
    void handleSubmitRef.current();
  }, [detail, isReviewMode, isSubmitting, quiz, result, secondsLeft]);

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

  if (error && !quiz) {
    return (
      <div className="mx-auto max-w-3xl rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <AlertCircle size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
        <h1 className="text-lg font-medium text-[var(--color-ink)]">Không thể tải bài kiểm tra</h1>
        <p className="mt-2 text-sm text-[var(--color-secondary)]">{error}</p>
        <Link
          href="/student/quiz"
          className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          Danh sách bài kiểm tra
        </Link>
      </div>
    );
  }

  if (!quiz) return null;

  const attemptsExhausted = quiz.maxAttempts > 0 && quiz.remainingAttempts === 0;
  const canHaveHistory = quiz.maxAttempts === 0 || quiz.maxAttempts > 1;
  const lastAwaitingGrade = quiz.lastAttempt && ['Pending', 'Draft'].includes(quiz.lastAttempt.gradingStatus);
  const showingResult = Boolean(result || detail);
  const disabled = isReviewMode || attemptsExhausted || secondsLeft === 0 || isSubmitting || showingResult;

  return (
    <div className="mx-auto max-w-5xl pb-12">
      <Link
        href="/student/quiz"
        className="mb-6 inline-flex items-center gap-2 text-sm text-[var(--color-secondary)] transition-colors hover:text-[var(--color-ink)]"
      >
        <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
        Danh sách bài kiểm tra
      </Link>

      <header className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-violet)]">
          {quiz.courseName && <span>{quiz.courseName}</span>}
          {quiz.courseName && quiz.chapterName && <span className="text-[var(--color-line)]">/</span>}
          {quiz.chapterName && <span>{quiz.chapterName}</span>}
        </div>
        <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-medium text-[var(--color-ink)]">{quiz.title}</h1>
            <p className="mt-2 text-sm text-[var(--color-secondary)]">
              {quiz.questions.length} câu hỏi · Tối đa {quiz.maxScore} điểm
            </p>
            {(isSubmitting || result) && (
              <p role="status" className="mt-2 text-xs text-[var(--color-muted)]">
                {isSubmitting ? 'Đang lưu...' : 'Đã lưu'}
              </p>
            )}
          </div>
          {secondsLeft !== null && !showingResult && !isReviewMode && (
            <div className={`inline-flex items-center gap-2 self-start rounded-[var(--radius-control)] px-3 py-2 text-sm tabular-nums ${
              secondsLeft === 0
                ? 'bg-[var(--color-surface-hover)] text-[var(--color-secondary)]'
                : 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
            }`}>
              <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
              {secondsLeft === 0 ? 'Hết giờ' : formatTime(secondsLeft)}
            </div>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)]">
          {error}
        </div>
      )}

      {canHaveHistory && (
        <section className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-[var(--color-ink)]">Lịch sử làm bài</h2>
            <span className="text-xs tabular-nums text-[var(--color-muted)]">{attemptHistory.length} lượt</span>
          </div>
          {attemptHistory.length === 0 ? (
            <p className="mt-3 text-xs leading-6 text-[var(--color-secondary)]">Bạn chưa có lượt làm nào cho bài kiểm tra này.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {attemptHistory.map((attempt, index) => {
                const submittedAt = attempt.endTime || attempt.startTime;
                const statusText = ['Pending', 'Draft'].includes(attempt.gradingStatus || '')
                  ? 'Đang chấm'
                  : attempt.passed === true
                    ? 'Đạt'
                    : attempt.passed === false
                      ? 'Chưa đạt'
                      : 'Đã nộp';
                return (
                  <div key={attempt.attemptId} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-xs">
                    <div>
                      <p className="text-[var(--color-ink)]">
                        Lần {index + 1} · {submittedAt ? new Date(submittedAt).toLocaleString('vi-VN') : '—'}
                      </p>
                      <p className="mt-1 tabular-nums text-[var(--color-secondary)]">
                        {attempt.score === null ? 'Chờ điểm' : `${attempt.score}/${attempt.maxScore} điểm · ${attempt.percentage ?? 0}%`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[var(--color-secondary)]">{statusText}</span>
                      <Link
                        href={`/student/quiz/${quiz.id}?attemptId=${attempt.attemptId}`}
                        className="text-[var(--color-accent)] hover:underline"
                      >
                        Xem lại
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {attemptsExhausted && !showingResult && !isReviewMode && (
        <div role="status" className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5 text-sm text-[var(--color-secondary)]">
          <p className="text-[var(--color-ink)]">Bạn đã hết {quiz.maxAttempts} lượt làm bài kiểm tra này.</p>
          {quiz.lastAttempt && (
            <p className="mt-1">
              {lastAwaitingGrade
                ? 'Lần làm gần nhất đang chờ giảng viên công bố kết quả.'
                : `Kết quả gần nhất: ${quiz.lastAttempt.percentage}% (${quiz.lastAttempt.scoreEarned}/${quiz.maxScore} điểm).`}
            </p>
          )}
          <Link href="/student/analytics" className="mt-3 inline-flex text-sm text-[var(--color-accent)] hover:underline">
            Xem kết quả trong phân tích học tập
          </Link>
        </div>
      )}

      {showingResult ? (
        <section aria-live="polite" className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-7 text-center sm:p-9">
          {result ? (
            result.pendingReview ? (
              <FileCheck2 size={28} strokeWidth={1.5} className="mx-auto text-[var(--color-warning)]" aria-hidden="true" />
            ) : result.passed ? (
              <CheckCircle2 size={28} strokeWidth={1.5} className="mx-auto text-[var(--color-success)]" aria-hidden="true" />
            ) : (
              <FileCheck2 size={28} strokeWidth={1.5} className="mx-auto text-[var(--color-danger)]" aria-hidden="true" />
            )
          ) : (
            <FileCheck2 size={28} strokeWidth={1.5} className="mx-auto text-[var(--color-violet)]" aria-hidden="true" />
          )}
          <h2 className="mt-4 text-xl font-medium text-[var(--color-ink)]">
            {result
              ? result.pendingReview
                ? 'Đã nộp bài, đang chờ giảng viên chấm tự luận'
                : result.passed
                  ? 'Bạn đã đạt bài kiểm tra'
                  : 'Bài kiểm tra đã được ghi nhận'
              : 'Xem lại kết quả bài kiểm tra'}
          </h2>
          {result ? (
            result.pendingReview ? (
              <p className="mt-3 text-sm text-[var(--color-secondary)]">Điểm và nhận xét sẽ hiển thị sau khi giảng viên công bố kết quả.</p>
            ) : (
              <>
                <p className={`mt-4 text-4xl font-medium tabular-nums ${result.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'}`}>{result.percentage ?? 0}%</p>
                <p className="mt-2 text-sm text-[var(--color-secondary)]">
                  {result.pointsEarned ?? 0}/{result.totalPoints ?? 0} điểm câu hỏi · {result.scoreEarned ?? 0}/{result.maxScore ?? quiz.maxScore} điểm bài kiểm tra
                </p>
                {result.passScore !== null && result.passScore !== undefined && (
                  <p className="mt-1 text-xs text-[var(--color-muted)]">Điểm đạt: {result.passScore}%</p>
                )}
              </>
            )
          ) : (
            detail?.title && <p className="mt-3 text-sm text-[var(--color-secondary)]">{detail.title}</p>
          )}

          {detailLoading && (
            <p className="mt-6 text-sm text-[var(--color-secondary)]">Đang tải đáp án và giải thích...</p>
          )}

          {detail && detail.instructorFeedback && detail.instructorFeedback.trim() ? (
            <div className="mt-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4 text-left">
              <p className="text-sm leading-6 text-[var(--color-secondary)]">
                <span className="font-medium text-[var(--color-ink)]">Ghi chú của giảng viên: </span>
                {detail.instructorFeedback}
              </p>
            </div>
          ) : null}

          {detail?.questions && detail.questions.length > 0 && (
            <div className="mt-8 space-y-4 text-left">
              <h3 className="text-base font-medium text-[var(--color-ink)]">Đáp án và giải thích</h3>
              {detail.questions.map((question, index) => (
                <section key={`${detail.attemptId}-${index}`} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h4 className="text-sm leading-6 text-[var(--color-ink)]">
                      Câu {index + 1}. {question.question}
                    </h4>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${
                      question.isCorrect
                        ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]'
                        : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                    }`}>
                      {question.isCorrect ? 'Đúng' : 'Chưa đúng'} · {question.scoreEarned}/{question.points} điểm
                    </span>
                  </div>

                  {question.type === 'code' ? (
                    <div className="mt-3 space-y-3">
                      <div className="overflow-hidden rounded-[var(--radius-control)] border border-[#334155] bg-[#0f172a]">
                        <div className="flex items-center gap-2 border-b border-[#334155] bg-[#1e293b] px-4 py-2.5">
                          <span className="font-mono text-xs text-slate-300">submission.py · Python 3</span>
                        </div>
                        <pre className="max-h-96 overflow-auto whitespace-pre-wrap p-4 font-mono text-sm leading-6 text-slate-100">{typeof question.codeSubmitted === 'string' ? question.codeSubmitted : displayAnswer(question.selectedAnswer)}</pre>
                      </div>

                      {question.testCases && question.testCases.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-xs text-[var(--color-muted)]">Test cases</p>
                          {question.testCases.map((testCase, testCaseIndex) => (
                            <div key={`test-case-${testCaseIndex}`} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs text-[var(--color-muted)]">Ví dụ {testCaseIndex + 1}</span>
                                {typeof testCase.passed === 'boolean' && (
                                  <span className={`rounded-full px-2.5 py-1 text-xs ${
                                    testCase.passed
                                      ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]'
                                      : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                                  }`}>
                                    {testCase.passed ? 'Đạt' : 'Chưa đạt'}
                                  </span>
                                )}
                              </div>
                              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                  <p className="text-xs text-[var(--color-muted)]">Input</p>
                                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.input}</pre>
                                </div>
                                <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                  <p className="text-xs text-[var(--color-muted)]">Output mong đợi</p>
                                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.expectedOutput}</pre>
                                </div>
                              </div>
                              {typeof testCase.actualOutput === 'string' && (
                                <div className="mt-2 rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                  <p className="text-xs text-[var(--color-muted)]">Output thực tế</p>
                                  <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.actualOutput}</pre>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ) : (question.options?.length ?? 0) > 0 ? (
                    <ul className="mt-3 space-y-2">
                      {question.options?.map((option, optionIndex) => (
                        <li
                          key={`${option.content}-${optionIndex}`}
                          className={`rounded-[var(--radius-control)] border px-3 py-2 text-sm ${
                            option.isCorrect
                              ? 'border-[var(--color-success-line)] bg-[var(--color-success-soft)] text-[var(--color-success)]'
                              : option.isSelected
                                ? 'border-[var(--color-danger-line)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                                : 'border-[var(--color-line)] text-[var(--color-secondary)]'
                          }`}
                        >
                          {option.content}
                          {option.isSelected && <span className="ml-2 text-xs">(Bạn đã chọn)</span>}
                          {option.isCorrect && <span className="ml-2 text-xs">(Đáp án đúng)</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="mt-3 space-y-1 text-sm">
                      <p className="text-[var(--color-secondary)]">Câu trả lời của bạn: {displayAnswer(question.selectedAnswer)}</p>
                      {question.correctAnswers.length > 0 && (
                        <p className="text-[var(--color-success)]">Đáp án đúng: {question.correctAnswers.join(', ')}</p>
                      )}
                    </div>
                  )}

                  {question.explanation && (
                    <p className="mt-3 border-t border-[var(--color-line)] pt-3 text-sm leading-6 text-[var(--color-secondary)]">
                      <span className="text-[var(--color-ink)]">Giải thích: </span>{question.explanation}
                    </p>
                  )}
                </section>
              ))}
            </div>
          )}

          <Link
            href="/student/quiz"
            className="mt-7 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            Quay lại danh sách bài kiểm tra
          </Link>
        </section>
      ) : quiz.questions.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-6 text-sm text-[var(--color-secondary)]">
          Bài kiểm tra này chưa có câu hỏi. Vui lòng báo giảng viên kiểm tra nội dung quiz.
        </div>
      ) : (
        <div className="space-y-4">
          {quiz.questions.map((question, index) => (
            <fieldset key={question.id} disabled={disabled} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-6">
              <legend className="sr-only">Câu hỏi {index + 1}</legend>
              <div className="mb-4 flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-violet-soft)] text-sm tabular-nums text-[var(--color-violet)]">
                  {index + 1}
                </span>
                <div className="flex-1">
                  <p className="whitespace-pre-wrap text-sm leading-6 text-[var(--color-ink)]">{question.text}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">{question.points} điểm</p>
                </div>
              </div>

              {question.type === 'multipleChoice' && (
                <div className="space-y-2 pl-11">
                  {question.options?.map((option, optionIndex) => (
                    <label
                      key={option.id}
                      className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] p-3 text-sm leading-5 text-[var(--color-secondary)] transition-colors hover:border-[var(--color-accent-line)] has-[:checked]:border-[var(--color-accent)] has-[:checked]:bg-[var(--color-accent-soft)] has-[:checked]:text-[var(--color-accent)]"
                    >
                      <input
                        type="radio"
                        name={`question-${question.id}`}
                        value={option.id}
                        checked={answers[question.id] === option.id}
                        onChange={() => setAnswers((current) => ({ ...current, [question.id]: option.id }))}
                        className="mt-0.5 accent-[var(--color-accent)]"
                      />
                      <span className="flex gap-2">
                        <span className="text-[var(--color-muted)]">{String.fromCharCode(65 + optionIndex)}.</span>
                        {option.text}
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {question.type === 'trueFalse' && (
                <div className="flex gap-3 pl-11">
                  {[true, false].map((value) => (
                    <label
                      key={String(value)}
                      className="flex flex-1 cursor-pointer items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] p-3 text-sm text-[var(--color-secondary)] transition-colors hover:border-[var(--color-accent-line)] has-[:checked]:border-[var(--color-accent)] has-[:checked]:bg-[var(--color-accent-soft)] has-[:checked]:text-[var(--color-accent)]"
                    >
                      <input
                        type="radio"
                        name={`question-${question.id}`}
                        checked={answers[question.id] === value}
                        onChange={() => setAnswers((current) => ({ ...current, [question.id]: value }))}
                        className="accent-[var(--color-accent)]"
                      />
                      {value ? 'Đúng' : 'Sai'}
                    </label>
                  ))}
                </div>
              )}

              {question.type === 'fillIn' && (
                <div className="pl-11">
                  <input
                    type="text"
                    value={typeof answers[question.id] === 'string' ? answers[question.id] as string : ''}
                    onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                    placeholder="Nhập câu trả lời"
                    className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-4 py-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </div>
              )}

              {question.type === 'essay' && (
                <div className="pl-11">
                  <textarea
                    value={typeof answers[question.id] === 'string' ? answers[question.id] as string : ''}
                    onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                    placeholder="Nhập câu trả lời tự luận"
                    rows={5}
                    className="w-full resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-4 py-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)] focus:outline-none"
                  />
                </div>
              )}

              {question.type === 'code' && (() => {
                const runState = codeRuns[question.id] || { loading: false, message: '', results: [] };
                const codeValue = typeof answers[question.id] === 'string' ? answers[question.id] as string : question.starterCode ?? '';
                return (
                  <div className="pl-11">
                    <div className="overflow-hidden rounded-[var(--radius-control)] border border-[#334155] bg-[#0f172a]">
                      <div className="flex items-center gap-2 border-b border-[#334155] bg-[#1e293b] px-4 py-2.5">
                        <span className="font-mono text-xs text-slate-300">solution.py · Python 3</span>
                      </div>
                      <textarea
                        value={codeValue}
                        onChange={(event) => setAnswers((current) => ({ ...current, [question.id]: event.target.value }))}
                        spellCheck={false}
                        aria-label={`Code câu ${index + 1}`}
                        rows={10}
                        className="min-h-[180px] w-full resize-y bg-transparent p-4 font-mono text-sm leading-6 text-slate-100 outline-none placeholder:text-slate-500"
                        placeholder="# Viết code của bạn ở đây"
                      />
                    </div>

                    {(question.testCases || []).length > 0 && (
                      <div className="mt-3 space-y-2">
                        <p className="text-xs text-[var(--color-muted)]">Testcase mẫu</p>
                        {question.testCases?.map((testCase, testCaseIndex) => (
                          <div key={`${question.id}-testcase-${testCaseIndex}`} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
                            <p className="text-xs text-[var(--color-muted)]">Ví dụ {testCaseIndex + 1}</p>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Input</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.input}</pre>
                              </div>
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Output mong đợi</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.expectedOutput}</pre>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void runQuestionCode(question)}
                        disabled={disabled || runState.loading || !codeValue.trim()}
                        className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:opacity-50"
                      >
                        {runState.loading
                          ? <RefreshCw size={14} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
                          : <TerminalSquare size={14} strokeWidth={1.5} aria-hidden="true" />}
                        {runState.loading ? 'Đang chạy...' : 'Chạy thử'}
                      </button>
                      {runState.message && (
                        <p role="status" className="text-xs text-[var(--color-secondary)]">{runState.message}</p>
                      )}
                    </div>

                    {runState.results.length > 0 && (
                      <div className="mt-3 space-y-2">
                        {runState.results.map((testCase, testCaseIndex) => (
                          <div key={`${question.id}-run-${testCaseIndex}`} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs text-[var(--color-muted)]">Kết quả test {testCaseIndex + 1}</span>
                              <span className={`text-xs ${testCase.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'}`}>
                                {testCase.passed ? 'Đạt' : 'Chưa đạt'}
                              </span>
                            </div>
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Mong đợi</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.expectedOutput}</pre>
                              </div>
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Thực tế</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testCase.actualOutput ?? ''}</pre>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </fieldset>
          ))}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => void handleSubmit()}
              disabled={disabled}
              className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send size={16} strokeWidth={1.5} aria-hidden="true" />
              {isSubmitting ? 'Đang nộp bài...' : attemptsExhausted ? 'Đã hết lượt làm bài' : 'Nộp bài'}
              {!isSubmitting && !attemptsExhausted && <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
