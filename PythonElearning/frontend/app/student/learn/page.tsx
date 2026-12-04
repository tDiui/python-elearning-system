"use client";

import { Suspense, useState, useEffect } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Code2,
  FileText,
  Presentation,
  Sparkles,
  Video,
} from 'lucide-react';
import sanitizeHtml from 'sanitize-html';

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

type LessonData = {
  id: number;
  title: string;
  chapter: string;
  duration: number;
  difficulty: string;
  hasVideo: boolean;
  videoUrl: string | null;
  hasSlide: boolean;
  slideUrl: string | null;
  hasArticle: boolean;
  articleContent: string | null;
};

function LearnPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  const lessonId = searchParams.get('id') || '1';

  const [lessonData, setLessonData] = useState<LessonData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'video' | 'slide' | 'article'>('article');

  useEffect(() => {
    const fetchLesson = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch(`http://localhost:5000/api/student/learn?id=${lessonId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        const result = await response.json();

        if (result.success && result.data) {
          setLessonData(result.data);

          if (result.data.hasVideo) setActiveTab('video');
          else if (result.data.hasSlide) setActiveTab('slide');
          else setActiveTab('article');
        }
      } catch (error) {
        console.error('Lỗi tải bài học:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchLesson();
  }, [lessonId, router]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-sm text-[var(--color-secondary)]">Đang chuẩn bị bài học</div>
      </div>
    );
  }

  if (!lessonData) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col items-center rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[var(--radius-card)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
          <FileText size={18} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <h2 className="text-lg font-medium text-[var(--color-ink)]">Không tìm thấy bài học</h2>
        <p className="mt-2 max-w-md text-sm text-[var(--color-secondary)]">
          Bài học bạn yêu cầu không tồn tại hoặc chưa được cập nhật dữ liệu vào hệ thống.
        </p>
        <Link href="/student/courses" className="mt-6 inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
          Quay lại danh sách khóa học
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 pb-12 lg:flex-row">
      <div className="flex min-w-0 flex-1 flex-col rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] lg:flex-row">
        <div className="flex w-full flex-col border-b border-[var(--color-line)] lg:w-56 lg:shrink-0 lg:border-b-0 lg:border-r">
          <div className="border-b border-[var(--color-line)] bg-[var(--color-surface-hover)] p-4">
            <p className="text-xs text-[var(--color-muted)]">{lessonData.chapter}</p>
            <h3 className="mt-1 truncate text-sm font-medium text-[var(--color-ink)]" title={lessonData.chapter}>{lessonData.title}</h3>
          </div>
          <div className="flex-1 p-2">
            <div className="flex items-center gap-3 rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] p-2.5 text-sm text-[var(--color-accent)]">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-white">
                <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <span className="truncate">{lessonData.title}</span>
            </div>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-[var(--color-line)] p-6">
            <div className="mb-2 flex items-center gap-2 text-xs text-[var(--color-muted)]">
              <span>{lessonData.chapter}</span>
              <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
              <span className="text-[var(--color-accent)]">{lessonData.title}</span>
            </div>
            <h1 className="mb-3 text-2xl font-medium text-[var(--color-ink)]">{lessonData.title}</h1>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="flex items-center gap-2 text-[var(--color-secondary)]">
                <Clock3 size={16} strokeWidth={1.5} aria-hidden="true" />
                {lessonData.duration > 0 ? `${lessonData.duration} phút` : 'Chưa đặt thời lượng'}
              </span>
              <span className="rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-2.5 py-1 text-[var(--color-accent)]">
                {lessonData.difficulty}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 border-b border-[var(--color-line)] bg-[var(--color-surface-hover)] px-6">
            {lessonData.hasVideo && (
              <button
                type="button"
                onClick={() => setActiveTab('video')}
                className={`flex items-center gap-2 border-b-2 py-3 text-sm transition-colors ${
                  activeTab === 'video'
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Video size={16} strokeWidth={1.5} aria-hidden="true" />
                Video
              </button>
            )}
            {lessonData.hasSlide && (
              <button
                type="button"
                onClick={() => setActiveTab('slide')}
                className={`flex items-center gap-2 border-b-2 py-3 text-sm transition-colors ${
                  activeTab === 'slide'
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Presentation size={16} strokeWidth={1.5} aria-hidden="true" />
                Slide
              </button>
            )}
            {lessonData.hasArticle && (
              <button
                type="button"
                onClick={() => setActiveTab('article')}
                className={`flex items-center gap-2 border-b-2 py-3 text-sm transition-colors ${
                  activeTab === 'article'
                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'border-transparent text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                }`}
              >
                <FileText size={16} strokeWidth={1.5} aria-hidden="true" />
                Tài liệu
              </button>
            )}
          </div>

          <div className="flex-1 bg-[var(--color-page)] p-6">
            {activeTab === 'video' && lessonData.videoUrl && (
              <div className="aspect-video w-full overflow-hidden rounded-[var(--radius-card)] bg-[#1c2420]">
                <video controls className="h-full w-full object-contain" src={lessonData.videoUrl}>
                  Trình duyệt của bạn không hỗ trợ thẻ video.
                </video>
              </div>
            )}

            {activeTab === 'slide' && lessonData.slideUrl && (
              <div className="h-full min-h-96 w-full overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
                <iframe
                  src={lessonData.slideUrl}
                  className="h-full w-full"
                  allowFullScreen
                  title={`Slide bài học: ${lessonData.title}`}
                />
              </div>
            )}

            {activeTab === 'article' && lessonData.articleContent && (
              <div
                className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-sm leading-7 text-[var(--color-secondary)] [&>h1]:mb-4 [&>h1]:text-2xl [&>h1]:font-medium [&>h1]:text-[var(--color-ink)] [&>h2]:mb-3 [&>h2]:text-lg [&>h2]:font-medium [&>h2]:text-[var(--color-ink)] [&>h3]:mb-2 [&>h3]:text-base [&>h3]:font-medium [&>h3]:text-[var(--color-ink)] [&>p]:mb-4 [&>ul]:mb-4 [&>ul]:list-disc [&>ul]:pl-6 [&>a]:text-[var(--color-accent)] [&>a]:underline"
                dangerouslySetInnerHTML={{ __html: sanitizeLessonContent(lessonData.articleContent) }}
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-line)] bg-[var(--color-surface)] p-4">
            <button type="button" className="inline-flex items-center gap-2 text-sm text-[var(--color-secondary)] transition-colors hover:text-[var(--color-ink)]">
              <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              Bài trước
            </button>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]">
                <Code2 size={16} strokeWidth={1.5} aria-hidden="true" />
                Luyện tập topic này
              </button>
              <button type="button" className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-6 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
                <CheckCircle2 size={16} strokeWidth={1.5} aria-hidden="true" />
                Đánh dấu hoàn thành
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex w-full flex-col gap-6 lg:w-72 lg:shrink-0">
        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <h3 className="text-base font-medium text-[var(--color-ink)]">Thông tin bài học</h3>
          <div className="mt-4 flex flex-col gap-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--color-secondary)]">Thời lượng</span>
              <span className="tabular-nums text-[var(--color-ink)]">
                {lessonData.duration > 0 ? `${lessonData.duration} phút` : 'Chưa đặt'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[var(--color-secondary)]">Độ khó</span>
              <span className="text-[var(--color-ink)]">{lessonData.difficulty}</span>
            </div>
          </div>
        </section>

        <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-5">
          <h3 className="flex items-center gap-2 text-sm font-medium text-[var(--color-ink)]">
            <Sparkles size={16} strokeWidth={1.5} className="text-[var(--color-accent)]" aria-hidden="true" />
            Gợi ý tiếp theo
          </h3>
          <p className="mt-3 text-xs leading-6 text-[var(--color-secondary)]">
            Hoàn thành bài học để có thêm gợi ý phù hợp với tiến độ của bạn.
          </p>
        </section>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-sm text-[var(--color-secondary)]">Đang tải bài học</div>}>
      <LearnPageContent />
    </Suspense>
  );
}
