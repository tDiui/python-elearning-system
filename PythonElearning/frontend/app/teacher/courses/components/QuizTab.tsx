"use client";

import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import QuestionBankPanel, { type BankQuestion } from './QuestionBankPanel';

// ==========================================
// 1. KHAI BÁO TYPE CHO TYPESCRIPT
// ==========================================
type QuestionType = 'multipleChoice' | 'trueFalse' | 'fillIn' | 'essay' | 'code';

interface Option {
  id: string;
  text: string;
  isCorrect: boolean;
}

interface TestCase {
  input: string;
  expected: string;
  hidden: boolean;
}

interface Question {
  id: string;
  type: QuestionType;
  text: string;
  points: number;
  options?: Option[]; // Dùng cho Trắc nghiệm
  correctAnswer?: boolean | string; // Dùng cho Đúng/Sai hoặc Điền vào
  starterCode?: string;
  testCases?: TestCase[];
}

interface QuizConfig {
  questionCount: number;
  passScore: number;
  maxAttempts: number;
  openAt: string | null;
  closeAt: string | null;
  gradingMode: 'auto' | 'manual';
  types: { multipleChoice: number; trueFalse: number; fillIn: number; essay: number; code: number; };
  tags: string[];
  questions: Question[]; // Mảng chứa chi tiết các câu hỏi
}

interface Quiz {
  id: number;
  title: string;
  chapter: string;
  timeLimit: number;
  status: string;
  config: QuizConfig;
  studentCount: number;
  attemptCount: number;
  averageScore: number;
  passRate: number;
}

interface QuizAttemptSummary {
  id: number;
  studentName: string;
  studentEmail: string;
  studentId: string | null;
  startedAt: string;
  submittedAt: string | null;
  totalScore: number;
  maxScore: number;
  gradingStatus: string;
  questionCount: number;
}

interface QuizAttemptDetail extends Omit<QuizAttemptSummary, 'id'> {
  attemptId: number;
  quizTitle: string;
  instructorFeedback: string;
  questions: Array<{
    question: string;
    type: string;
    points: number;
    scoreEarned: number;
    isCorrect: boolean;
    selectedAnswer: string | boolean | null;
    correctAnswers: string[];
    options: Array<{ content: string; isCorrect: boolean; isSelected: boolean }>;
    explanation: string | null;
    codeSubmitted?: string;
  }>;
}

interface QuizTabProps {
  courseId: number;
  onAddQuiz: () => void;
}

export default function QuizTab({ courseId, onAddQuiz }: QuizTabProps) {
  // ==========================================
  // 2. STATE QUẢN LÝ DỮ LIỆU
  // ==========================================
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [attemptsQuiz, setAttemptsQuiz] = useState<Quiz | null>(null);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttemptSummary[]>([]);
  const [activeAttempt, setActiveAttempt] = useState<QuizAttemptDetail | null>(null);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsError, setAttemptsError] = useState('');
  const [questionBankMode, setQuestionBankMode] = useState<'manage' | 'select' | null>(null);
  const [quizEditorError, setQuizEditorError] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  const fetchQuizzes = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const query = courseId > 0 ? `?courseId=${courseId}` : '';
      const res = await fetch(`http://localhost:5000/api/teacher/quizzes${query}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setQuizzes(data.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  }, [courseId]);
// Hàm xử lý xóa Quiz
  const handleDeleteQuiz = async (id: number, title: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa bài kiểm tra "${title}" không?`)) return;
    
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:5000/api/teacher/exercise/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const data = await res.json();
      if (data.success) {
        setQuizzes(prev => prev.filter(q => q.id !== id)); // Xóa khỏi giao diện
      } else {
        alert(data.message || "Lỗi khi xóa!");
      }
    } catch (err) { console.error(err); }
  };
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void fetchQuizzes(); }, [fetchQuizzes]);

  // Hàm gọi API cập nhật Quiz (Cả trạng thái, thời gian, và nội dung câu hỏi)
  const handleUpdateQuiz = async (
    field: keyof Quiz | 'config',
    value: string | number | QuizConfig
  ) => {
    if (!activeQuiz) return false;
    
    // Tạo bản sao của Quiz hiện tại với dữ liệu mới
    const updatedQuiz = { ...activeQuiz, [field]: value };
    
    try {
      const token = localStorage.getItem('token');
      // Ở backend, để update Quiz, ta tận dụng lại API update Exercise (vì chung bảng)
      // Nhưng đối với config, ta cần chuỗi hóa JSON
      const payload: Record<string, unknown> = {};
      
      if (field === 'config') {
        payload.QuizConfig = JSON.stringify(value);
      } else if (field === 'status') {
         payload.status = value;
      } else if (field === 'timeLimit') {
         payload.timeLimit = value;
      } else if (field === 'title') {
         payload.title = value;
      }

      const response = await fetch(`http://localhost:5000/api/teacher/exercise/${activeQuiz.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload)
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Không thể cập nhật bài kiểm tra.');
      }
      
      setActiveQuiz(updatedQuiz);
      setQuizEditorError('');
      void fetchQuizzes();
      return true;
    } catch (error) {
      console.error('Lỗi cập nhật Quiz', error);
      setQuizEditorError(error instanceof Error ? error.message : 'Không thể cập nhật bài kiểm tra.');
      return false;
    }
  };

  const handleUseBankQuestion = async (bankQuestion: BankQuestion) => {
    if (!activeQuiz) return;
    const newQuestion: Question = {
      ...bankQuestion,
      id: `${bankQuestion.id}-${Date.now()}`,
      options: bankQuestion.options?.map((option) => ({ ...option }))
    };
    const newConfig: QuizConfig = {
      ...activeQuiz.config,
      openAt: activeQuiz.config.openAt ?? null,
      closeAt: activeQuiz.config.closeAt ?? null,
      gradingMode: activeQuiz.config.gradingMode ?? 'auto',
      types: {
        multipleChoice: activeQuiz.config.types?.multipleChoice ?? 0,
        trueFalse: activeQuiz.config.types?.trueFalse ?? 0,
        fillIn: activeQuiz.config.types?.fillIn ?? 0,
        essay: activeQuiz.config.types?.essay ?? 0,
        code: activeQuiz.config.types?.code ?? 0
      },
      questions: [...(activeQuiz.config.questions || []), newQuestion]
    };
    newConfig.types[newQuestion.type] += 1;
    newConfig.questionCount = newConfig.questions.length;
    if (await handleUpdateQuiz('config', newConfig)) setQuestionBankMode(null);
  };

  const handleShowAttempts = async (quiz: Quiz) => {
    setAttemptsQuiz(quiz);
    setActiveAttempt(null);
    setQuizAttempts([]);
    setAttemptsError('');
    setAttemptsLoading(true);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:5000/api/teacher/quiz/${quiz.id}/attempts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể tải danh sách lượt làm.');
      }
      setQuizAttempts(payload.data);
    } catch (error) {
      console.error('Lỗi tải lượt làm quiz:', error);
      setAttemptsError(error instanceof Error ? error.message : 'Không thể tải danh sách lượt làm.');
    } finally {
      setAttemptsLoading(false);
    }
  };

  const handleShowAttemptDetail = async (attemptId: number) => {
    if (!attemptsQuiz) return;
    setAttemptsLoading(true);
    setAttemptsError('');
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(
        `http://localhost:5000/api/teacher/quiz/${attemptsQuiz.id}/attempts/${attemptId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể tải chi tiết lượt làm.');
      }
      setActiveAttempt(payload.data);
      setNoteSaved(false);
    } catch (error) {
      console.error('Lỗi tải chi tiết lượt làm quiz:', error);
      setAttemptsError(error instanceof Error ? error.message : 'Không thể tải chi tiết lượt làm.');
    } finally {
      setAttemptsLoading(false);
    }
  };

  const handleSaveNote = async () => {
    if (!activeAttempt) return;
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:5000/api/teacher/attempt/${activeAttempt.attemptId}/note`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ note: activeAttempt.instructorFeedback })
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể lưu ghi chú.');
      }
      setActiveAttempt({ ...activeAttempt, instructorFeedback: activeAttempt.instructorFeedback });
      setNoteSaved(true);
    } catch (error) {
      console.error('Lỗi lưu ghi chú attempt:', error);
      setAttemptsError(error instanceof Error ? error.message : 'Không thể lưu ghi chú.');
    }
  };

  // Hàm thêm câu hỏi mới
  const addQuestion = (type: QuestionType) => {
    if (!activeQuiz) return;
    
    const newQuestion: Question = {
      id: Date.now().toString(),
      type: type,
      text: '',
      points: 1,
    };

    if (type === 'multipleChoice') {
      newQuestion.options = [
        { id: '1', text: '', isCorrect: true },
        { id: '2', text: '', isCorrect: false },
        { id: '3', text: '', isCorrect: false },
        { id: '4', text: '', isCorrect: false },
      ];
    } else if (type === 'trueFalse') {
      newQuestion.correctAnswer = true;
    } else if (type === 'fillIn') {
      newQuestion.correctAnswer = '';
    } else if (type === 'code') {
      newQuestion.starterCode = '# Viết code của bạn ở đây\n';
      newQuestion.testCases = [{ input: '', expected: '', hidden: false }];
    }

    const newConfig = {
      ...activeQuiz.config,
      types: {
        multipleChoice: activeQuiz.config.types?.multipleChoice ?? 0,
        trueFalse: activeQuiz.config.types?.trueFalse ?? 0,
        fillIn: activeQuiz.config.types?.fillIn ?? 0,
        essay: activeQuiz.config.types?.essay ?? 0,
        code: activeQuiz.config.types?.code ?? 0
      }
    };
    
    // Đảm bảo mảng questions luôn tồn tại trước khi push
    if (!newConfig.questions) {
      newConfig.questions = [];
    }
    
    newConfig.questions.push(newQuestion);
    
    // Cập nhật lại số lượng loại câu hỏi
    newConfig.types[type]++;
    newConfig.questionCount++;

    handleUpdateQuiz('config', newConfig);
  };

  // Hàm cập nhật nội dung một câu hỏi cụ thể
  const updateQuestion = (qIndex: number, field: keyof Question, value: Question[keyof Question]) => {
    if (!activeQuiz) return;
    const newConfig = { ...activeQuiz.config };
    newConfig.questions[qIndex] = { ...newConfig.questions[qIndex], [field]: value };
    handleUpdateQuiz('config', newConfig);
  };

  const updateTestCase = (qIndex: number, tcIndex: number, key: keyof TestCase, value: string | boolean) => {
    if (!activeQuiz) return;
    const question = activeQuiz.config.questions[qIndex];
    const newTestCases = [...(question.testCases || [])];
    newTestCases[tcIndex] = { ...newTestCases[tcIndex], [key]: value } as TestCase;
    updateQuestion(qIndex, 'testCases', newTestCases);
  };

  // Xóa câu hỏi
  const deleteQuestion = (qIndex: number) => {
    if (!activeQuiz) return;
    const newConfig = {
      ...activeQuiz.config,
      types: {
        multipleChoice: activeQuiz.config.types?.multipleChoice ?? 0,
        trueFalse: activeQuiz.config.types?.trueFalse ?? 0,
        fillIn: activeQuiz.config.types?.fillIn ?? 0,
        essay: activeQuiz.config.types?.essay ?? 0,
        code: activeQuiz.config.types?.code ?? 0
      }
    };
    const deletedType = newConfig.questions[qIndex].type;
    
    newConfig.questions.splice(qIndex, 1);
    newConfig.types[deletedType]--;
    newConfig.questionCount--;

    handleUpdateQuiz('config', newConfig);
  };

  if (loading) return <div className="text-center py-10">Đang tải danh sách bài kiểm tra...</div>;

  if (questionBankMode === 'manage' && !activeQuiz) {
    return (
      <QuestionBankPanel
        courseId={courseId}
        mode="manage"
        onClose={() => setQuestionBankMode(null)}
      />
    );
  }

  if (questionBankMode === 'select' && activeQuiz) {
    return (
      <div>
        {quizEditorError && <p role="alert" className="mb-4 rounded-[var(--radius-control)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]">{quizEditorError}</p>}
        <QuestionBankPanel
          courseId={courseId}
          mode="select"
          onClose={() => setQuestionBankMode(null)}
          onSelectQuestion={(question) => void handleUseBankQuestion(question)}
        />
      </div>
    );
  }

  if (attemptsQuiz) {
    if (activeAttempt) {
      return (
        <div className="mx-auto max-w-5xl pb-12">
          <button
            type="button"
            onClick={() => { setActiveAttempt(null); setAttemptsError(''); setNoteSaved(false); }}
            className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
          >
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> Quay lại danh sách lượt làm
          </button>
          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 ">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-line)] pb-5">
              <div>
                <h1 className="text-2xl font-medium text-[var(--color-ink)]">{activeAttempt.quizTitle}</h1>
                <p className="mt-1 text-sm text-[var(--color-secondary)]">
                  {activeAttempt.studentName} · {activeAttempt.studentEmail}
                  {activeAttempt.studentId ? ` · MSSV ${activeAttempt.studentId}` : ''}
                </p>
                <p className="mt-1 text-xs text-[var(--color-muted)]">
                  Nộp bài: {activeAttempt.submittedAt ? new Date(activeAttempt.submittedAt).toLocaleString('vi-VN') : 'Chưa nộp'}
                  {' · '}Trạng thái: {activeAttempt.gradingStatus}
                </p>
              </div>
              <p className="rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] px-4 py-2 text-sm font-medium text-[var(--color-accent)]">
                Điểm: {activeAttempt.totalScore}/{activeAttempt.maxScore}
              </p>
            </div>

            {activeAttempt.instructorFeedback && (
              <div className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-page)] p-4 text-sm text-[var(--color-ink)]">
                <strong>Nhận xét giảng viên:</strong> {activeAttempt.instructorFeedback}
              </div>
            )}

            <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
              <label className="block text-xs font-medium text-[var(--color-secondary)]">Ghi chú giảng viên</label>
              <textarea
                value={activeAttempt.instructorFeedback}
                onChange={(e) => { setActiveAttempt({ ...activeAttempt, instructorFeedback: e.target.value }); setNoteSaved(false); }}
                rows={3}
                className="mt-2 w-full resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]"
                placeholder="Nhập ghi chú cho sinh viên..."
              />
              <div className="mt-2 flex items-center gap-3">
                <button type="button" onClick={() => void handleSaveNote()} className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--color-accent-hover)]">
                  Lưu ghi chú
                </button>
                {noteSaved && <span className="text-xs text-[var(--color-success)]">Đã lưu ghi chú.</span>}
              </div>
            </div>

            <div className="mt-6 space-y-4">
              {activeAttempt.questions.map((question, index) => (
                <article key={`${activeAttempt.attemptId}-${index}`} className="rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <h2 className="font-medium text-[var(--color-ink)]">{index + 1}. {question.question}</h2>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                      question.isCorrect ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'
                    }`}>
                      {question.isCorrect ? 'Đúng' : question.type === 'essay' && activeAttempt.gradingStatus !== 'Published' ? 'Chờ chấm' : 'Chưa đúng'}
                      {' · '}{question.scoreEarned}/{question.points} điểm
                    </span>
                  </div>
                  {question.type === 'code' ? (
                    <div className="mt-3">
                      <p className="text-xs font-medium text-[var(--color-muted)]">Code đã nộp</p>
                      <pre className="mt-1 overflow-x-auto rounded-[var(--radius-control)] bg-[#0f172a] p-4 font-mono text-sm text-[#86efac]">
                        {question.codeSubmitted || 'Không có code được nộp'}
                      </pre>
                    </div>
                  ) : (
                    <>
                      <p className="mt-3 text-xs font-medium text-[var(--color-muted)]">Câu trả lời của học viên</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--color-ink)]">
                        {question.selectedAnswer === null || question.selectedAnswer === ''
                          ? 'Không có câu trả lời'
                          : String(question.selectedAnswer)}
                      </p>
                    </>
                  )}
                  {question.options.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {question.options.map((option, optionIndex) => (
                        <li
                          key={`${optionIndex}-${option.content}`}
                          className={`rounded-md px-3 py-2 text-sm ${
                            option.isCorrect
                              ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]'
                              : option.isSelected
                                ? 'bg-[var(--color-surface-hover)] text-[var(--color-muted)]'
                                : 'bg-[var(--color-page)] text-[var(--color-secondary)]'
                          }`}
                        >
                          {option.isSelected ? 'Đã chọn · ' : ''}{option.content}
                          {option.isCorrect ? ' · Đáp án đúng' : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                  {question.correctAnswers.length > 0 && question.options.length === 0 && (
                    <p className="mt-2 text-sm text-[var(--color-ink)]">
                      Đáp án đúng: {question.correctAnswers.join(', ')}
                    </p>
                  )}
                  {question.explanation && (
                    <p className="mt-3 text-sm text-[var(--color-secondary)]">Giải thích: {question.explanation}</p>
                  )}
                </article>
              ))}
            </div>
          </section>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-5xl pb-12">
        <button
          type="button"
          onClick={() => { setAttemptsQuiz(null); setQuizAttempts([]); setAttemptsError(''); }}
          className="mb-5 inline-flex items-center gap-2 text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" /> Quay lại danh sách bài kiểm tra
        </button>
        <div className="mb-5">
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Lượt làm: {attemptsQuiz.title}</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Chọn một lượt làm để xem câu trả lời chi tiết.</p>
        </div>
        {attemptsError && <p role="alert" className="mb-4 rounded-[var(--radius-control)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]">{attemptsError}</p>}
        {attemptsLoading ? (
          <p className="py-8 text-center text-sm text-[var(--color-muted)]">Đang tải...</p>
        ) : quizAttempts.length ? (
          <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)]">
            {quizAttempts.map((attempt) => (
              <button
                type="button"
                key={attempt.id}
                onClick={() => void handleShowAttemptDetail(attempt.id)}
                className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-[var(--color-line)] px-4 py-4 text-left last:border-b-0 hover:bg-[var(--color-accent-soft)]"
              >
                <span>
                  <span className="block font-medium text-[var(--color-ink)]">{attempt.studentName}</span>
                  <span className="mt-1 block text-xs text-[var(--color-muted)]">
                    {attempt.studentEmail} · {attempt.submittedAt
                      ? new Date(attempt.submittedAt).toLocaleString('vi-VN')
                      : 'Chưa nộp'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block font-medium text-[var(--color-ink)]">{attempt.totalScore}/{attempt.maxScore} điểm</span>
                  <span className="mt-1 block text-xs text-[var(--color-muted)]">{attempt.gradingStatus} · {attempt.questionCount} câu</span>
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center text-sm text-[var(--color-muted)]">
            Chưa có lượt làm bài kiểm tra này.
          </p>
        )}
      </div>
    );
  }

  // ==========================================
  // GIAO DIỆN 1: DANH SÁCH BÀI KIỂM TRA (GRID)
  // ==========================================
  if (!activeQuiz) {
    const publishedCount = quizzes.filter(q => q.status === 'Published').length;
    return (
      <div className="max-w-6xl mx-auto pb-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-medium text-[var(--color-ink)] mb-1">Bài kiểm tra</h1>
            <p className="text-sm text-[var(--color-muted)]">{quizzes.length} quiz • {publishedCount} đã publish</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setQuestionBankMode('manage')} className="rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-accent)] hover:bg-[var(--color-accent-soft)]">
              Ngân hàng câu hỏi
            </button>
            <button onClick={onAddQuiz} className="px-5 py-2.5 bg-[var(--color-accent)] text-white rounded-[var(--radius-control)] text-sm font-medium hover:bg-[var(--color-accent-hover)]  flex items-center gap-2">
              + Tạo quiz mới
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {quizzes.map(quiz => (
            <div key={quiz.id} className="bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-card)] p-6   transition-colors relative">
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${quiz.status === 'Published' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)] ring-1 ring-[var(--color-success-line)]' : 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] ring-1 ring-[var(--color-warning-line)]'}`}>
                    {quiz.status === 'Published' ? '✓ Published' : 'Draft'}
                  </span>
                  <span className="text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] px-2.5 py-1 rounded-full">{quiz.chapter.replace('Chapter ', 'Ch ')}</span>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setActiveQuiz(quiz)} title="Sửa bài" aria-label="Sửa bài kiểm tra" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-accent)]">
                    <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                  <button onClick={() => handleDeleteQuiz(quiz.id, quiz.title)} title="Xóa bài" aria-label="Xóa bài kiểm tra" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                    <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>

              </div>

              <h3 className="text-lg font-medium text-[var(--color-ink)] mb-3">{quiz.title}</h3>
              
              <div className="flex flex-wrap gap-2 mb-6 min-h-[28px]">
                {quiz.config.tags.length > 0 ? (
                  quiz.config.tags.map((tag, i) => <span key={i} className="text-[11px] font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] px-2.5 py-1 rounded-md">{tag}</span>)
                ) : (
                  <span className="text-[11px] font-medium text-[var(--color-muted)] italic">Chưa có chủ đề đánh giá</span>
                )}
              </div>

              <div className="grid grid-cols-4 gap-4 mb-6 bg-[var(--color-page)] p-4 rounded-[var(--radius-control)] border border-[var(--color-line)]">
                <div className="text-center">
                  <div className="text-lg font-medium text-[var(--color-ink)]">{quiz.config.questionCount}</div>
                  <div className="text-xs text-[var(--color-muted)] font-medium">Câu hỏi</div>
                </div>
                <div className="text-center border-l border-[var(--color-line)]">
                  <div className="text-lg font-medium text-[var(--color-ink)]">{quiz.timeLimit}p</div>
                  <div className="text-xs text-[var(--color-muted)] font-medium">Thời gian</div>
                </div>
                <div className="text-center border-l border-[var(--color-line)]">
                  <div className="text-lg font-medium text-[var(--color-ink)]">{quiz.config.passScore}%</div>
                  <div className="text-xs text-[var(--color-muted)] font-medium">Pass score</div>
                </div>
                <div className="text-center border-l border-[var(--color-line)]">
                  <div className="text-lg font-medium text-[var(--color-ink)]">{quiz.config.maxAttempts === 0 ? '0 (∞)' : quiz.config.maxAttempts}</div>
                  <div className="text-xs text-[var(--color-muted)] font-medium">Lượt làm</div>
                </div>
              </div>

              <div className="flex items-center gap-2 mb-6 text-[11px] font-medium border-b border-[var(--color-line)] pb-5">
                <span className="text-[var(--color-muted)] mr-1">Loại câu:</span>
                <span className="text-[var(--color-accent)]">Trắc nghiệm ×{quiz.config.types.multipleChoice}</span>
                <span className="text-[var(--color-accent)]">Đúng/Sai ×{quiz.config.types.trueFalse}</span>
                <span className="text-[var(--color-secondary)]">Điền vào ×{quiz.config.types.fillIn}</span>
                <span className="text-[var(--color-secondary)]">Tự luận ×{quiz.config.types.essay ?? 0}</span>
                <span className="text-[var(--color-accent)]">Code ×{quiz.config.types?.code ?? 0}</span>
              </div>

              <div className="flex justify-between items-center h-10">
                <div className="flex items-center gap-3">
                  {quiz.status === 'Draft' && (
                    <button onClick={() => setActiveQuiz(quiz)} className="px-6 py-2 bg-[var(--color-accent)] text-white rounded-[var(--radius-control)] text-sm font-medium hover:bg-[var(--color-accent-hover)] transition-colors">
                      Mở editor
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleShowAttempts(quiz)}
                    className="px-3 py-2 text-xs font-medium text-[var(--color-accent)] hover:underline"
                  >
                    Xem lượt làm ({quiz.attemptCount})
                  </button>
                </div>
                {quiz.status !== 'Draft' && (
                  <div className="flex items-center gap-4 text-xs font-medium text-[var(--color-muted)]">
                    <span className="text-[var(--color-ink)] font-medium">{quiz.studentCount}</span> sinh viên
                    <span className="text-[var(--color-muted)]">•</span>
                    <span className="text-[var(--color-ink)] font-medium">{quiz.attemptCount}</span> lượt làm
                    <span className="text-[var(--color-muted)]">•</span>
                    <span>Avg: <span className="text-[var(--color-ink)] font-medium">{quiz.averageScore}%</span></span>
                    <span className="text-[var(--color-muted)]">•</span>
                    <span>Pass: <span className="text-[var(--color-ink)] font-medium">{quiz.passRate}%</span></span>
                  </div>
                )}
              </div>
            </div>
          ))}
          
          <div onClick={onAddQuiz} className="border-2 border-dashed border-[var(--color-line)] rounded-[var(--radius-card)] p-6 flex flex-col items-center justify-center min-h-[350px] cursor-pointer hover:bg-[var(--color-page)] hover:border-[var(--color-accent-line)] transition-colors group">
            <div className="text-4xl text-[var(--color-muted)] group-hover:text-[var(--color-accent)] mb-2">+</div>
            <p className="text-sm font-medium text-[var(--color-muted)] group-hover:text-[var(--color-accent)]">Tạo quiz mới</p>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================
  // GIAO DIỆN 2: CHỈNH SỬA CHI TIẾT BÀI KIỂM TRA
  // ==========================================
  const totalPoints = (activeQuiz.config.questions || []).reduce((sum, q) => sum + (q.points || 0), 0);

  return (
    <div className="max-w-4xl mx-auto pb-12">
      {/* HEADER EDITOR */}
      <div className="flex items-center justify-between mb-8 pb-4 border-b border-[var(--color-line)]">
        <div className="flex flex-col">
           <div className="flex items-center gap-3 mb-2">
             <span className={`px-2.5 py-1 rounded-full text-[10px] font-medium ${activeQuiz.status === 'Published' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)] ring-1 ring-[var(--color-success-line)]' : 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] ring-1 ring-[var(--color-warning-line)]'}`}>
               {activeQuiz.status === 'Published' ? '✓ Published' : 'Draft'}
             </span>
             <span className="text-[10px] font-medium text-[var(--color-secondary)] bg-[var(--color-surface-hover)] px-2.5 py-1 rounded-full">Quiz</span>
             <span className="text-[10px] font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] px-2.5 py-1 rounded-full">{activeQuiz.chapter.replace('Chapter ', 'Ch ')}</span>
           </div>
           <div className="flex items-center gap-4">
              <button onClick={() => setActiveQuiz(null)} aria-label="Quay lại danh sách bài kiểm tra" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                <ArrowLeft size={18} strokeWidth={1.5} aria-hidden="true" />
              </button>

             <h1 className="text-3xl font-medium text-[var(--color-ink)]">{activeQuiz.title}</h1>
           </div>
        </div>
        <div className="flex gap-3">
          <button className="px-5 py-2 text-[var(--color-secondary)] bg-[var(--color-surface-hover)] rounded-[var(--radius-control)] text-sm font-medium hover:bg-[var(--color-line)] flex items-center gap-2">
            ▶ Preview
          </button>
          <button onClick={() => handleUpdateQuiz('status', activeQuiz.status === 'Published' ? 'Draft' : 'Published')} className={`rounded-[var(--radius-control)] px-5 py-2 text-sm font-medium transition-colors ${activeQuiz.status === 'Published' ? 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] hover:bg-[var(--color-warning-line)]' : 'bg-[var(--color-success)] text-white hover:bg-[var(--color-success-hover)]'}`}>
            {activeQuiz.status === 'Published' ? 'Chuyển về Draft' : '✓ Publish'}
          </button>
        </div>
      </div>

      {/* CÀI ĐẶT CHUNG */}
      <div className="border border-[var(--color-line)] rounded-[var(--radius-card)] p-6 mb-8 bg-[var(--color-surface)] ">
        <h3 className="font-medium text-[var(--color-ink)] mb-6 text-lg">Cài đặt Quiz</h3>
        <div className="grid grid-cols-2 gap-6 mb-6 lg:grid-cols-5">
          <div className="col-span-2">
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Tên Quiz</label>
            <input type="text" value={activeQuiz.title} onChange={(e) => handleUpdateQuiz('title', e.target.value)} className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none" />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Thời gian (phút)</label>
            <input type="number" value={activeQuiz.timeLimit} onChange={(e) => handleUpdateQuiz('timeLimit', Number(e.target.value))} className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none" />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Điểm qua môn (%)</label>
            <input type="number" value={activeQuiz.config.passScore} onChange={(e) => handleUpdateQuiz('config', { ...activeQuiz.config, passScore: Number(e.target.value) })} className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none" />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Số lượt làm bài</label>
            <input
              type="number"
              min={0}
              value={activeQuiz.config.maxAttempts}
              title="Để 0 nếu không muốn giới hạn số lượt làm bài"
              onChange={(e) => {
                const value = Number(e.target.value);
                const maxAttempts = Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0;
                handleUpdateQuiz('config', { ...activeQuiz.config, maxAttempts });
              }}
              className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none"
            />
            <p className="mt-1 text-[11px] text-[var(--color-muted)]">0 = không giới hạn</p>
          </div>
        </div>

        <div className="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Thời gian mở</label>
            <input
              type="datetime-local"
              value={activeQuiz.config.openAt || ''}
              onChange={(e) => {
                const openAt = e.target.value || null;
                if (activeQuiz.config.closeAt && openAt && activeQuiz.config.closeAt <= openAt) {
                  setQuizEditorError('Thời gian đóng phải sau thời gian mở.');
                  return;
                }
                void handleUpdateQuiz('config', { ...activeQuiz.config, openAt });
              }}
              className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Thời gian đóng</label>
            <input
              type="datetime-local"
              value={activeQuiz.config.closeAt || ''}
              onChange={(e) => {
                const closeAt = e.target.value || null;
                if (activeQuiz.config.openAt && closeAt && closeAt <= activeQuiz.config.openAt) {
                  setQuizEditorError('Thời gian đóng phải sau thời gian mở.');
                  return;
                }
                void handleUpdateQuiz('config', { ...activeQuiz.config, closeAt });
              }}
              className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-[var(--color-muted)] block mb-2">Hình thức chấm điểm</label>
            <select
              value={activeQuiz.config.gradingMode || 'auto'}
              onChange={(e) => void handleUpdateQuiz('config', { ...activeQuiz.config, gradingMode: e.target.value === 'manual' ? 'manual' : 'auto' })}
              className="w-full border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm focus:ring-2 focus:ring-[var(--color-accent-line)] outline-none"
            >
              <option value="auto">Tự động</option>
              <option value="manual">Chờ giảng viên chấm</option>
            </select>
          </div>
        </div>

        <div>
          <label className="text-xs font-medium text-[var(--color-muted)] block mb-3">Chủ đề đánh giá (Tags)</label>
          <div className="flex flex-wrap gap-2 items-center">
            {activeQuiz.config.tags.map((tag, i) => (
              <span key={i} className="text-xs font-medium text-[var(--color-accent)] bg-[var(--color-accent-soft)] border border-[var(--color-accent-line)] px-3 py-1.5 rounded-[var(--radius-control)] flex items-center gap-2">
                {tag}
                <button onClick={() => {
                  const newTags = [...activeQuiz.config.tags];
                  newTags.splice(i, 1);
                  handleUpdateQuiz('config', { ...activeQuiz.config, tags: newTags });
                }} className="text-[var(--color-muted)] hover:text-[var(--color-accent)]">×</button>
              </span>
            ))}
            <button onClick={() => {
              const tag = prompt("Nhập tag mới:");
              if (tag) handleUpdateQuiz('config', { ...activeQuiz.config, tags: [...activeQuiz.config.tags, tag] });
            }} className="text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent)] bg-[var(--color-accent-soft)]/50 px-3 py-1.5 rounded-[var(--radius-control)] border border-dashed border-[var(--color-accent-line)]">
              + Thêm topic
            </button>
          </div>
        </div>
        
        <div className="mt-6 pt-5 border-t border-[var(--color-line)] flex gap-6 text-sm">
          <span className="text-[var(--color-muted)]">Tổng câu hỏi: <strong className="text-[var(--color-ink)]">{activeQuiz.config.questionCount}</strong></span>
          <span className="text-[var(--color-muted)]">Tổng điểm: <strong className="text-[var(--color-ink)]">{totalPoints}</strong></span>
        </div>
      </div>

      {/* DANH SÁCH CÂU HỎI */}
      <div className="border border-[var(--color-line)] rounded-[var(--radius-card)] p-6 bg-[var(--color-surface)] ">
        <div className="flex justify-between items-center mb-8">
          <h3 className="font-medium text-[var(--color-ink)] text-lg">Câu hỏi ({activeQuiz.config.questionCount})</h3>
          <div className="flex gap-4">
            <button onClick={() => setQuestionBankMode('select')} className="text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">+ Chọn từ ngân hàng</button>
            <button onClick={() => addQuestion('multipleChoice')} className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-accent)]">+ Trắc nghiệm</button>
            <button onClick={() => addQuestion('trueFalse')} className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-accent)]">+ Đúng/Sai</button>
            <button onClick={() => addQuestion('fillIn')} className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-accent)]">+ Điền vào</button>
            <button onClick={() => addQuestion('essay')} className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-accent)]">+ Tự luận</button>
            <button onClick={() => addQuestion('code')} className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-accent)]">+ Code</button>
          </div>
          {quizEditorError && <p role="alert" className="mb-4 rounded-[var(--radius-control)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]">{quizEditorError}</p>}
        </div>

          <div className="space-y-6">
          {(activeQuiz.config.questions || []).map((q, index) => (
            <div key={q.id} className="border border-[var(--color-line)] rounded-[var(--radius-control)] p-5 relative group bg-[var(--color-page)]/30 hover:bg-[var(--color-surface)]  transition-colors">
              
              {/* Header Câu Hỏi */}
              <div className="flex items-center gap-3 mb-4">
                <span className="w-8 h-8 rounded-full bg-[var(--color-surface-hover)] text-[var(--color-muted)] font-medium flex items-center justify-center text-sm">{index + 1}</span>
                <span className={`px-2.5 py-1 rounded-md text-[11px] font-medium ${q.type === 'code' ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : q.type === 'multipleChoice' ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]' : q.type === 'trueFalse' ? 'bg-[var(--color-accent-soft)] text-[var(--color-ink)]' : q.type === 'essay' ? 'bg-[var(--color-page)] text-[var(--color-secondary)]' : 'bg-[var(--color-surface-hover)] text-[var(--color-secondary)]'}`}>
                  {q.type === 'code' ? 'Code' : q.type === 'multipleChoice' ? 'Trắc nghiệm' : q.type === 'trueFalse' ? 'Đúng/Sai' : q.type === 'essay' ? 'Tự luận' : 'Điền vào'}
                </span>
                <div className="flex items-center gap-2 ml-2">
                   <span className="text-xs text-[var(--color-muted)] font-medium">Điểm:</span>
                   <input type="number" value={q.points} onChange={(e) => updateQuestion(index, 'points', Number(e.target.value))} className="w-16 border border-[var(--color-line)] rounded p-1 text-xs text-center outline-none focus:border-[var(--color-accent-line)]" />
                </div>
                <button onClick={() => deleteQuestion(index)} aria-label="Xóa câu hỏi" className="absolute right-5 top-5 text-[var(--color-muted)] opacity-0 transition-opacity hover:text-[var(--color-ink)] group-hover:opacity-100">
                  <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>

              {/* Nội dung câu hỏi */}
              <textarea value={q.text} onChange={(e) => updateQuestion(index, 'text', e.target.value)} placeholder="Nhập nội dung câu hỏi..." className="w-full border-none bg-transparent resize-none outline-none font-medium text-[var(--color-ink)] mb-4 placeholder:text-[var(--color-muted)]" rows={2} />

              {/* Phần render đáp án tùy theo Loại câu hỏi */}
              <div className="pl-11">
                
                {/* 1. TRẮC NGHIỆM */}
                {q.type === 'multipleChoice' && q.options && (
                  <div className="space-y-2">
                    {q.options.map((opt, oIndex) => (
                      <div key={opt.id} className={`flex items-center gap-3 p-2 rounded-[var(--radius-control)] border ${opt.isCorrect ? 'border-[var(--color-success-line)] bg-[var(--color-success-soft)]' : 'border-[var(--color-line)] bg-[var(--color-surface)]'}`}>
                        <button onClick={() => {
                          const newOptions = q.options!.map((o, i) => ({ ...o, isCorrect: i === oIndex }));
                          updateQuestion(index, 'options', newOptions);
                        }} className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-medium transition-colors ${opt.isCorrect ? 'bg-[var(--color-success)] text-white' : 'bg-[var(--color-surface-hover)] text-[var(--color-muted)] hover:bg-[var(--color-line)]'}`}>
                          {String.fromCharCode(65 + oIndex)}
                        </button>
                        <input type="text" value={opt.text} onChange={(e) => {
                          const newOptions = [...q.options!];
                          newOptions[oIndex].text = e.target.value;
                          updateQuestion(index, 'options', newOptions);
                        }} placeholder={`Lựa chọn ${String.fromCharCode(65 + oIndex)}`} className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--color-secondary)]" />
                        {opt.isCorrect && <span className="pr-2 text-xs text-[var(--color-accent)]">Đúng</span>}
                      </div>
                    ))}
                    <p className="text-[10px] text-[var(--color-muted)] italic mt-2">ⓘ Click vào vòng tròn chữ cái để đánh dấu đáp án đúng</p>
                  </div>
                )}

                {/* 2. ĐÚNG / SAI */}
                {q.type === 'trueFalse' && (
                  <div className="flex gap-4">
                    <button onClick={() => updateQuestion(index, 'correctAnswer', true)} className={`px-6 py-2 rounded-[var(--radius-control)] border flex items-center gap-2 text-sm font-medium transition-colors ${q.correctAnswer === true ? 'bg-[var(--color-accent-soft)] border-[var(--color-accent)] text-[var(--color-accent)]' : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-muted)] hover:bg-[var(--color-page)]'}`}>
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${q.correctAnswer === true ? 'border-[var(--color-accent)] bg-[var(--color-accent)]' : 'border-[var(--color-line)]'}`}>
                        {q.correctAnswer === true && <span className="w-1.5 h-1.5 bg-[var(--color-surface)] rounded-full"></span>}
                      </span>
                      Đúng
                    </button>
                    <button onClick={() => updateQuestion(index, 'correctAnswer', false)} className={`px-6 py-2 rounded-[var(--radius-control)] border flex items-center gap-2 text-sm font-medium transition-colors ${q.correctAnswer === false ? 'bg-[var(--color-accent-soft)] border-[var(--color-accent)] text-[var(--color-accent)]' : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-muted)] hover:bg-[var(--color-page)]'}`}>
                      <span className={`w-4 h-4 rounded-full border flex items-center justify-center ${q.correctAnswer === false ? 'border-[var(--color-accent)] bg-[var(--color-accent)]' : 'border-[var(--color-line)]'}`}>
                        {q.correctAnswer === false && <span className="w-1.5 h-1.5 bg-[var(--color-surface)] rounded-full"></span>}
                      </span>
                      Sai
                    </button>
                  </div>
                )}

                {/* 3. ĐIỀN VÀO CHỖ TRỐNG */}
                {q.type === 'fillIn' && (
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium text-[var(--color-muted)]">Đáp án chính xác:</span>
                    <input type="text" value={q.correctAnswer as string} onChange={(e) => updateQuestion(index, 'correctAnswer', e.target.value)} placeholder="Nhập từ/cụm từ đáp án..." className="flex-1 border border-[var(--color-line)] rounded-[var(--radius-control)] px-4 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--color-accent-line)]" />
                  </div>
                )}

                {q.type === 'essay' && (
                  <p className="text-sm text-[var(--color-secondary)]">Câu trả lời sẽ do giảng viên chấm sau khi sinh viên nộp bài.</p>
                )}

                {q.type === 'code' && (
                  <div className="space-y-3">
                    <textarea
                      value={q.starterCode || ''}
                      onChange={(e) => updateQuestion(index, 'starterCode', e.target.value)}
                      rows={5}
                      className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[#0f172a] p-3 font-mono text-sm text-[#86efac] outline-none"
                      placeholder="# Viết code của bạn ở đây"
                    />
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs font-medium text-[var(--color-muted)]">Test Cases ({(q.testCases || []).length})</span>
                        <button onClick={() => updateQuestion(index, 'testCases', [...(q.testCases || []), { input: '', expected: '', hidden: false }])} className="text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">+ Thêm test case</button>
                      </div>
                      {(q.testCases || []).map((tc, tcIndex) => (
                        <div key={tcIndex} className="flex flex-wrap items-center gap-2">
                          <input type="text" value={tc.input} onChange={(e) => updateTestCase(index, tcIndex, 'input', e.target.value)} placeholder="INPUT" className="min-w-[140px] flex-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 font-mono text-xs text-[var(--color-ink)]" />
                          <input type="text" value={tc.expected} onChange={(e) => updateTestCase(index, tcIndex, 'expected', e.target.value)} placeholder="EXPECTED OUTPUT" className="min-w-[140px] flex-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 font-mono text-xs text-[var(--color-ink)]" />
                          <label className="flex items-center gap-1.5 text-xs text-[var(--color-muted)]">
                            <input type="checkbox" checked={tc.hidden} onChange={(e) => updateTestCase(index, tcIndex, 'hidden', e.target.checked)} className="h-3.5 w-3.5 accent-[var(--color-accent)]" />
                            Ẩn
                          </label>
                          <button onClick={() => updateQuestion(index, 'testCases', (q.testCases || []).filter((_, i) => i !== tcIndex))} aria-label="Xóa test case" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                            <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
          
          <div onClick={() => addQuestion('multipleChoice')} className="border-2 border-dashed border-[var(--color-line)] rounded-[var(--radius-control)] p-4 flex items-center justify-center text-sm font-medium text-[var(--color-muted)] hover:bg-[var(--color-page)] hover:text-[var(--color-accent)] cursor-pointer transition-colors">
            + Thêm câu hỏi mới
          </div>
        </div>
      </div>
    </div>
  );
}