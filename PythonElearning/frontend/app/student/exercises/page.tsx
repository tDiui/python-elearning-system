"use client";

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BookOpen, RefreshCw, Search, X } from 'lucide-react';

type ExerciseItem = {
  id: number;
  title: string;
  topicName?: string;
  type?: string;
  difficultyLevel?: number;
  timeLimit?: number;
};

const difficultyLabel = (value?: number) => {
  if (value === 1) return 'Dễ';
  if (value === 2) return 'Trung bình';
  if (value === 3) return 'Khó';
  return 'Không xác định';
};

const topicLabel = (value?: string) => (value && value !== 'General' ? value : 'Chung');

export default function StudentExercisesPage() {
  const router = useRouter();
  const [exercises, setExercises] = useState<ExerciseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [level, setLevel] = useState('all');

  useEffect(() => {
    const fetchExercises = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/student/exercises', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const contentType = response.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          throw new Error('Máy chủ không trả về dữ liệu JSON. Vui lòng kiểm tra API backend.');
        }

        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Không thể tải danh sách bài tập.');
        }

        setExercises(Array.isArray(result.data) ? result.data : []);
      } catch (fetchError) {
        console.error('Lỗi tải danh sách bài tập:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải danh sách bài tập.');
      } finally {
        setLoading(false);
      }
    };

    void fetchExercises();
  }, [router]);

  const filteredExercises = useMemo(() => exercises.filter((exercise) => {
    const matchesSearch = `${exercise.title || ''} ${exercise.topicName || ''}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    const matchesLevel = level === 'all' || String(exercise.difficultyLevel ?? '') === level;
    return matchesSearch && matchesLevel;
  }), [exercises, level, search]);

  const levels = useMemo(() => {
    const values = Array.from(new Set(exercises
      .map((item) => item.difficultyLevel)
      .filter((value): value is number => typeof value === 'number')));
    return values.sort((a, b) => a - b);
  }, [exercises]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải danh sách bài tập
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl pb-12">
      <div className="mb-8">
        <p className="text-xs text-[var(--color-muted)]">Thực hành</p>
        <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">Bài tập Python</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--color-secondary)]">
          Luyện viết code theo từng bài học. Bài làm được chấm điểm khi nộp bài.
        </p>
        <p className="mt-4 text-xs tabular-nums text-[var(--color-secondary)]">{filteredExercises.length} bài tập</p>
      </div>

      <div className="mb-6 flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm bài tập theo tên hoặc nội dung"
            className="h-10 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] pl-9 pr-9 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent-line)] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
            >
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          )}
        </div>
        <select
          value={level}
          onChange={(event) => setLevel(event.target.value)}
          aria-label="Lọc theo độ khó"
          className="h-10 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] px-3 text-sm text-[var(--color-secondary)] focus:border-[var(--color-accent-line)] focus:outline-none sm:w-44"
        >
          <option value="all">Tất cả độ khó</option>
          {levels.map((value) => (
            <option key={value} value={value}>{difficultyLabel(value)}</option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)]">{error}</div>
      )}

      {filteredExercises.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-14 text-center">
          <BookOpen size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
          <h2 className="text-base font-medium text-[var(--color-ink)]">Không tìm thấy bài tập phù hợp</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[var(--color-secondary)]">
            Thử đổi từ khóa tìm kiếm hoặc chọn độ khó khác để xem các bài tập hiện có.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredExercises.map((exercise) => (
            <article key={exercise.id} className="flex flex-col rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 transition-colors hover:border-[var(--color-cyan-line)]">
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-cyan-soft)] text-[var(--color-cyan)]">
                  <BookOpen size={18} strokeWidth={1.5} aria-hidden="true" />
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${exercise.difficultyLevel === 1 ? 'bg-[var(--color-success-soft)] text-[var(--color-success)]' : exercise.difficultyLevel === 2 ? 'bg-[var(--color-warning-soft)] text-[var(--color-warning)]' : exercise.difficultyLevel === 3 ? 'bg-[var(--color-danger-soft)] text-[var(--color-danger)]' : 'bg-[var(--color-surface-hover)] text-[var(--color-muted)]'}`}>
                  {difficultyLabel(exercise.difficultyLevel)}
                </span>
              </div>

              <h2 className="text-base font-medium text-[var(--color-ink)]">{exercise.title}</h2>
              <p className="mt-2 text-sm text-[var(--color-secondary)]">Chủ đề: {topicLabel(exercise.topicName)}</p>

              {typeof exercise.timeLimit === 'number' && (
                <div className="mt-4 flex flex-wrap gap-2 text-xs text-[var(--color-muted)]">
                  <span className="rounded-full bg-[var(--color-surface-hover)] px-2.5 py-1 tabular-nums">{exercise.timeLimit} phút</span>
                </div>
              )}

              <Link
                href={`/student/exercises/${exercise.id}`}
                className="mt-5 inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-cyan)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-cyan-hover)]"
              >
                Làm bài
                <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </Link>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
