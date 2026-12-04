"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Search, TerminalSquare, X } from 'lucide-react';

interface Instructor {
  id: number;
  name: string;
  courseCount: number;
  title: string;
  description: string;
}

interface Course {
  id: number;
  title: string;
  description: string | null;
  instructor: string;
  instructorId: number;
  category: string;
  categoryId: number;
  chapterCount: number;
}

interface Category {
  CategoryID: number;
  CategoryName: string;
}

export default function ExplorePage() {
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [instructorId, setInstructorId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(async () => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (categoryId) params.set('categoryId', String(categoryId));
      if (instructorId) params.set('instructorId', String(instructorId));

      try {
        const response = await fetch(`http://localhost:5000/api/student/explore?${params}`, {
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok || !payload.success) {
          throw new Error(payload.message || 'Không thể tải danh sách khóa học.');
        }
        setInstructors(payload.data.instructors);
        setCourses(payload.data.courses);
        setCategories(payload.data.categories);
      } catch (requestError) {
        if (requestError instanceof DOMException && requestError.name === 'AbortError') return;
        console.error('Lỗi tải khóa học khám phá:', requestError);
        setError(requestError instanceof Error ? requestError.message : 'Không thể tải danh sách khóa học.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [search, categoryId, instructorId]);

  const getInitials = (name: string) => name.split(' ').map(part => part[0]).join('').substring(0, 2).toUpperCase();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-[var(--color-muted)]">Khám phá khóa học</p>
          <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">Tìm giảng viên, chọn khóa học phù hợp</h1>
          <p className="mt-2 text-sm text-[var(--color-secondary)]">
            Khám phá chương trình Python và gửi đơn đăng ký trực tiếp đến giảng viên.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-xs tabular-nums text-[var(--color-secondary)]">
          <span>{courses.length} khóa học</span>
          <span className="text-[var(--color-muted)]">/</span>
          <span>{instructors.length} giảng viên</span>
        </div>
      </div>

      <div className="mt-8">
        <div className="relative mb-4">
          <Search size={18} strokeWidth={1.5} className="absolute left-4 top-3 text-[var(--color-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm tên giảng viên, khóa học, danh mục hoặc chủ đề"
            className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] py-3 pl-11 pr-4 text-sm text-[var(--color-ink)] outline-none transition-colors placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent)]"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategoryId(null)}
            className={`rounded-[var(--radius-control)] px-4 py-1.5 text-sm transition-colors ${
              categoryId === null
                ? 'bg-[var(--color-accent)] text-white'
                : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]'
            }`}
          >
            Tất cả
          </button>
          {categories.map(category => (
            <button
              key={category.CategoryID}
              type="button"
              onClick={() => setCategoryId(category.CategoryID)}
              className={`rounded-[var(--radius-control)] px-4 py-1.5 text-sm transition-colors ${
                categoryId === category.CategoryID
                  ? 'bg-[var(--color-accent)] text-white'
                  : 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]'
              }`}
            >
              {category.CategoryName}
            </button>
          ))}
          {instructorId && (
            <button
              type="button"
              onClick={() => setInstructorId(null)}
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-4 py-1.5 text-sm text-[var(--color-accent)] transition-colors"
            >
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
              Bỏ lọc giảng viên
            </button>
          )}
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-medium text-[var(--color-ink)]">Giảng viên</h2>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Chọn giảng viên để xem khóa học đang mở</p>
        {loading ? (
          <p className="py-8 text-center text-sm text-[var(--color-secondary)]">Đang tải giảng viên</p>
        ) : instructors.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-center text-sm text-[var(--color-secondary)]">
            Chưa có giảng viên với khóa học đang mở.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {instructors.map(instructor => (
              <article key={instructor.id} className="flex flex-col rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 transition-colors">
                <div className="mb-4 flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] text-sm font-medium text-[var(--color-accent)]">
                    {getInitials(instructor.name)}
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-[var(--color-ink)]">{instructor.name}</h3>
                    <p className="text-xs text-[var(--color-muted)]">{instructor.title}</p>
                  </div>
                </div>
                {instructor.description && <p className="mb-6 flex-1 text-sm leading-6 text-[var(--color-secondary)]">{instructor.description}</p>}
                <div className="flex items-center justify-between border-t border-[var(--color-line)] pt-4 text-sm">
                  <span className="tabular-nums text-[var(--color-secondary)]">{instructor.courseCount} khóa học</span>
                  <button
                    type="button"
                    onClick={() => {
                      setInstructorId(instructor.id);
                      document.getElementById('course-list')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-1 text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
                  >
                    Xem khóa học
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="mt-12">
        <div id="course-list" />
        <h2 className="text-lg font-medium text-[var(--color-ink)]">Khóa học đang mở</h2>
        <p className="mt-1 text-sm tabular-nums text-[var(--color-muted)]">{courses.length} khóa học phù hợp</p>
        {error && <p role="alert" className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)]">{error}</p>}
        {loading ? (
          <p className="py-12 text-center text-sm text-[var(--color-secondary)]">Đang tải khóa học</p>
        ) : courses.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center text-sm text-[var(--color-secondary)]">
            Không tìm thấy khóa học phù hợp.
          </p>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {courses.map((course) => (
              <article key={course.id} className="flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
                <div className="flex h-32 flex-col justify-between bg-[var(--color-surface-hover)] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-xs text-[var(--color-secondary)]">
                      {course.category}
                    </span>
                    <TerminalSquare size={18} strokeWidth={1.5} className="text-[var(--color-muted)]" aria-hidden="true" />
                  </div>
                  <h3 className="line-clamp-2 text-base font-medium text-[var(--color-ink)]">{course.title}</h3>
                </div>
                <div className="flex flex-1 items-center justify-between gap-3 p-4">
                  <div className="flex min-w-0 items-center gap-2">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface-hover)] text-xs text-[var(--color-accent)]">
                      {getInitials(course.instructor)}
                    </div>
                    <span className="truncate text-sm text-[var(--color-ink)]">{course.instructor}</span>
                  </div>
                  <Link href={`/student/explore/${course.id}`} className="shrink-0 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-4 py-2 text-sm text-[var(--color-accent)] transition-colors hover:bg-[var(--color-accent)] hover:text-white">
                    Chi tiết
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
