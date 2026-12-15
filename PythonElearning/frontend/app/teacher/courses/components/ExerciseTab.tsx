"use client";

import { useState, useEffect, useCallback } from 'react';
import { ArrowLeft, Clock3, Pencil, Plus, Trash2 } from 'lucide-react';

type ExerciseSubtype = 'code' | 'multipleChoice' | 'theory';
interface TestCase { input: string; expected: string; }
interface QuestionOption { id: string; text: string; isCorrect: boolean; }
interface ExerciseQuestion { id: string; text: string; options: QuestionOption[]; points: number; }
interface Exercise {
  id: number; title: string; chapter: string; difficulty: string;
  subtype: ExerciseSubtype;
  timeLimit: number; status: string; content: string;
  starterCode: string; hints: string[]; testCases: TestCase[];
  questions?: ExerciseQuestion[];
}

// Thêm các Props để nhận bộ lọc và gửi thống kê ra ngoài
interface ExerciseStats { easy: number; medium: number; hard: number; published: number; draft: number; }
interface ExerciseTabProps {
  courseId: number;
  onAddExercise: () => void;
  filterDifficulty: 'All' | 'Easy' | 'Medium' | 'Hard';
  setFilterDifficulty: (val: 'All' | 'Easy' | 'Medium' | 'Hard') => void;
  filterStatus: 'All' | 'Published' | 'Draft';
  setFilterStatus: (val: 'All' | 'Published' | 'Draft') => void;
  onStatsChange: (stats: ExerciseStats) => void;
}

export default function ExerciseTab({ 
  courseId, onAddExercise, filterDifficulty, setFilterDifficulty, 
  filterStatus, setFilterStatus, onStatsChange 
}: ExerciseTabProps) {
  
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeExercise, setActiveExercise] = useState<Exercise | null>(null);
  const [activeSubtype, setActiveSubtype] = useState<ExerciseSubtype>('code');

  const fetchExercises = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const query = courseId > 0 ? `?courseId=${courseId}` : '';
      const res = await fetch(`http://localhost:5000/api/teacher/exercises${query}`, { headers: { Authorization: `Bearer ${token}` } });
      const data = await res.json();
      if (data.success) setExercises(data.data);
    } catch (err) { console.error(err); } finally { setLoading(false); }
  }, [courseId]);

  // Hàm xử lý xóa Bài tập
  const handleDeleteExercise = async (id: number, title: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa bài tập "${title}" không?`)) return;
    
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:5000/api/teacher/exercise/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      
      const data = await res.json();
      if (data.success) {
        setExercises(prev => prev.filter(ex => ex.id !== id));
      } else {
        alert(data.message || "Lỗi khi xóa!");
      }
    } catch (err) { console.error(err); }
  };
  useEffect(() => { 
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchExercises(); 
  }, [fetchExercises]);

  // Gửi thống kê đếm số lượng ra ngoài page.tsx mỗi khi dữ liệu thay đổi
  useEffect(() => {
    onStatsChange({
      easy: exercises.filter(e => e.difficulty === 'Easy').length,
      medium: exercises.filter(e => e.difficulty === 'Medium').length,
      hard: exercises.filter(e => e.difficulty === 'Hard').length,
      published: exercises.filter(e => e.status === 'Published').length,
      draft: exercises.filter(e => e.status === 'Draft').length,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercises]);

  const handleUpdateField = async (field: keyof Exercise, value: string | number | TestCase[] | ExerciseQuestion[]) => {
    if (!activeExercise) return;
    try {
      const token = localStorage.getItem('token');
      await fetch(`http://localhost:5000/api/teacher/exercise/${activeExercise.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ [field]: value })
      });
      setActiveExercise({ ...activeExercise, [field]: value } as Exercise);
      fetchExercises();
    } catch (error) { console.error('Lỗi cập nhật', error); }
  };

  const handleUpdateTestCase = (index: number, key: 'input' | 'expected', value: string) => {
    if (!activeExercise || !activeExercise.testCases) return;
    const newTestCases = [...activeExercise.testCases];
    newTestCases[index][key] = value;
    handleUpdateField('testCases', newTestCases);
  };

  const handleUpdateSubtype = (value: ExerciseSubtype) => {
    setActiveSubtype(value);
    void handleUpdateField('subtype', value);
  };

  const handleCreateQuestion = () => {
    if (!activeExercise) return;
    const newQuestion: ExerciseQuestion = {
      id: `question-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: '',
      options: [
        { id: '1', text: '', isCorrect: true },
        { id: '2', text: '', isCorrect: false },
        { id: '3', text: '', isCorrect: false },
        { id: '4', text: '', isCorrect: false },
      ],
      points: 1,
    };
    void handleUpdateField('questions', [...(activeExercise.questions || []), newQuestion]);
  };

  const handleUpdateQuestion = (index: number, key: 'text' | 'points', value: string | number) => {
    if (!activeExercise) return;
    const newQuestions = [...(activeExercise.questions || [])];
    newQuestions[index] = { ...newQuestions[index], [key]: value };
    void handleUpdateField('questions', newQuestions);
  };

  const handleUpdateOption = (qIndex: number, oIndex: number, key: 'text' | 'isCorrect', value: string | boolean) => {
    if (!activeExercise) return;
    const newQuestions = [...(activeExercise.questions || [])];
    const options = [...(newQuestions[qIndex]?.options || [])];
    options[oIndex] = { ...options[oIndex], [key]: value } as QuestionOption;
    newQuestions[qIndex] = { ...newQuestions[qIndex], options };
    void handleUpdateField('questions', newQuestions);
  };

  const handleSelectCorrectOption = (qIndex: number, oIndex: number) => {
    if (!activeExercise) return;
    const newQuestions = [...(activeExercise.questions || [])];
    newQuestions[qIndex] = {
      ...newQuestions[qIndex],
      options: (newQuestions[qIndex]?.options || []).map((option, index) => ({ ...option, isCorrect: index === oIndex })),
    };
    void handleUpdateField('questions', newQuestions);
  };

  const handleDeleteQuestion = (index: number) => {
    if (!activeExercise) return;
    void handleUpdateField('questions', (activeExercise.questions || []).filter((_, i) => i !== index));
  };

  if (loading) return <div className="text-center py-10">Đang tải...</div>;

  const filteredExercises = exercises.filter(ex => {
    const matchDifficulty = filterDifficulty === 'All' || ex.difficulty === filterDifficulty;
    const matchStatus = filterStatus === 'All' || ex.status === filterStatus;
    return matchDifficulty && matchStatus;
  });

  const publishedCount = exercises.filter(ex => ex.status === 'Published').length;

  if (!activeExercise) {
    return (
      <div className="mx-auto max-w-6xl pb-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-medium text-[var(--color-ink)]">Bài tập</h1>
            <p className="mt-1 text-sm text-[var(--color-muted)]">{exercises.length} bài tập · {publishedCount} đã xuất bản</p>
          </div>
          <button onClick={onAddExercise} className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" /> Tạo bài tập mới
          </button>
        </div>

        <div className="mb-6 flex flex-wrap items-center gap-4">
          <div className="flex rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-1">
            {(['All', 'Easy', 'Medium', 'Hard'] as const).map(diff => (
              <button key={diff} onClick={() => setFilterDifficulty(diff)} className={`rounded-md px-4 py-1.5 text-sm transition-colors ${filterDifficulty === diff ? 'bg-[var(--color-surface)] font-medium text-[var(--color-ink)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
                {diff === 'All' ? 'Tất cả' : diff}
              </button>
            ))}
          </div>
          <div className="flex rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-1">
             {(['All', 'Published', 'Draft'] as const).map(status => (
              <button key={status} onClick={() => setFilterStatus(status)} className={`rounded-md px-4 py-1.5 text-sm transition-colors ${filterStatus === status ? 'bg-[var(--color-surface)] font-medium text-[var(--color-ink)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}>
                {status === 'All' ? 'Tất cả' : status}
              </button>
            ))}
          </div>
        </div>

        {exercises.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-line)] p-10 text-center text-sm text-[var(--color-muted)]">Chưa có bài tập nào.</div>
        ) : filteredExercises.length === 0 ? (
          <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-page)] p-10 text-center text-sm text-[var(--color-muted)]">Không tìm thấy bài tập nào phù hợp với bộ lọc.</div>
        ) : (
          <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
            <table className="w-full text-left text-sm text-[var(--color-secondary)]">
              <thead className="border-b border-[var(--color-line)] bg-[var(--color-page)] text-[11px] text-[var(--color-muted)]">
                <tr>
                  <th className="px-6 py-4">Bài tập</th>
                  <th className="px-6 py-4">Chương</th>
                  <th className="px-6 py-4">Độ khó</th>
                  <th className="px-6 py-4">Test Cases</th>
                  <th className="px-6 py-4">Thời gian</th>
                  <th className="px-6 py-4">Trạng thái</th>
                  <th className="px-6 py-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]">
                {filteredExercises.map(ex => (
                  <tr key={ex.id} className="transition-colors hover:bg-[var(--color-surface-hover)]">
                    <td className="px-6 py-4">
                      <div className="font-medium text-[var(--color-ink)]">{ex.title}</div>
                      <div className="mt-0.5 text-xs text-[var(--color-muted)]">{ex.chapter.replace('Chapter ', 'Ch ')}</div>
                    </td>
                    <td className="px-6 py-4 text-[var(--color-muted)]">{ex.chapter.replace('Chapter ', 'Ch ')}</td>
                    <td className="px-6 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${ex.difficulty === 'Easy' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : ex.difficulty === 'Medium' ? 'bg-[var(--color-warning-soft)] text-[var(--color-warning)]' : 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]'}`}>{ex.difficulty}</span>
                    </td>
                    <td className="px-6 py-4">
                      {(ex.subtype ?? 'code') === 'multipleChoice'
                        ? ex.questions?.length || 0
                        : (ex.subtype ?? 'code') === 'theory'
                          ? '—'
                          : ex.testCases?.length || 0}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5"><Clock3 size={14} strokeWidth={1.5} aria-hidden="true" /> {ex.timeLimit}p</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`rounded px-2 py-1 text-[11px] font-medium ${ex.status === 'Published' ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : 'bg-[var(--color-warning-soft)] text-[var(--color-warning)]'}`}>
                        {ex.status === 'Published' ? 'Đã xuất bản' : 'Draft'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <div className="flex items-center justify-end gap-3">
                        <button onClick={() => { setActiveSubtype(ex.subtype ?? 'code'); setActiveExercise(ex); }} aria-label="Sửa bài tập" className="text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                          <Pencil size={16} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <button onClick={() => handleDeleteExercise(ex.id, ex.title)} aria-label="Xóa bài tập" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                          <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-12">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <button onClick={() => setActiveExercise(null)} aria-label="Quay lại danh sách bài tập" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
            <ArrowLeft size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">{activeExercise.title}</h1>
        </div>
        <button onClick={() => handleUpdateField('status', activeExercise.status === 'Published' ? 'Draft' : 'Published')} className={`rounded-[var(--radius-control)] px-4 py-2 text-sm font-medium transition-colors ${activeExercise.status === 'Published' ? 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] hover:bg-[var(--color-warning-line)]' : 'bg-[var(--color-success)] text-white hover:bg-[var(--color-success-hover)]'}`}>
          {activeExercise.status === 'Published' ? 'Chuyển về Draft' : 'Xuất bản'}
        </button>
      </div>

      <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
        <h3 className="mb-4 font-medium text-[var(--color-ink)]">Cài đặt bài tập</h3>
        <div className="flex flex-wrap gap-4">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-[var(--color-secondary)]">Độ khó</label>
            <select value={activeExercise.difficulty} onChange={(e) => handleUpdateField('difficulty', e.target.value)} className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-ink)]">
              <option value="Easy">Easy</option><option value="Medium">Medium</option><option value="Hard">Hard</option>
            </select>
          </div>
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-[var(--color-secondary)]">Thời gian (phút)</label>
            <input type="number" value={activeExercise.timeLimit} onChange={(e) => handleUpdateField('timeLimit', Number(e.target.value))} className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-ink)]" />
          </div>
          <div className="min-w-[150px] flex-1">
            <label className="mb-1 block text-xs font-medium text-[var(--color-secondary)]">Loại bài tập</label>
            <select value={activeSubtype} onChange={(e) => handleUpdateSubtype(e.target.value as ExerciseSubtype)} className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 text-sm text-[var(--color-ink)]">
              <option value="code">Code</option>
              <option value="multipleChoice">Trắc nghiệm</option>
              <option value="theory">Lý thuyết</option>
            </select>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
        <h3 className="mb-4 font-medium text-[var(--color-ink)]">Đề bài</h3>
        <textarea value={activeExercise.content} onChange={(e) => handleUpdateField('content', e.target.value)} className="h-32 w-full resize-none rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-ink)]" placeholder="Nhập đề bài chi tiết..." />
        {activeSubtype === 'theory' && (
          <p className="mt-3 text-sm text-[var(--color-muted)]">Bài lý thuyết chỉ để đọc, không chấm điểm.</p>
        )}
      </div>

      {activeSubtype === 'code' && (
        <>
          <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <h3 className="mb-4 font-medium text-[var(--color-ink)]">Code mẫu (Starter)</h3>
            <textarea value={activeExercise.starterCode} onChange={(e) => handleUpdateField('starterCode', e.target.value)} className="h-40 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[#0f172a] p-4 font-mono text-sm text-[#86efac]" placeholder="def hello_world():\n  pass" />
          </div>

          <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="font-medium text-[var(--color-ink)]">Test Cases ({activeExercise.testCases?.length || 0})</h3>
              <button onClick={() => handleUpdateField('testCases', [...(activeExercise.testCases||[]), {input: '', expected: ''}])} className="text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">+ Thêm test case</button>
            </div>
            <div className="space-y-3">
              {activeExercise.testCases?.map((tc: TestCase, idx: number) => (
                <div key={idx} className="flex items-center gap-3">
                  <input type="text" value={tc.input} onChange={(e) => handleUpdateTestCase(idx, 'input', e.target.value)} placeholder="INPUT (VD: [1,2,3])" className="flex-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 font-mono text-sm text-[var(--color-ink)]" />
                  <input type="text" value={tc.expected} onChange={(e) => handleUpdateTestCase(idx, 'expected', e.target.value)} placeholder="EXPECTED OUTPUT" className="flex-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-2 font-mono text-sm text-[var(--color-ink)]" />
                  <button onClick={() => handleUpdateField('testCases', activeExercise.testCases.filter((_: TestCase, i: number) => i !== idx))} aria-label="Xóa test case" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                    <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {activeSubtype === 'multipleChoice' && (
        <div className="mb-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="font-medium text-[var(--color-ink)]">Câu hỏi trắc nghiệm ({(activeExercise.questions || []).length})</h3>
            <button onClick={handleCreateQuestion} className="text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">+ Thêm câu hỏi</button>
          </div>
          <div className="space-y-4">
            {(activeExercise.questions || []).map((question, qIndex) => (
              <div key={question.id} className="rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-sm font-medium text-[var(--color-ink)]">Câu hỏi {qIndex + 1}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[var(--color-muted)]">Điểm:</span>
                    <input type="number" value={question.points} onChange={(e) => handleUpdateQuestion(qIndex, 'points', Number(e.target.value))} className="w-16 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-1 text-center text-xs text-[var(--color-ink)]" />
                    <button onClick={() => handleDeleteQuestion(qIndex)} aria-label="Xóa câu hỏi" className="text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)]">
                      <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                </div>
                <textarea value={question.text} onChange={(e) => handleUpdateQuestion(qIndex, 'text', e.target.value)} placeholder="Nhập nội dung câu hỏi..." className="mb-3 h-20 w-full resize-none rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 text-sm text-[var(--color-ink)]" />
                <div className="space-y-2">
                  {question.options.map((option, oIndex) => (
                    <div key={option.id} className={`flex items-center gap-3 rounded-[var(--radius-control)] border p-2 ${option.isCorrect ? 'border-[var(--color-success-line)] bg-[var(--color-success-soft)]' : 'border-[var(--color-line)] bg-[var(--color-surface)]'}`}>
                      <button type="button" onClick={() => handleSelectCorrectOption(qIndex, oIndex)} className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-colors ${option.isCorrect ? 'bg-[var(--color-success)] text-white' : 'bg-[var(--color-surface-hover)] text-[var(--color-muted)] hover:bg-[var(--color-line)]'}`}>
                        {String.fromCharCode(65 + oIndex)}
                      </button>
                      <input type="text" value={option.text} onChange={(e) => handleUpdateOption(qIndex, oIndex, 'text', e.target.value)} placeholder={`Lựa chọn ${String.fromCharCode(65 + oIndex)}`} className="flex-1 border-none bg-transparent text-sm text-[var(--color-secondary)] outline-none" />
                      {option.isCorrect && <span className="pr-2 text-xs text-[var(--color-accent)]">Đúng</span>}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}