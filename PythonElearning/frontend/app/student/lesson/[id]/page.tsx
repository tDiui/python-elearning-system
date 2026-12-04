"use client";

import { useState, useEffect, use, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import sanitizeHtml from 'sanitize-html';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Code2,
  Copy,
  FileText,
  Play,
  Presentation,
  Route,
  Sparkles,
  Target,
  Video,
} from 'lucide-react';

const sanitizeLessonContent = (html: string) => sanitizeHtml(html, {
  allowedTags: ['h1', 'h2', 'h3', 'h4', 'p', 'br', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'a', 'img', 'span', 'div', 'table', 'thead', 'tbody', 'tr', 'th', 'td'],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height'],
    '*': ['class']
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  transformTags: {
    a: sanitizeHtml.simpleTransform('a', { rel: 'noopener noreferrer', target: '_blank' })
  }
});

interface ExerciseItem {
  id: number;
  title: string;
  difficultyLevel: number;
  timeLimit: number;
}

interface LessonDetail {
  id: number;
  courseId: number;
  title: string;
  chapter: string;
  duration: number;
  difficulty: string;
  hasVideo: boolean;
  videoUrl: string | null;
  hasArticle: boolean;
  articleContent: string | null;
  hasSlide: boolean;
  slideUrl: string | null;
  slideOriginalUrl: string | null;
  objectives: string | null;
  codeExample: string | null;
  exercises: ExerciseItem[];
}

interface CourseItem {
  id: number;
  title: string;
  duration: string;
  status: 'completed' | 'in-progress' | 'not-started' | 'locked';
}

interface Chapter {
  id: number;
  title: string;
  lessons: CourseItem[];
}

interface CourseRequirement {
  completed?: number;
  passed?: number;
  total: number;
}

interface CourseData {
  id: number;
  title: string;
  progressPercent: number;
  completedCount: number;
  totalLessons: number;
  completed?: boolean;
  courseCompletion?: {
    lessons: CourseRequirement;
    quizzes: CourseRequirement;
    exercises: CourseRequirement;
  };
  chapters: Chapter[];
}

type LessonContentTab = 'video' | 'slide' | 'document';

const getVideoPresentation = (value: string): { type: 'youtube' | 'file' | 'embed'; src: string } | null => {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;

    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
      const pathParts = url.pathname.split('/').filter(Boolean);
      const videoId = host === 'youtu.be'
        ? pathParts[0]
        : url.searchParams.get('v') || (['embed', 'shorts', 'live'].includes(pathParts[0]) ? pathParts[1] : null);
      if (videoId && /^[\w-]{11}$/.test(videoId)) {
        return { type: 'youtube', src: `https://www.youtube-nocookie.com/embed/${videoId}` };
      }
      return null;
    }

    if (/\.(mp4|webm|ogg)$/i.test(url.pathname)) {
      return { type: 'file', src: url.toString() };
    }
    return { type: 'embed', src: url.toString() };
  } catch {
    return null;
  }
};

export default function LessonPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const { id } = use(params);

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [course, setCourse] = useState<CourseData | null>(null);
  const [lessonAccessError, setLessonAccessError] = useState('');
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [slidePreview, setSlidePreview] = useState<{ lessonId: number; slideUrl: string; url: string } | null>(null);
  const [slideError, setSlideError] = useState<{ lessonId: number; slideUrl: string; message: string } | null>(null);
  const [selectedContentTab, setSelectedContentTab] = useState<{ lessonId: number; tab: LessonContentTab } | null>(null);
  const contentScrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return router.push('/login');

        const [lessonRes, courseRes] = await Promise.all([
          fetch(`http://localhost:5000/api/student/lesson?id=${id}`, { headers: { Authorization: `Bearer ${token}` } }),
          fetch(`http://localhost:5000/api/student/courses`, { headers: { Authorization: `Bearer ${token}` } })
        ]);

        const lessonData = await lessonRes.json();
        const courseData = await courseRes.json();

        if (lessonData.success) {
          setLessonAccessError('');
          setLesson(lessonData.data);
          const matchingCourseRes = await fetch(
            `http://localhost:5000/api/student/courses?courseId=${lessonData.data.courseId}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const matchingCourseData = await matchingCourseRes.json();
          if (matchingCourseData.success) setCourse(matchingCourseData.data);
        }
        if (!lessonData.success) {
          setLessonAccessError(lessonData.message || 'Bài học hiện không khả dụng.');
          setLesson(null);
        }
        if (!lessonData.success && courseData.success) setCourse(courseData.data);

      } catch (err) {
        console.error('Lỗi tải dữ liệu:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id, router]);

  useEffect(() => {
    const scroller = contentScrollerRef.current;
    if (!lesson || !scroller) return;
    const storageKey = `lesson-scroll:${lesson.id}`;
    const savedScrollPosition = Number.parseInt(localStorage.getItem(storageKey) || '0', 10);
    if (Number.isFinite(savedScrollPosition)) scroller.scrollTop = savedScrollPosition;

    const saveScrollPosition = () => {
      localStorage.setItem(storageKey, String(scroller.scrollTop));
    };
    scroller.addEventListener('scroll', saveScrollPosition, { passive: true });

    const token = localStorage.getItem('token');
    let active = true;
    let lastTick = Date.now();
    let pendingMilliseconds = 0;
    let interval = 0;
    const sendTime = async (seconds: number, keepalive = false) => {
      if (!token || !active) return;
      try {
        const response = await fetch(`http://localhost:5000/api/student/lesson/${lesson.id}/time`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ seconds }),
          keepalive,
        });
        if (!response.ok) {
          const payload = await response.json();
          if (response.status === 403 || response.status === 404) {
            active = false;
            window.clearInterval(interval);
            setLessonAccessError(payload.message || 'Bạn không còn quyền truy cập bài học này.');
            setLesson(null);
            return;
          }
          throw new Error(payload.message || 'Không thể lưu thời gian học.');
        }
      } catch (requestError) {
        console.error('Lỗi ghi nhận thời gian học:', requestError);
      }
    };
    const recordElapsed = (includeFinalVisibleInterval = false, keepalive = false) => {
      if (!active) return;
      const now = Date.now();
      if (document.visibilityState === 'visible' || includeFinalVisibleInterval) {
        pendingMilliseconds += now - lastTick;
      }
      lastTick = now;
      const seconds = Math.min(300, Math.floor(pendingMilliseconds / 1000));
      if (seconds > 0) {
        pendingMilliseconds -= seconds * 1000;
        void sendTime(seconds, keepalive);
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordElapsed(true);
      } else {
        lastTick = Date.now();
      }
    };
    interval = window.setInterval(() => {
      if (active) recordElapsed();
    }, 15000);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      recordElapsed(document.visibilityState === 'visible', true);
      active = false;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      scroller.removeEventListener('scroll', saveScrollPosition);
      saveScrollPosition();
    };
  }, [lesson, loading]);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!lesson?.hasSlide || !lesson.slideUrl) {
      return;
    }

    const lessonId = lesson.id;
    const slideUrl = lesson.slideUrl;
    if (!slideUrl.startsWith('/api/student/lesson/')) {
      return;
    }

    const token = localStorage.getItem('token');
    const loadSlide = async () => {
      try {
        if (!token) {
          throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem slide.');
        }
        const response = await fetch(`http://localhost:5000${slideUrl}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!response.ok) {
          const payload = await response.json();
          throw new Error(payload.message || 'Không thể tải bản xem trước slide.');
        }
        objectUrl = URL.createObjectURL(await response.blob());
        if (active) setSlidePreview({ lessonId, slideUrl, url: objectUrl });
      } catch (requestError) {
        console.error('Lỗi tải bản xem trước slide:', requestError);
        if (active) {
          setSlideError({
            lessonId,
            slideUrl,
            message: requestError instanceof Error ? requestError.message : 'Không thể tải bản xem trước slide.',
          });
        }
      }
    };
    void loadSlide();

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [lesson?.id, lesson?.hasSlide, lesson?.slideUrl]);

  const downloadOriginalSlide = async () => {
    if (!lesson?.slideOriginalUrl) return;
    const token = localStorage.getItem('token');
    if (!token) {
      router.push('/login');
      return;
    }
    try {
      const response = await fetch(`http://localhost:5000${lesson.slideOriginalUrl}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.message || 'Không thể tải file PowerPoint gốc.');
      }
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = lesson.slideOriginalUrl.includes('.pptx') ? 'lesson-slide.pptx' : 'lesson-slide.ppt';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (requestError) {
      console.error('Lỗi tải file PowerPoint:', requestError);
      setSlideError({
        lessonId: lesson.id,
        slideUrl: lesson.slideUrl || '',
        message: requestError instanceof Error ? requestError.message : 'Không thể tải file PowerPoint gốc.',
      });
    }
  };

  const handleCompleteLesson = async () => {
    const token = localStorage.getItem('token');
    if (!lesson || !course || !token) {
      router.push('/login');
      return;
    }

    setCompleting(true);
    try {
      const response = await fetch(`http://localhost:5000/api/student/lesson/${lesson.id}/complete`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể cập nhật tiến độ bài học.');
      }
      const requirements = payload.data?.courseCompletion?.requirements ?? payload.data?.courseCompletion;
      const lessons = requirements?.lessons;
      const quizzes = requirements?.quizzes;
      const exercises = requirements?.exercises;
      const courseCompleted = Boolean(
        lessons && quizzes && exercises &&
        lessons.total > 0 &&
        lessons.completed === lessons.total &&
        quizzes.passed === quizzes.total &&
        exercises.passed === exercises.total
      );
      setCourse(current => current ? {
        ...current,
        progressPercent: payload.data.progressPercent,
        completedCount: payload.data.completedCount,
        completed: courseCompleted,
        courseCompletion: requirements,
        chapters: current.chapters.map(chapter => ({
          ...chapter,
          lessons: chapter.lessons.map(item =>
            item.id === lesson.id ? { ...item, status: 'completed' } : item
          ),
        })),
      } : current);
    } catch (requestError) {
      console.error('Lỗi hoàn thành bài học:', requestError);
      window.alert(requestError instanceof Error ? requestError.message : 'Không thể cập nhật tiến độ bài học.');
    } finally {
      setCompleting(false);
    }
  };

  const getNextLesson = () => {
    if (!course) return null;
    const allLessons = course.chapters.flatMap(c => c.lessons);
    const currentIndex = allLessons.findIndex(l => l.id === parseInt(id));
    if (currentIndex !== -1 && currentIndex < allLessons.length - 1) {
      return allLessons[currentIndex + 1];
    }
    return null;
  };

  const handleNavigate = (lessonId: number, status: string) => {
    if (status === 'locked') {
      setLessonAccessError('Bài học này đang bị khóa');
      return;
    }
    router.push(`/student/lesson/${lessonId}`);
  };

  const nextLesson = getNextLesson();
  const videoPresentation = lesson?.videoUrl ? getVideoPresentation(lesson.videoUrl) : null;
  const availableContentTabs: { id: LessonContentTab; label: string; icon: LucideIcon }[] = lesson
    ? [
        ...(lesson.hasVideo ? [{ id: 'video' as const, label: 'Video', icon: Video }] : []),
        ...(lesson.hasSlide && lesson.slideUrl ? [{ id: 'slide' as const, label: 'Slide', icon: Presentation }] : []),
        ...(lesson.hasArticle ? [{ id: 'document' as const, label: 'Tài liệu', icon: FileText }] : []),
      ]
    : [];
  const activeContentTab = lesson
    ? selectedContentTab?.lessonId === lesson.id &&
      availableContentTabs.some(tab => tab.id === selectedContentTab.tab)
      ? selectedContentTab.tab
      : availableContentTabs[0]?.id
    : undefined;

  if (loading) return <div className="flex min-h-[50vh] items-center justify-center text-sm text-[var(--color-secondary)]">Đang tải bài học</div>;
  if (!lesson || !course) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
        <p role="alert" className="text-sm text-[var(--color-secondary)]">{lessonAccessError || 'Không tìm thấy dữ liệu khóa học'}</p>
        <button
          type="button"
          onClick={() => router.push('/student/courses')}
          className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
        >
          Quay lại khóa học
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[720px] flex-col bg-[var(--color-surface)] text-sm xl:flex-row">
      <aside className="flex w-full flex-col border-b border-[var(--color-line)] bg-[var(--color-page)] xl:w-64 xl:max-h-[80vh] xl:shrink-0 xl:overflow-y-auto xl:border-b-0 xl:border-r">
        <div className="border-b border-[var(--color-line)] p-5">
          <Link href="/student/courses" className="mb-2 inline-flex items-center gap-2 text-xs text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
            <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
            Trở về khóa học
          </Link>
          <h2 className="line-clamp-2 text-base font-medium text-[var(--color-ink)]">{course.title}</h2>
        </div>

        <div className="flex-1 p-4">
          {course.chapters.map((chapter) => (
            <div key={chapter.id} className="mb-6 last:mb-0">
              <h3 className="mb-2 px-2 text-xs text-[var(--color-muted)]">{chapter.title}</h3>
              <div className="flex flex-col gap-1">
                {chapter.lessons.map((item) => {
                  const isActive = item.id === parseInt(id);
                  const isCompleted = item.status === 'completed';
                  const isLocked = item.status === 'locked';

                  return (
                    <div
                      key={item.id}
                      onClick={() => handleNavigate(item.id, item.status)}
                      className={`flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2.5 transition-colors ${
                        isActive
                          ? 'cursor-default bg-[var(--color-cyan-soft)] text-[var(--color-cyan)]'
                          : isLocked
                            ? 'cursor-not-allowed text-[var(--color-muted)] opacity-60'
                            : 'cursor-pointer text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]'
                      }`}
                    >
                      {isActive ? (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-cyan)] text-white">
                          <Play size={16} strokeWidth={1.5} aria-hidden="true" />
                        </span>
                      ) : isCompleted ? (
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-success-soft)] text-[var(--color-success)]">
                          <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="h-5 w-5 shrink-0 rounded-full border border-[var(--color-line)]" />
                      )}
                      <span className="line-clamp-2 text-sm">{item.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </aside>

      <div ref={contentScrollerRef} className="min-w-0 flex-1 xl:max-h-[80vh] xl:overflow-y-auto">
        <div className="mx-auto max-w-3xl px-6 py-10 pb-16">
          {lessonAccessError && (
            <div role="status" className="mb-6 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4 text-sm text-[var(--color-secondary)]">
              {lessonAccessError}
            </div>
          )}

          <div className="mb-2 flex items-center gap-2 text-xs text-[var(--color-muted)]">
            <button type="button" onClick={() => router.push('/student/courses')} className="transition-colors hover:text-[var(--color-accent)]">
              {lesson.chapter}
            </button>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
            <span className="text-[var(--color-accent)]">{lesson.title}</span>
          </div>

          <h1 className="mb-3 text-2xl font-medium text-[var(--color-ink)]">{lesson.title}</h1>

          <div className="mb-8 flex flex-wrap items-center gap-4 text-xs">
            <span className="flex items-center gap-2 text-[var(--color-secondary)]">
              <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
              {lesson.duration > 0 ? `${lesson.duration} phút` : 'Chưa đặt thời lượng'}
            </span>
            <span className="rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-2.5 py-1 text-[var(--color-accent)]">
              {lesson.difficulty === 'Beginner' ? 'Cơ bản' : lesson.difficulty === 'Intermediate' ? 'Trung bình' : 'Nâng cao'}
            </span>
          </div>

          {availableContentTabs.length > 0 ? (
            <section className="mb-8">
              <div
                role="tablist"
                aria-label="Nội dung bài học"
                className="mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-1"
              >
                {availableContentTabs.map(tab => {
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      id={`lesson-tab-${tab.id}`}
                      type="button"
                      role="tab"
                      aria-selected={activeContentTab === tab.id}
                      aria-controls="lesson-content-panel"
                      onClick={() => setSelectedContentTab({ lessonId: lesson.id, tab: tab.id })}
                      className={`inline-flex items-center gap-2 rounded-[var(--radius-control)] px-4 py-2 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent-line)] ${
                        activeContentTab === tab.id
                          ? 'bg-[var(--color-surface)] text-[var(--color-ink)]'
                          : 'text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      <TabIcon size={16} strokeWidth={1.5} aria-hidden="true" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div
                id="lesson-content-panel"
                role="tabpanel"
                aria-labelledby={`lesson-tab-${activeContentTab}`}
              >
                {activeContentTab === 'video' && (
                  <div className="aspect-video overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[#1c2420]">
                    {videoPresentation?.type === 'file' ? (
                      <video
                        src={videoPresentation.src}
                        controls
                        playsInline
                        preload="metadata"
                        className="h-full w-full"
                      >
                        Trình duyệt không hỗ trợ phát video này.
                      </video>
                    ) : videoPresentation ? (
                      <iframe
                        title={`Video bài học: ${lesson.title}`}
                        src={videoPresentation.src}
                        className="h-full w-full"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                      />
                    ) : lesson.videoUrl ? (
                      <div className="flex h-full items-center justify-center p-4 text-center text-sm text-[#d9e5dd]">
                        <p>
                          Không thể nhúng liên kết video này.{' '}
                          <a href={lesson.videoUrl} target="_blank" rel="noopener noreferrer" className="underline">
                            Mở video trong tab mới
                          </a>
                        </p>
                      </div>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-[#d9e5dd]">
                        Video đang được cập nhật
                      </div>
                    )}
                  </div>
                )}

                {activeContentTab === 'slide' && lesson.hasSlide && lesson.slideUrl && (
                  <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-base font-medium text-[var(--color-ink)]">Slide bài học</h2>
                      <div className="flex flex-wrap items-center gap-3">
                        {lesson.slideOriginalUrl && (
                          <button
                            type="button"
                            onClick={() => void downloadOriginalSlide()}
                            className="text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
                          >
                            Tải PowerPoint gốc
                          </button>
                        )}
                        {!lesson.slideOriginalUrl && (
                          <a
                            href={lesson.slideUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sm text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]"
                          >
                            Mở hoặc tải PDF
                          </a>
                        )}
                      </div>
                    </div>
                    {slideError?.lessonId === lesson.id && slideError.slideUrl === lesson.slideUrl ? (
                      <p role="alert" className="rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-4 text-sm text-[var(--color-secondary)]">{slideError.message}</p>
                    ) : !lesson.slideUrl.startsWith('/api/student/lesson/') ? (
                      <iframe
                        title={`Slide bài học: ${lesson.title}`}
                        src={lesson.slideUrl}
                        className="h-[520px] w-full rounded-[var(--radius-control)] border border-[var(--color-line)]"
                      />
                    ) : slidePreview?.lessonId === lesson.id && slidePreview.slideUrl === lesson.slideUrl ? (
                      <iframe
                        title={`Slide bài học: ${lesson.title}`}
                        src={slidePreview.url}
                        className="h-[520px] w-full rounded-[var(--radius-control)] border border-[var(--color-line)]"
                      />
                    ) : (
                      <p className="py-12 text-center text-sm text-[var(--color-muted)]">Đang tải bản xem trước slide</p>
                    )}
                  </div>
                )}

                {activeContentTab === 'document' && (
                  <article
                    className="min-h-64 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-sm leading-relaxed text-[var(--color-secondary)] sm:p-8
                    [&>h1]:mt-6 [&>h1]:mb-4 [&>h1]:text-2xl [&>h1]:font-medium [&>h1]:text-[var(--color-ink)] first:[&>h1]:mt-0
                    [&>h2]:mt-5 [&>h2]:mb-3 [&>h2]:text-lg [&>h2]:font-medium [&>h2]:text-[var(--color-ink)] first:[&>h2]:mt-0
                    [&>h3]:mt-4 [&>h3]:mb-2 [&>h3]:text-base [&>h3]:font-medium [&>h3]:text-[var(--color-ink)]
                    [&>p]:mb-4 last:[&>p]:mb-0
                    [&>ul]:mb-4 [&>ul]:list-disc [&>ul]:pl-6 [&>ul>li]:mb-1
                    [&>ol]:mb-4 [&>ol]:list-decimal [&>ol]:pl-6 [&>ol>li]:mb-1
                    [&>strong]:font-medium [&>strong]:text-[var(--color-ink)]
                    [&>a]:text-[var(--color-accent)] [&>a]:underline hover:[&>a]:text-[var(--color-accent-hover)]"
                    dangerouslySetInnerHTML={{
                      __html: lesson.articleContent
                        ? sanitizeLessonContent(lesson.articleContent)
                        : "<p class='text-[var(--color-muted)]'>Giảng viên chưa soạn nội dung cho tài liệu này.</p>",
                    }}
                  />
                )}
              </div>
            </section>
          ) : (
            <div className="mb-8 rounded-[var(--radius-card)] border border-dashed border-[var(--color-line)] p-8 text-center text-sm text-[var(--color-muted)]">
              Bài học chưa có video, slide hoặc tài liệu.
            </div>
          )}

          {lesson.objectives && (
            <section className="mb-8 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
              <div className="mb-4 flex items-center gap-2">
                <Target size={16} strokeWidth={1.5} className="text-[var(--color-accent)]" aria-hidden="true" />
                <h3 className="text-base font-medium text-[var(--color-ink)]">Mục tiêu bài học</h3>
              </div>
              <div className="flex flex-col gap-3">
                {(() => {
                  try {
                    const parsedObjectives = JSON.parse(lesson.objectives);
                    const list = Array.isArray(parsedObjectives) ? parsedObjectives : lesson.objectives.split('\n');
                    return list.map((obj, idx) => {
                      if (!obj.trim()) return null;
                      return (
                        <div key={idx} className="flex items-start gap-3">
                          <ArrowRight size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
                          <span className="text-sm leading-6 text-[var(--color-secondary)]">{obj}</span>
                        </div>
                      );
                    });
                  } catch {
                    return lesson.objectives.split('\n').map((obj, idx) => {
                      if (!obj.trim()) return null;
                      return (
                        <div key={idx} className="flex items-start gap-3">
                          <ArrowRight size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
                          <span className="text-sm leading-6 text-[var(--color-secondary)]">{obj}</span>
                        </div>
                      );
                    });
                  }
                })()}
              </div>
            </section>
          )}

          {lesson.codeExample && (
            <section className="my-8">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-base font-medium text-[var(--color-ink)]">Ví dụ code</h3>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(lesson.codeExample || '');
                    alert('Đã copy code');
                  }}
                  className="inline-flex items-center gap-2 text-xs text-[var(--color-secondary)] transition-colors hover:text-[var(--color-ink)]"
                >
                  <Copy size={16} strokeWidth={1.5} aria-hidden="true" />
                  Sao chép code
                </button>
              </div>
              <div className="overflow-x-auto rounded-[var(--radius-card)] bg-[#1c2420] p-5 font-mono text-sm leading-relaxed text-[#d9e5dd]">
                <p className="mb-3 flex items-center gap-2 text-xs text-[#8fa79a]">
                  <span aria-hidden="true">&gt;&gt;&gt;</span>
                  Python
                </p>
                <pre className="whitespace-pre-wrap">{lesson.codeExample}</pre>
              </div>
            </section>
          )}

          <div className="mt-12 flex flex-wrap items-center gap-3 border-t border-[var(--color-line)] pt-8">
            <button
              type="button"
              onClick={() => void handleCompleteLesson()}
              disabled={completing || course.chapters.some(chapter => chapter.lessons.some(item => item.id === lesson.id && item.status === 'completed'))}
              className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
              {completing ? 'Đang lưu' : course.chapters.some(chapter => chapter.lessons.some(item => item.id === lesson.id && item.status === 'completed')) ? 'Đã hoàn thành' : 'Đánh dấu hoàn thành'}
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-2.5 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
            >
              <Code2 size={16} strokeWidth={1.5} aria-hidden="true" />
              Luyện tập topic này
            </button>
          </div>
        </div>
      </div>

      <aside className="flex w-full flex-col border-t border-[var(--color-line)] bg-[var(--color-page)] xl:w-72 xl:max-h-[80vh] xl:shrink-0 xl:overflow-y-auto xl:border-l xl:border-t-0">
        <div className="flex flex-col gap-8 p-6">
          <section>
            <h3 className="text-base font-medium text-[var(--color-ink)]">Tiến độ của bạn</h3>
            <div className="mt-4 flex flex-col gap-4">
              <div>
                <div className="mb-2 flex items-center justify-between text-xs text-[var(--color-secondary)]">
                  <span>Khóa học này</span>
                  <span className="tabular-nums text-[var(--color-accent)]">{course.progressPercent}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-line)]">
                  <div className={`h-full rounded-full ${course.completed ? 'bg-[var(--color-success)]' : 'bg-[var(--color-cyan)]'}`} style={{ width: `${course.progressPercent}%` }} />
                </div>
              </div>
              <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2 text-xs text-[var(--color-secondary)]">
                <span>Bài học hoàn thành</span>
                <span className="tabular-nums text-[var(--color-success)]">{course.completedCount}/{course.totalLessons}</span>
              </div>
              {course.courseCompletion && (
                <div className="flex flex-col gap-2 text-xs text-[var(--color-secondary)]">
                  <div className="flex items-center justify-between">
                    <span>Quiz đạt</span>
                    <span className="tabular-nums text-[var(--color-violet)]">{course.courseCompletion.quizzes.passed ?? 0}/{course.courseCompletion.quizzes.total}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Bài tập đạt</span>
                    <span className="tabular-nums text-[var(--color-cyan)]">{course.courseCompletion.exercises.passed ?? 0}/{course.courseCompletion.exercises.total}</span>
                  </div>
                  {course.completed && (
                    <span className="text-[var(--color-success)]">Đã hoàn thành khóa học</span>
                  )}
                </div>
              )}
            </div>
          </section>

          {lesson.exercises && lesson.exercises.length > 0 && (
            <section>
              <h3 className="text-base font-medium text-[var(--color-ink)]">Bài tập liên quan</h3>
              <div className="mt-4 flex flex-col gap-2">
                {lesson.exercises.map((ex) => (
                  <div
                    key={ex.id}
                    onClick={() => router.push(`/student/exercises/${ex.id}`)}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-3 transition-colors hover:border-[var(--color-accent-line)]"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-cyan-soft)] text-[var(--color-cyan)]">
                        <Code2 size={16} strokeWidth={1.5} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <h4 className="line-clamp-1 text-sm text-[var(--color-ink)]">{ex.title}</h4>
                        <span className="mt-1 inline-block rounded-full bg-[var(--color-surface-hover)] px-2 py-0.5 text-xs text-[var(--color-secondary)]">
                          {ex.difficultyLevel === 1 ? 'Dễ' : ex.difficultyLevel === 2 ? 'Trung bình' : 'Khó'}
                        </span>
                      </div>
                    </div>
                    <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" aria-hidden="true" />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles size={16} strokeWidth={1.5} className="text-[var(--color-violet)]" aria-hidden="true" />
              <h3 className="text-sm font-medium text-[var(--color-ink)]">Gợi ý tiếp theo</h3>
            </div>
            <p className="text-xs leading-6 text-[var(--color-secondary)]">
              Sau bài này, bạn nên làm bài tập liên quan để củng cố kiến thức trước khi tiếp tục.
            </p>
            <Link href="/student/learning-path" className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface)]">
              <Route size={16} strokeWidth={1.5} aria-hidden="true" />
              Xem lộ trình học tập
            </Link>
          </section>

          {nextLesson && (
            <section>
              <h3 className="mb-3 text-sm font-medium text-[var(--color-ink)]">Bước tiếp theo</h3>
              <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
                <h4 className="line-clamp-1 text-sm font-medium text-[var(--color-ink)]">{nextLesson.title}</h4>
                <p className="mt-2 flex items-center gap-2 text-xs text-[var(--color-muted)]">
                  <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                  {nextLesson.duration}
                </p>
                <button
                  type="button"
                  onClick={() => handleNavigate(nextLesson.id, nextLesson.status)}
                  className="mt-4 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] py-2 text-xs text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface)]"
                >
                  Xem bài tiếp theo
                </button>
              </div>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
