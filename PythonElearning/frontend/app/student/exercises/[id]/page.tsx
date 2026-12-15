"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  ClipboardCheck,
  Code2,
  Copy,
  FileCode2,
  RefreshCw,
  RotateCcw,
  Save,
  TerminalSquare,
  X,
} from 'lucide-react';

const API_BASE_URL = 'http://localhost:5000/api/student';

type TestCase = {
  input: string;
  expectedOutput: string;
  hidden: boolean;
};

type PracticeQuestion = {
  id: string;
  text: string;
  points: number;
  options: { id: string; text: string }[];
};

type RubricItem = {
  id: number;
  criteria: string;
  maxPoints: number;
};

type TestResultItem = {
  input: string;
  expectedOutput: string;
  actualOutput: string;
  passed: boolean;
  hidden?: boolean;
};

type SubmitResult = {
  score: number;
  maxScore: number;
  feedback: string;
  testResults?: TestResultItem[];
  questionResults?: {
    questionId: string;
    question: string;
    selectedAnswerId: string | null;
    correctAnswerId: string | null;
    earnedPoints: number;
    points: number;
    passed: boolean;
  }[];
  passed?: boolean;
};

type Exercise = {
  id: number;
  title: string;
  subtype?: 'code' | 'multipleChoice' | 'theory';
  questions?: PracticeQuestion[];
  description: string;
  initialCode: string;
  testCases: TestCase[];
  rubric: RubricItem[];
  timeLimitMinutes?: number;
  maxScore?: number;
  lessonTitle?: string;
  courseTitle?: string;
  courseId?: number;
};

type HistoryItem = {
  id: number;
  score: number | null;
  status: string;
  submittedAt: string;
  timeSpentSeconds?: number;
  code?: string;
  feedback?: string;
  instructorFeedback?: string;
};

export default function ExerciseDetailPage() {
  const params = useParams();
  const router = useRouter();
  const exerciseId = (params?.id as string) || '';

  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [code, setCode] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [runOutput, setRunOutput] = useState('');
  const [testResults, setTestResults] = useState<TestResultItem[]>([]);
  const [activeTab, setActiveTab] = useState<'description' | 'code' | 'result'>('description');
  const [timeSpent, setTimeSpent] = useState(0);
  const [showHint, setShowHint] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [expandedHistory, setExpandedHistory] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [submitMessage, setSubmitMessage] = useState('');
  const [copyMessage, setCopyMessage] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [autosaveStatus, setAutosaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const startTimeRef = useRef(0);
  const editorRef = useRef<HTMLTextAreaElement>(null);

  const authFetch = useCallback(async (url: string, options: RequestInit = {}) => {
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      throw new Error('Chưa xác thực');
    }
    return fetch(url, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, ...(options.headers || {}) },
    });
  }, [router]);

  const loadHistory = useCallback(async () => {
    try {
      const response = await authFetch(`${API_BASE_URL}/results?exerciseId=${exerciseId}`);
      const contentType = response.headers.get('content-type') || '';
      if (!response.ok || !contentType.includes('application/json')) return;
      const payload = await response.json();
      if (payload.success && Array.isArray(payload.data?.results)) {
        setHistory(payload.data.results.map((item: {
          attemptId: number;
          score: number | null;
          endTime?: string;
          startTime?: string;
          passed?: boolean | null;
          gradingStatus?: string | null;
          timeSpentSeconds?: number;
          code?: string;
          feedback?: string;
          instructorFeedback?: string;
        }) => ({
          id: item.attemptId,
          score: item.score,
          status: item.gradingStatus || (item.passed === true ? 'Đạt' : item.passed === false ? 'Chưa đạt' : 'Đang chấm'),
          submittedAt: item.endTime || item.startTime || '',
          timeSpentSeconds: item.timeSpentSeconds,
          code: item.code,
          feedback: item.feedback,
          instructorFeedback: item.instructorFeedback,
        })));
      }
    } catch (historyError) {
      console.error('Không thể tải lịch sử nộp bài:', historyError);
    }
  }, [authFetch, exerciseId]);

  useEffect(() => {
    let active = true;

    const fetchExercise = async () => {
      try {
        const response = await authFetch(`${API_BASE_URL}/exercise?id=${exerciseId}`);
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Không thể tải bài tập. Vui lòng thử lại.');
        }
        const payload = await response.json();

        if (!response.ok || !payload.success || !payload.data) {
          throw new Error(payload.message || 'Không thể tải bài tập.');
        }
        if (!active) return;

        const data: Exercise = payload.data;
        setExercise(data);

        const draftKey = `draft_code_${exerciseId}`;
        const submittedKey = `submitted_code_${exerciseId}`;
        const savedDraft = typeof window !== 'undefined' ? localStorage.getItem(draftKey) : null;
        let finalCode = data.initialCode || '';
        if (savedDraft !== null) {
          finalCode = savedDraft || data.initialCode || '';
        } else {
          try {
            const draftResponse = await authFetch(`${API_BASE_URL}/exercise/${exerciseId}/code/save`);
            const draftContentType = draftResponse.headers.get('content-type') || '';
            if (draftContentType.includes('application/json')) {
              const draftPayload = await draftResponse.json();
              if (draftResponse.ok && draftPayload.success && typeof draftPayload.data?.code === 'string') {
                finalCode = draftPayload.data.code || data.initialCode || '';
              }
            }
          } catch (draftError) {
            console.error('Không thể tải bài làm nháp:', draftError);
          }
        }
        setCode(finalCode);
        if (data.subtype === 'multipleChoice') {
          const submittedAnswersRaw = localStorage.getItem(submittedKey);
          if (submittedAnswersRaw) {
            try {
              const submittedAnswers = JSON.parse(submittedAnswersRaw);
              if (submittedAnswers && typeof submittedAnswers === 'object') {
                setAnswers(submittedAnswers);
              }
            } catch {
              localStorage.removeItem(submittedKey);
            }
          }
        }
        setSubmitted(data.subtype === 'multipleChoice'
          ? localStorage.getItem(submittedKey) !== null
          : localStorage.getItem(submittedKey) === finalCode);

        startTimeRef.current = Date.now();
        setTimeSpent(0);
        void loadHistory();

      } catch (fetchError) {
        console.error('Lỗi tải bài tập:', fetchError);
        if (active) setPageError(fetchError instanceof Error ? fetchError.message : 'Không thể tải bài tập.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchExercise();
    return () => {
      active = false;
    };
  }, [authFetch, exerciseId, loadHistory]);

  useEffect(() => {
    if (!exercise || loading || result) return;
    let active = true;
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(`draft_code_${exerciseId}`, code);
      } catch {
        if (active) setAutosaveStatus('idle');
        return;
      }
      void authFetch(`${API_BASE_URL}/exercise/${exerciseId}/code/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error('Không thể lưu bài làm nháp.');
          return response.json();
        })
        .then((payload) => {
          if (active) setAutosaveStatus(payload?.success === false ? 'idle' : 'saved');
        })
        .catch((saveError) => {
          console.error('Không thể lưu bài làm nháp:', saveError);
          if (active) setAutosaveStatus('idle');
        });
    }, 700);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [authFetch, code, exercise, exerciseId, loading, result]);

  useEffect(() => {
    if (!exercise) return;
    const interval = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      setTimeSpent(elapsed);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [exercise]);

  const runCode = async () => {
    if (!exercise || !code.trim()) return;
    setIsRunning(true);
    setRunOutput('');
    setTestResults([]);
    setActiveTab('result');

    try {
      const response = await authFetch(`${API_BASE_URL}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, testCases: exercise.testCases || [] }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        setRunOutput(payload.message || 'Không thể chạy code. Vui lòng thử lại.');
        return;
      }

      const nextResults = Array.isArray(payload.results)
        ? payload.results.map((item: Record<string, unknown>) => ({
            input: typeof item.input === 'string' ? item.input : '',
            expectedOutput: typeof item.expectedOutput === 'string' ? item.expectedOutput : (typeof item.expected === 'string' ? item.expected : ''),
            actualOutput: typeof item.actualOutput === 'string' ? item.actualOutput : (typeof item.actual === 'string' ? item.actual : ''),
            passed: item.passed === true,
            hidden: item.hidden === true,
          }))
        : [];
      setTestResults(nextResults);
      const passCount = nextResults.filter((item: TestResultItem) => item.passed).length;
      setRunOutput(`Đã chạy ${nextResults.length} test case. Đạt ${passCount}/${nextResults.length}.`);
    } catch (runError) {
      console.error('Lỗi chạy code:', runError);
      setRunOutput(runError instanceof Error ? runError.message : 'Không thể chạy code. Vui lòng thử lại.');
    } finally {
      setIsRunning(false);
    }
  };

  const submitQuiz = async () => {
    if (!exercise || isSubmitting) return;

    setIsSubmitting(true);
    setSubmitMessage('');

    try {
      if (!exercise.courseId) {
        setSubmitMessage('Không thể nộp bài vì thiếu thông tin khóa học.');
        return;
      }
      const isMultipleChoice = exercise.subtype === 'multipleChoice';
      const response = await authFetch(`${API_BASE_URL}/submit-exercise`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: Number(exerciseId),
          courseId: exercise.courseId,
          code: isMultipleChoice ? '' : code,
          timeSpentSeconds: Math.max(1, Math.floor((Date.now() - startTimeRef.current) / 1000)),
          answers: isMultipleChoice
            ? (exercise.questions || []).map((question) => ({
                questionId: question.id,
                value: answers[question.id] ?? null,
              }))
            : undefined,
        }),
      });
      const payload = await response.json();

      if (!response.ok || !payload.success) {
        setSubmitMessage(payload.message || 'Không thể nộp bài. Vui lòng thử lại.');
        return;
      }

      setResult(payload.data || { score: 0, maxScore: exercise.maxScore || 10, passed: false });
      setTestResults(payload.data?.testResults || []);
      setActiveTab('result');
      setConfirmSubmit(false);
      setSubmitted(true);
      localStorage.setItem(
        `submitted_code_${exerciseId}`,
        isMultipleChoice ? JSON.stringify(answers) : code
      );
      localStorage.removeItem(`draft_code_${exerciseId}`);
      void authFetch(`${API_BASE_URL}/exercise/${exerciseId}/code/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: '' }),
      }).catch((saveError) => console.error('Không thể xóa bài làm nháp:', saveError));
      setSubmitMessage(payload.message || 'Nộp bài thành công');
      void loadHistory();
    } catch (submitError) {
      console.error('Lỗi nộp bài:', submitError);
      setSubmitMessage(submitError instanceof Error
        ? submitError.message
        : 'Không thể nộp bài. Vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyCode = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopyMessage('Code đã được copy');
    } catch {
      setCopyMessage('Không thể copy code trong trình duyệt này');
    }
  };

  const saveDraft = async () => {
    setAutosaveStatus('saving');
    localStorage.setItem(`draft_code_${exerciseId}`, code);
    try {
      const response = await authFetch(`${API_BASE_URL}/exercise/${exerciseId}/code/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const payload = await response.json();
      setAutosaveStatus(payload.success === false ? 'idle' : 'saved');
      setSaveMessage(payload.message || 'Đã lưu bài làm nháp');
    } catch (saveError) {
      console.error('Không thể lưu bài làm nháp:', saveError);
      setAutosaveStatus('saved');
      setSaveMessage('Đã lưu bài làm nháp trên thiết bị này');
    }
  };

  const resetCode = () => {
    if (!exercise) return;
    setCode(exercise.initialCode || '');
    setSubmitted(false);
    localStorage.removeItem(`submitted_code_${exerciseId}`);
    setAutosaveStatus('saving');
    setCopyMessage('');
    setSaveMessage('');
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải bài tập
        </span>
      </div>
    );
  }

  if (pageError || !exercise) {
    return (
      <div className="mx-auto max-w-3xl rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <CircleAlert size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
        <h1 className="text-lg font-medium text-[var(--color-ink)]">Không thể tải bài tập</h1>
        <p className="mt-2 text-sm text-[var(--color-secondary)]">{pageError || 'Bài tập không tồn tại hoặc đã bị xóa.'}</p>
        <button
          type="button"
          onClick={() => router.push('/student/exercises')}
          className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          Danh sách bài tập
        </button>
      </div>
    );
  }

  const subtype = exercise.subtype || 'code';
  const practiceQuestions = exercise.questions || [];
  const allMultipleChoiceAnswered = practiceQuestions.length > 0 && practiceQuestions.every((question) => Boolean(answers[question.id]));
  const canSubmitPractice = subtype === 'multipleChoice'
    ? allMultipleChoiceAnswered
    : subtype === 'code'
      ? Boolean(code.trim())
      : false;
  const scorePercent = result && (result.maxScore ?? 0) > 0 ? Math.round((Number(result.score) / Number(result.maxScore)) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1500px] pb-12">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => router.push('/student/exercises')}
            className="mb-3 inline-flex items-center gap-2 text-sm text-[var(--color-secondary)] transition-colors hover:text-[var(--color-ink)]"
          >
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            Danh sách bài tập
          </button>
          <p className="text-xs text-[var(--color-muted)]">{exercise.lessonTitle || exercise.courseTitle || 'Bài tập Python'}</p>
          <h1 className="mt-1 text-xl font-medium text-[var(--color-ink)] sm:text-2xl">{exercise.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-secondary)]">
          {(isSubmitting || autosaveStatus === 'saving' || result || autosaveStatus === 'saved') && (
            <span role="status" className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5">
              {isSubmitting || autosaveStatus === 'saving' ? 'Đang lưu...' : 'Đã lưu'}
            </span>
          )}
          <span className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 tabular-nums">{timeSpent} giây</span>
          {typeof exercise.maxScore === 'number' && (
            <span className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 tabular-nums">{exercise.maxScore} điểm</span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--color-line)] bg-[var(--color-surface-hover)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap gap-1">
              {([
                ['description', 'Đề bài', FileCode2],
                ...(subtype === 'code' ? [['code', 'Code', Code2] as const] : []),
                ...(subtype !== 'theory' ? [['result', 'Kết quả', TerminalSquare] as const] : []),
              ] as const).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-2 rounded-[var(--radius-control)] px-3 py-2 text-sm transition-colors ${
                    activeTab === key
                      ? 'bg-[var(--color-surface)] text-[var(--color-accent)]'
                      : 'text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                  {label}
                </button>
              ))}
            </div>
            {subtype === 'code' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={resetCode}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
                >
                  <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />
                  Đặt lại code
                </button>
                <button
                  type="button"
                  onClick={() => void copyCode()}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
                >
                  <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
                  Copy
                </button>
              </div>
            )}
          </div>

          {copyMessage && (
            <p role="status" className="border-b border-[var(--color-line)] bg-[var(--color-accent-soft)] px-4 py-2 text-xs text-[var(--color-accent)]">{copyMessage}</p>
          )}

          {activeTab === 'description' && (
            <div className="p-5 sm:p-6">
              <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5">
                <p className="mb-2 text-xs text-[var(--color-muted)]">Yêu cầu bài tập</p>
                <p className="whitespace-pre-wrap text-sm leading-7 text-[var(--color-ink)]">{exercise.description}</p>
                {subtype === 'theory' && (
                  <p className="mt-3 rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] p-3 text-xs text-[var(--color-accent)]">
                    Đây là bài lý thuyết chỉ để đọc, không cần nộp bài.
                  </p>
                )}
              </div>

              {subtype === 'multipleChoice' && (
                <div className="mt-5 flex flex-col gap-3">
                  {(exercise.questions || []).map((question, questionIndex) => (
                    <fieldset key={question.id} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
                      <legend className="sr-only">Câu hỏi {questionIndex + 1}</legend>
                      <p className="text-sm leading-6 text-[var(--color-ink)]">
                        Câu {questionIndex + 1}. {question.text}
                      </p>
                      <p className="mt-1 text-xs text-[var(--color-muted)]">{question.points} điểm</p>
                      <div className="mt-3 space-y-2">
                        {question.options.map((option) => (
                          <label
                            key={option.id}
                            className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] p-3 text-sm text-[var(--color-secondary)] transition-colors hover:border-[var(--color-accent-line)] has-[:checked]:border-[var(--color-accent)] has-[:checked]:bg-[var(--color-accent-soft)]"
                          >
                            <input
                              type="radio"
                              name={`practice-question-${question.id}`}
                              value={option.id}
                              checked={answers[question.id] === option.id}
                              onChange={() => {
                                setAnswers((current) => ({ ...current, [question.id]: option.id }));
                                setSubmitted(false);
                                localStorage.removeItem(`submitted_code_${exerciseId}`);
                              }}
                              className="mt-0.5 accent-[var(--color-accent)]"
                            />
                            <span>{option.text}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
              )}

              {subtype === 'code' && (exercise.testCases || []).length > 0 && (
                <div className="mt-5">
                  <h2 className="text-sm font-medium text-[var(--color-ink)]">Test cases mẫu</h2>
                  <div className="mt-3 flex flex-col gap-2">
                    {(exercise.testCases || []).filter((testCase) => !testCase.hidden).map((testCase, index) => (
                      <div key={index} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
                        <p className="text-xs text-[var(--color-muted)]">Ví dụ {index + 1}</p>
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
                </div>
              )}

              {(exercise.rubric || []).length > 0 && (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => setShowHint((previous) => !previous)}
                    className="inline-flex items-center gap-2 text-sm text-[var(--color-secondary)] transition-colors hover:text-[var(--color-ink)]"
                  >
                    {showHint ? 'Ẩn tiêu chí chấm điểm' : 'Xem tiêu chí chấm điểm'}
                    {showHint ? <ChevronUp size={16} strokeWidth={1.5} aria-hidden="true" /> : <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />}
                  </button>
                  {showHint && (
                    <div className="mt-3 flex flex-col gap-2">
                      {(exercise.rubric || []).map((item) => (
                        <div key={item.id} className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-sm">
                          <span className="text-[var(--color-secondary)]">{item.criteria}</span>
                          <span className="shrink-0 tabular-nums text-[var(--color-ink)]">{item.maxPoints} điểm</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'code' && subtype === 'code' && (
            <div className="p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-muted)]">
                <span className="inline-flex items-center gap-2">
                  <Code2 size={16} strokeWidth={1.5} aria-hidden="true" />
                  main.py
                </span>
                <span className="tabular-nums">{code.length} ký tự</span>
              </div>
              <div className="overflow-hidden rounded-[var(--radius-control)] border border-[#334155] bg-[#0f172a]">
                <div className="flex items-center gap-2 border-b border-[#334155] bg-[#1e293b] px-4 py-2.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#f59e0b]" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]" aria-hidden="true" />
                  <span className="ml-2 font-mono text-xs text-slate-300">solution.py · Python 3</span>
                </div>
                <textarea
                  ref={editorRef}
                  value={code}
                  onChange={(event) => {
                    setCode(event.target.value);
                    setSubmitted(false);
                    localStorage.removeItem(`submitted_code_${exerciseId}`);
                    setAutosaveStatus('saving');
                    setCopyMessage('');
                  }}
                  spellCheck={false}
                  aria-label="Code Python"
                  className="min-h-[420px] w-full resize-y bg-transparent p-4 font-mono text-sm leading-6 text-slate-100 outline-none placeholder:text-slate-500"
                  placeholder="# Viết code của bạn ở đây"
                />
              </div>
              {saveMessage && (
                <p role="status" className="mt-3 text-xs text-[var(--color-secondary)]">{saveMessage}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => void runCode()}
                  disabled={isRunning || !code.trim()}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:opacity-50"
                >
                  {isRunning ? <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" /> : <TerminalSquare size={16} strokeWidth={1.5} aria-hidden="true" />}
                  Chạy thử
                </button>
                <button
                  type="button"
                  onClick={() => void saveDraft()}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
                >
                  <Save size={16} strokeWidth={1.5} aria-hidden="true" />
                  Lưu nháp
                </button>
              </div>
            </div>
          )}

          {activeTab === 'result' && (
            <div className="p-5 sm:p-6">
              {result ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5">
                    <div>
                      <p className="text-xs text-[var(--color-muted)]">Kết quả chấm điểm</p>
                      <p className="mt-2 text-3xl font-medium tabular-nums text-[var(--color-ink)]">{result.score}/{result.maxScore}</p>
                      <p className="mt-1 text-xs tabular-nums text-[var(--color-secondary)]">{scorePercent}%</p>
                    </div>
                    <span className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${
                      result.passed || scorePercent >= 50
                        ? 'border-[var(--color-success-line)] bg-[var(--color-success-soft)] text-[var(--color-success)]'
                        : 'border-[var(--color-danger-line)] bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                    }`}>
                      {result.passed || scorePercent >= 50 ? <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" /> : <X size={16} strokeWidth={1.5} aria-hidden="true" />}
                      {result.passed || scorePercent >= 50 ? 'Đạt' : 'Chưa đạt'}
                    </span>
                  </div>
                  {submitMessage && (
                    <p role="status" className="mt-3 text-sm text-[var(--color-secondary)]">{submitMessage}</p>
                  )}
                  <p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-[var(--color-secondary)]">{result.feedback}</p>

                  {(result.questionResults || []).length > 0 && (
                    <div className="mt-5 flex flex-col gap-2">
                      {result.questionResults?.map((questionResult, index) => (
                        <div key={questionResult.questionId || index} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-[var(--color-ink)]">Câu {index + 1}. {questionResult.question}</p>
                            <span className={`inline-flex items-center gap-2 text-xs ${
                              questionResult.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
                            }`}>
                              {questionResult.passed ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <X size={16} strokeWidth={1.5} aria-hidden="true" />}
                              {questionResult.earnedPoints}/{questionResult.points} điểm
                            </span>
                          </div>
                          {!questionResult.passed && questionResult.correctAnswerId && (
                            <p className="mt-2 text-xs text-[var(--color-muted)]">Đáp án đúng đã được lưu trong hệ thống.</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {testResults.length > 0 && (
                    <div className="mt-5 flex flex-col gap-2">
                      {testResults.map((testResult, index) => (
                        <div key={index} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="text-sm text-[var(--color-ink)]">Test {index + 1}{testResult.hidden ? ' · Ẩn' : ''}</p>
                            <span className={`inline-flex items-center gap-2 text-xs ${
                              testResult.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
                            }`}>
                              {testResult.passed ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <X size={16} strokeWidth={1.5} aria-hidden="true" />}
                              {testResult.passed ? 'Đạt' : 'Chưa đạt'}
                            </span>
                          </div>
                          {!testResult.passed && (
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Mong đợi</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testResult.expectedOutput}</pre>
                              </div>
                              <div className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-2.5">
                                <p className="text-xs text-[var(--color-muted)]">Thực tế</p>
                                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-5 text-[var(--color-secondary)]">{testResult.actualOutput}</pre>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-4">
                    <div className="mb-3 flex items-center gap-2 border-b border-[var(--color-line)] pb-2 text-xs text-[var(--color-muted)]">
                      <TerminalSquare size={16} strokeWidth={1.5} aria-hidden="true" />
                      Đầu ra chạy thử
                    </div>
                    <pre className="min-h-32 overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-6 text-[var(--color-secondary)]">
                      {runOutput || '>>> Chưa có đầu ra. Chạy thử code để xem kết quả.'}
                    </pre>
                  </div>

                  {testResults.length > 0 && (
                    <div className="mt-4 flex flex-col gap-2">
                      {testResults.map((testResult, index) => (
                        <div key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3">
                          <span className="text-sm text-[var(--color-ink)]">Test {index + 1}</span>
                          <span className={`inline-flex items-center gap-2 text-xs ${
                            testResult.passed ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
                          }`}>
                            {testResult.passed ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <X size={16} strokeWidth={1.5} aria-hidden="true" />}
                            {testResult.passed ? 'Đạt' : 'Chưa đạt'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-5">
          {subtype !== 'theory' && (
            <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
              <h2 className="text-sm font-medium text-[var(--color-ink)]">Nộp bài</h2>
              <p className="mt-2 text-xs leading-6 text-[var(--color-secondary)]">
                {subtype === 'multipleChoice'
                  ? 'Bài làm sẽ được chấm ngay khi nộp. Bạn có thể xem lại kết quả và lịch sử nộp bài trong trang này.'
                  : 'Bài làm sẽ được chấm bằng toàn bộ test cases. Bạn có thể xem lại kết quả và lịch sử nộp bài trong trang này.'}
              </p>

              {submitMessage && activeTab !== 'result' && (
                <p role="status" className="mt-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-xs text-[var(--color-secondary)]">{submitMessage}</p>
              )}

              {submitted ? (
                <p role="status" className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-xs leading-6 text-[var(--color-secondary)]">
                  Bài này đã nộp. {subtype === 'code' ? 'Sửa code hoặc bấm “Khôi phục code gốc”' : 'Chọn lại đáp án'} để nộp lại.
                </p>
              ) : confirmSubmit ? (
                <div role="status" className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] p-3">
                  <p className="text-sm text-[var(--color-ink)]">Bạn có chắc muốn nộp bài?</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void submitQuiz()}
                      className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
                    >
                      <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                      Xác nhận nộp bài
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSubmit(false)}
                      className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
                    >
                      <X size={16} strokeWidth={1.5} aria-hidden="true" />
                      Hủy
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmSubmit(true)}
                  disabled={isSubmitting || !canSubmitPractice}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-50"
                >
                  <ClipboardCheck size={16} strokeWidth={1.5} aria-hidden="true" />
                  {isSubmitting ? 'Đang nộp bài' : 'Nộp bài chấm điểm'}
                </button>
              )}
            </section>
          )}

          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
            <h2 className="text-sm font-medium text-[var(--color-ink)]">Lịch sử nộp bài</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-xs leading-6 text-[var(--color-secondary)]">Bạn chưa nộp bài tập này.</p>
            ) : (
              <div className="mt-3 flex flex-col gap-2">
                {history.map((item) => (
                  <div key={item.id} className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3">
                    <button
                      type="button"
                      onClick={() => setExpandedHistory(expandedHistory === item.id ? null : item.id)}
                      className="flex w-full items-center justify-between gap-3 text-left text-xs"
                    >
                      <span className="text-[var(--color-secondary)]">{new Date(item.submittedAt).toLocaleString('vi-VN')}</span>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums text-[var(--color-ink)]">{item.score === null ? item.status : `${item.score} điểm`}</span>
                        {expandedHistory === item.id
                          ? <ChevronUp size={16} strokeWidth={1.5} aria-hidden="true" />
                          : <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />}
                      </span>
                    </button>
                    {expandedHistory === item.id && (
                      <div className="mt-3 border-t border-[var(--color-line)] pt-3">
                        {typeof item.timeSpentSeconds === 'number' && (
                          <p className="text-xs tabular-nums text-[var(--color-secondary)]">Thời gian làm bài: {item.timeSpentSeconds} giây</p>
                        )}
                        {item.feedback && (
                          <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[var(--color-secondary)]">{item.feedback}</p>
                        )}
                        {item.instructorFeedback && (
                          <p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-[var(--color-secondary)]">
                            Giảng viên ghi chú: {item.instructorFeedback}
                          </p>
                        )}
                        {item.code && (
                          <pre className="mt-3 max-h-48 overflow-auto rounded-[var(--radius-control)] bg-[var(--color-page)] p-3 font-mono text-xs leading-5 text-[var(--color-secondary)]">{item.code}</pre>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
