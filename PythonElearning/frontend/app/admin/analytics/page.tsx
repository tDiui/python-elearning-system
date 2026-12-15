"use client";

import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  BookOpen,
  CheckCircle2,
  Clock3,
  Download,
  GraduationCap,
  Printer,
  RefreshCw,
  Users
} from 'lucide-react';

type Period = 'week' | 'month' | 'year';
type TrendPoint = {
  key: string;
  label: string;
  enrollments: number;
  learningActivities: number;
  quizAttempts: number;
  aiRoadmaps: number;
};
type AnalyticsData = {
  period: Period;
  range: { start: string; end: string };
  selectedCourseId: number | null;
  courses: { id: number; title: string }[];
  summary: {
    users: { total: number; administrators: number; instructors: number; students: number };
    courses: { total: number; published: number };
    enrollments: number;
    activeEnrollments: number;
    completedEnrollments: number;
    completionRate: number;
    learningActivities: number;
    quizzes: number;
    quizAttempts: number;
    aiRoadmaps: number;
  };
  telemetry?: {
    available: boolean;
    totalRequests: number;
    avgResponseMs: number;
    errorCount: number;
    startedAt: string | null;
  };
  trend: TrendPoint[];
};
type ApiResponse<T> = { success: boolean; message?: string; data: T };
type DetailMetric = 'users' | 'courses' | 'enrollments' | 'activities' | 'quizzes' | 'quizAttempts' | 'aiRoadmaps';
type AnalyticsDetail = {
  metric: DetailMetric;
  page: number;
  pageSize: number;
  total: number;
  columns: Array<{ key: string; label: string }>;
  items: Array<Record<string, string | number | null>>;
};

const periodLabels: Record<Period, string> = {
  week: '7 ngày gần đây',
  month: '30 ngày gần đây',
  year: '12 tháng gần đây'
};

const cardClass = 'rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6';
const controlClass = 'rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]';
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-60';

async function adminRequest<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');

  const response = await fetch(`http://localhost:5000/api/admin${path}`, {
    ...init,
    headers: {
      Authorization: ['Bearer', token].join(' '),
      ...init?.headers
    }
  });
  const payload = await response.json() as ApiResponse<T>;
  if (!response.ok || !payload.success) {
    throw new Error(payload.message || 'Không thể tải dữ liệu Analytics.');
  }
  return payload;
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  onClick,
  tone = 'text-[var(--color-admin)]'
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: typeof Users;
  onClick?: () => void;
  tone?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`${cardClass} flex w-full flex-col gap-2 text-left transition-colors hover:border-[var(--color-accent-line)] disabled:cursor-default disabled:hover:border-[var(--color-line)]`}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-[var(--color-secondary)]">{label}</p>
        <Icon size={18} strokeWidth={1.5} className={`shrink-0 ${tone}`} />
      </div>
      <p className="text-2xl font-medium text-[var(--color-ink)]">{value}</p>
      <p className="text-xs text-[var(--color-muted)]">{detail}</p>
      {onClick && <span className="mt-auto text-xs text-[var(--color-accent)]">Xem chi tiết</span>}
    </button>
  );
}

function TrendChart({
  title,
  points,
  metric,
  period,
  lead = false,
  toneClass = 'bg-[var(--color-admin)]'
}: {
  title: string;
  points: TrendPoint[];
  metric: keyof Pick<TrendPoint, 'enrollments' | 'learningActivities' | 'quizAttempts' | 'aiRoadmaps'>;
  period: Period;
  lead?: boolean;
  toneClass?: string;
}) {
  const values = points.map((point) => point[metric]);
  const maximum = Math.max(...values, 1);
  const total = values.reduce((sum, value) => sum + value, 0);
  const step = period === 'month' ? 5 : 1;
  const barColor = toneClass;

  return (
    <section className={`${cardClass}${lead ? ' xl:col-span-3' : ''}`}>
      <div className="mb-6 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-medium text-[var(--color-ink)]">{title}</h2>
          <p className="mt-1 font-mono text-xs text-[var(--color-muted)]">Tổng trong kỳ: {total.toLocaleString('vi-VN')}</p>
        </div>
      </div>
      {total === 0 ? (
        <div className="flex h-36 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-sm text-[var(--color-secondary)]">
          Chưa có dữ liệu trong khoảng thời gian này.
        </div>
      ) : (
        <div role="img" aria-label={`${title} theo ${period === 'year' ? 'tháng' : 'ngày'}`} className="relative flex h-36 items-end gap-1 border-b border-[var(--color-line)] px-1">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col">
            <div className="h-1/3 border-b border-[var(--color-line)]" />
            <div className="h-1/3 border-b border-[var(--color-line)]" />
            <div className="h-1/3" />
          </div>
          {points.map((point) => {
            const value = point[metric];
            const height = value === 0 ? 2 : Math.max(8, (value / maximum) * 100);
            return (
              <div key={point.key} className="relative z-10 flex h-full min-w-0 flex-1 flex-col justify-end">
                <div
                  title={`${point.label}: ${value.toLocaleString('vi-VN')}`}
                  className={`w-full rounded-t-[var(--radius-control)] ${barColor} ${lead ? '' : 'opacity-70'}`}
                  style={{ height: `${height}%`, minHeight: value === 0 ? 2 : undefined }}
                />
              </div>
            );
          })}
        </div>
      )}
      <div className="mt-2 flex justify-between font-mono text-[10px] text-[var(--color-muted)]" aria-hidden="true">
        {points.filter((_, index) => index % step === 0 || index === points.length - 1).map((point) => (
          <span key={point.key}>{point.label}</span>
        ))}
      </div>
    </section>
  );
}

export default function AdminAnalyticsPage() {
  const [period, setPeriod] = useState<Period>('month');
  const [courseId, setCourseId] = useState('all');
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [detailMetric, setDetailMetric] = useState<DetailMetric | null>(null);
  const [detailPage, setDetailPage] = useState(1);
  const [detailData, setDetailData] = useState<AnalyticsDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [exportingDetail, setExportingDetail] = useState(false);
  const detailsTableRef = useRef<HTMLDetailsElement | null>(null);

  const escapeCsvCell = (value: string | number | null | undefined) => {
    const str = String(value ?? '');
    const safe = /^[=+\-@]/.test(str) && Number.isNaN(Number(str)) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const downloadCsvFile = (filename: string, rows: Array<Array<string | number | null | undefined>>) => {
    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportAnalyticsSummaryCsv = () => {
    if (!data) return;
    const selectedCourseTitle = courseId === 'all'
      ? 'Tất cả khóa học'
      : data.courses.find((c) => String(c.id) === courseId)?.title || courseId;
    const rows: Array<Array<string | number>> = [
      ['BÁO CÁO PHÂN TÍCH HỆ THỐNG PYLEARN AI'],
      ['Kỳ thống kê', periodLabels[period]],
      ['Phạm vi khóa học', selectedCourseTitle],
      ['Từ ngày', new Date(data.range.start).toLocaleDateString('vi-VN'), 'Đến ngày', new Date(data.range.end).toLocaleDateString('vi-VN')],
      [],
      ['CHỈ SỐ TỔNG HỢP', 'Giá trị'],
      ['Tổng người dùng', data.summary.users.total],
      ['Học viên / Giảng viên / Quản trị viên', `${data.summary.users.students} / ${data.summary.users.instructors} / ${data.summary.users.administrators}`],
      ['Khóa học đang hoạt động / Tổng khóa học', `${data.summary.courses.published} / ${data.summary.courses.total}`],
      ['Lượt đăng ký trong kỳ', data.summary.enrollments],
      ['Tỷ lệ hoàn thành', `${data.summary.completionRate}% (${data.summary.completedEnrollments}/${data.summary.activeEnrollments})`],
      ['Hoạt động học tập trong kỳ', data.summary.learningActivities],
      ['Tổng số bài kiểm tra', data.summary.quizzes],
      ['Lượt làm bài kiểm tra trong kỳ', data.summary.quizAttempts],
      ['Lượt sử dụng AI Lộ trình trong kỳ', data.summary.aiRoadmaps],
      ...(data.telemetry?.available
        ? [
            ['Lượt truy cập API phiên hiện tại', data.telemetry.totalRequests],
            ['Hiệu suất phản hồi API trung bình (ms)', data.telemetry.avgResponseMs],
          ]
        : []),
      [],
      ['XU HƯỚNG THEO THỜI GIAN'],
      ['Thời điểm', 'Lượt đăng ký', 'Hoạt động học tập', 'Lượt làm quiz', 'Lượt dùng AI'],
      ...data.trend.map((point) => [
        point.label,
        point.enrollments,
        point.learningActivities,
        point.quizAttempts,
        point.aiRoadmaps,
      ]),
    ];
    downloadCsvFile(`phan-tich-he-thong-${period}.csv`, rows);
  };

  const exportDetailCsv = async () => {
    if (!detailMetric) return;
    setExportingDetail(true);
    try {
      const query = new URLSearchParams({
        metric: detailMetric,
        period,
        page: '1',
        export: '1',
      });
      if (courseId !== 'all') query.set('courseId', courseId);
      const result = await adminRequest<AnalyticsDetail>(`/analytics/details?${query.toString()}`);
      const payload = result.data;
      const header = payload.columns.map((col) => col.label);
      const body = payload.items.map((item) =>
        payload.columns.map((col) => {
          const val = item[col.key];
          if (val === null || val === '') return '';
          if (typeof val === 'string' && /At$|Date$/.test(col.key) && !Number.isNaN(Date.parse(val))) {
            return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(val));
          }
          return val;
        })
      );
      downloadCsvFile(`chi-tiet-${detailMetric}-${period}.csv`, [header, ...body]);
    } catch (exportErr) {
      setDetailError(exportErr instanceof Error ? exportErr.message : 'Không thể xuất file CSV chi tiết.');
    } finally {
      setExportingDetail(false);
    }
  };

  const handlePrintPdf = () => {
    if (detailsTableRef.current) {
      detailsTableRef.current.open = true;
    }
    window.setTimeout(() => window.print(), 50);
  };

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ period });
    if (courseId !== 'all') query.set('courseId', courseId);

    const fetchAnalytics = async () => {
      try {
        const result = await adminRequest<AnalyticsData>(`/analytics?${query.toString()}`);
        if (controller.signal.aborted) return;
        setData(result.data);
        setUpdatedAt(new Date());
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Lỗi tải Analytics quản trị:', loadError);
        setError(loadError instanceof Error ? loadError.message : 'Không thể tải dữ liệu Analytics.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void fetchAnalytics();
    return () => controller.abort();
  }, [period, courseId, refreshKey]);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState !== 'visible') return;
      setLoading(true);
      setError('');
      setRefreshKey((key) => key + 1);
    };

    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => document.removeEventListener('visibilitychange', refreshWhenVisible);
  }, []);

  useEffect(() => {
    if (!detailMetric) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      metric: detailMetric,
      period,
      page: String(detailPage)
    });
    if (courseId !== 'all') query.set('courseId', courseId);

    const fetchDetails = async () => {
      setDetailLoading(true);
      setDetailError('');
      try {
        const result = await adminRequest<AnalyticsDetail>(`/analytics/details?${query.toString()}`, {
          signal: controller.signal
        });
        if (!controller.signal.aborted) setDetailData(result.data);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Lỗi tải chi tiết Analytics:', loadError);
        setDetailError(loadError instanceof Error ? loadError.message : 'Không thể tải dữ liệu chi tiết.');
      } finally {
        if (!controller.signal.aborted) setDetailLoading(false);
      }
    };

    void fetchDetails();
    return () => controller.abort();
  }, [detailMetric, detailPage, period, courseId]);

  const openDetails = (metric: DetailMetric) => {
    setDetailData(null);
    setDetailPage(1);
    setDetailError('');
    setDetailMetric(metric);
  };

  const summary = data?.summary;
  const detailScope = detailMetric === 'users'
    ? 'Danh sách người dùng hiện tại trên toàn hệ thống'
    : detailMetric === 'courses'
      ? 'Danh sách khóa học hiện tại theo bộ lọc'
      : detailMetric === 'quizzes'
        ? 'Bài kiểm tra hiện có theo khóa học được chọn'
        : 'Dữ liệu theo bộ lọc thời gian và khóa học hiện tại';
  const cards = [
    {
      label: 'Tổng người dùng',
      value: summary?.users.total.toLocaleString('vi-VN') ?? '—',
      detail: `${summary?.users.students ?? 0} học viên · ${summary?.users.instructors ?? 0} giảng viên · ${summary?.users.administrators ?? 0} quản trị viên`,
      icon: Users,
      tone: 'text-[var(--color-admin)]',
      onClick: () => openDetails('users')
    },
    {
      label: 'Khóa học đang hoạt động',
      value: summary?.courses.published.toLocaleString('vi-VN') ?? '—',
      detail: `Trong tổng số ${summary?.courses.total.toLocaleString('vi-VN') ?? 0} khóa học`,
      icon: BookOpen,
      tone: 'text-[var(--color-success)]',
      onClick: () => openDetails('courses')
    },
    {
      label: 'Lượt đăng ký trong kỳ',
      value: summary?.enrollments.toLocaleString('vi-VN') ?? '—',
      detail: periodLabels[period],
      icon: GraduationCap,
      tone: 'text-[var(--color-cyan)]',
      onClick: () => openDetails('enrollments')
    },
    {
      label: 'Tỷ lệ hoàn thành',
      value: `${summary?.completionRate ?? 0}%`,
      detail: `${summary?.completedEnrollments.toLocaleString('vi-VN') ?? 0} / ${summary?.activeEnrollments.toLocaleString('vi-VN') ?? 0} lượt đăng ký đang học hoàn thành`,
      icon: CheckCircle2,
      tone: 'text-[var(--color-success)]',
      onClick: () => openDetails('enrollments')
    }
  ];

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 pb-10">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs text-[var(--color-muted)]">Quản trị <span className="text-[var(--color-accent)]">› Phân tích</span></p>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Phân tích hệ thống</h1>
          <p className="mt-1 text-sm text-[var(--color-secondary)]">Theo dõi người dùng, khóa học và hoạt động học tập từ dữ liệu hệ thống.</p>
          {updatedAt && <p className="mt-2 font-mono text-xs text-[var(--color-muted)]">Cập nhật lúc {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(updatedAt)}</p>}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setError('');
              setRefreshKey((key) => key + 1);
            }}
            disabled={loading}
            className={secondaryButton}
          >
            <RefreshCw size={16} strokeWidth={1.5} className={loading ? 'animate-spin' : ''} />
            Làm mới
          </button>
          <button
            type="button"
            onClick={exportAnalyticsSummaryCsv}
            disabled={!data}
            className={primaryButton}
          >
            <Download size={16} strokeWidth={1.5} />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            disabled={!data}
            className={secondaryButton}
          >
            <Printer size={16} strokeWidth={1.5} />
            Xuất PDF
          </button>
        </div>
      </header>

      <section aria-label="Bộ lọc Analytics" className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 sm:flex-row sm:items-end print:hidden">
        <label className="flex flex-1 flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
          Khoảng thời gian
          <select
            value={period}
            onChange={(event) => {
              setLoading(true);
              setError('');
              setPeriod(event.target.value as Period);
            }}
            className={controlClass}
          >
            <option value="week">7 ngày gần đây</option>
            <option value="month">30 ngày gần đây</option>
            <option value="year">12 tháng gần đây</option>
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
          Khóa học
          <select
            value={courseId}
            onChange={(event) => {
              setLoading(true);
              setError('');
              setCourseId(event.target.value);
            }}
            className={controlClass}
          >
            <option value="all">Tất cả khóa học</option>
            {data?.courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
          </select>
        </label>
        <p className="font-mono text-xs text-[var(--color-muted)] sm:pb-2.5">
          {data?.range.start && data.range.end
            ? `${new Intl.DateTimeFormat('vi-VN').format(new Date(data.range.start))} – ${new Intl.DateTimeFormat('vi-VN').format(new Date(data.range.end))}`
            : 'Đang chuẩn bị khoảng thời gian...'}
        </p>
      </section>

      {error && (
        <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--color-danger-line)] bg-[var(--color-danger-soft)] px-4 py-3 text-sm text-[var(--color-danger)]">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex min-h-64 items-center justify-center text-sm text-[var(--color-secondary)]">
          <span className="flex items-center gap-2"><RefreshCw size={16} strokeWidth={1.5} className="animate-spin" /> Đang tải số liệu Analytics...</span>
        </div>
      ) : data ? (
        <>
          {loading && <p role="status" className="text-xs text-[var(--color-admin)]">Đang cập nhật dữ liệu…</p>}

          <section aria-label="Chỉ số tổng quan" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((card) => <MetricCard key={card.label} {...card} />)}
          </section>

          <section aria-label="Chỉ số hoạt động" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Hoạt động học tập"
              value={summary?.learningActivities.toLocaleString('vi-VN') ?? 0}
              detail={periodLabels[period]}
              icon={Activity}
              tone="text-[var(--color-cyan)]"
              onClick={() => openDetails('activities')}
            />
            <MetricCard
              label="Bài kiểm tra"
              value={summary?.quizzes.toLocaleString('vi-VN') ?? 0}
              detail="Tổng số quiz hiện có"
              icon={BookOpen}
              tone="text-[var(--color-violet)]"
              onClick={() => openDetails('quizzes')}
            />
            <MetricCard
              label="Lượt làm bài kiểm tra"
              value={summary?.quizAttempts.toLocaleString('vi-VN') ?? 0}
              detail={periodLabels[period]}
              icon={CheckCircle2}
              tone="text-[var(--color-success)]"
              onClick={() => openDetails('quizAttempts')}
            />
            <MetricCard
              label="Lượt sử dụng AI Lộ trình"
              value={summary?.aiRoadmaps.toLocaleString('vi-VN') ?? 0}
              detail={periodLabels[period]}
              icon={Bot}
              tone="text-[var(--color-warning)]"
              onClick={() => openDetails('aiRoadmaps')}
            />
          </section>

          <section aria-label="Xu hướng hoạt động theo thời gian" className="grid grid-cols-1 gap-4 xl:grid-cols-6">
            <TrendChart title="Lượt đăng ký khóa học" points={data.trend} metric="enrollments" period={period} lead toneClass="bg-[var(--color-admin)]" />
            <TrendChart title="Hoạt động học tập" points={data.trend} metric="learningActivities" period={period} toneClass="bg-[var(--color-cyan)]" />
            <TrendChart title="Lượt làm bài kiểm tra" points={data.trend} metric="quizAttempts" period={period} toneClass="bg-[var(--color-violet)]" />
            <TrendChart title="Lượt sử dụng AI Lộ trình" points={data.trend} metric="aiRoadmaps" period={period} toneClass="bg-[var(--color-warning)]" />
          </section>

          <details ref={detailsTableRef} className={cardClass}>
            <summary className="cursor-pointer text-sm font-medium text-[var(--color-ink)]">Xem bảng số liệu chi tiết</summary>
            <div className="mt-4 overflow-x-auto border-t border-[var(--color-line)]">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[var(--color-surface-hover)] text-xs font-medium text-[var(--color-muted)]">
                  <tr>
                    <th className="px-6 py-3 font-medium">Thời điểm</th>
                    <th className="px-4 py-3 font-medium">Đăng ký</th>
                    <th className="px-4 py-3 font-medium">Hoạt động học</th>
                    <th className="px-4 py-3 font-medium">Lượt làm quiz</th>
                    <th className="px-4 py-3 font-medium">Lượt dùng AI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-line)]">
                  {data.trend.map((point) => (
                    <tr key={point.key}>
                      <td className="px-6 py-3 font-medium text-[var(--color-secondary)]">{point.label}</td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{point.enrollments.toLocaleString('vi-VN')}</td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{point.learningActivities.toLocaleString('vi-VN')}</td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{point.quizAttempts.toLocaleString('vi-VN')}</td>
                      <td className="px-4 py-3 text-[var(--color-secondary)]">{point.aiRoadmaps.toLocaleString('vi-VN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>

          {detailMetric && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={(event) => {
              if (event.target === event.currentTarget) setDetailMetric(null);
            }}>
              <section role="dialog" aria-modal="true" aria-labelledby="analytics-detail-title" className="max-h-[85vh] w-full max-w-6xl overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
                <header className="flex items-start justify-between gap-4 border-b border-[var(--color-line)] p-6">
                  <div>
                    <h2 id="analytics-detail-title" className="text-lg font-medium text-[var(--color-ink)]">
                      {detailMetric === 'users' ? 'Người dùng' :
                        detailMetric === 'courses' ? 'Khóa học' :
                          detailMetric === 'enrollments' ? 'Lượt đăng ký' :
                            detailMetric === 'activities' ? 'Hoạt động học tập' :
                              detailMetric === 'quizzes' ? 'Bài kiểm tra' :
                                detailMetric === 'quizAttempts' ? 'Lượt làm bài kiểm tra' : 'Lộ trình AI'}
                    </h2>
                    <p className="mt-1 font-mono text-xs text-[var(--color-muted)]">
                      {detailData ? `${detailData.total.toLocaleString('vi-VN')} bản ghi · trang ${detailPage}` : detailScope}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void exportDetailCsv()}
                      disabled={exportingDetail || detailLoading || !detailData?.items.length}
                      className={primaryButton}
                    >
                      <Download size={15} strokeWidth={1.5} />
                      {exportingDetail ? 'Đang xuất...' : 'Xuất CSV'}
                    </button>
                    <button type="button" onClick={() => setDetailMetric(null)} className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:bg-[var(--color-surface-hover)]">Đóng</button>
                  </div>
                </header>
                {detailError && <p role="alert" className="m-6 rounded-[var(--radius-control)] bg-red-50 p-3 text-sm text-red-700">{detailError}</p>}
                <div className="max-h-[60vh] overflow-auto">
                  {detailLoading && !detailData ? (
                    <p className="px-6 py-8 text-center text-sm text-[var(--color-secondary)]">Đang tải dữ liệu chi tiết...</p>
                  ) : detailData?.items.length ? (
                    <table className="w-full min-w-[700px] text-left text-sm">
                      <thead className="sticky top-0 bg-[var(--color-surface-hover)] text-xs font-medium text-[var(--color-muted)]">
                        <tr>
                          {detailData.columns.map((column) => <th key={column.key} className="px-4 py-3 font-medium">{column.label}</th>)}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--color-line)]">
                        {detailData.items.map((item, index) => (
                          <tr key={String(item.id ?? index)} className="align-top">
                            {detailData.columns.map((column) => {
                              const value = item[column.key];
                              const isDate = value !== null && typeof value === 'string' &&
                                /At$|Date$/.test(column.key) && !Number.isNaN(Date.parse(value));
                              return (
                                <td key={column.key} className="max-w-xs px-4 py-3 text-[var(--color-secondary)]">
                                  {value === null || value === '' ? '—' :
                                    isDate ? new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) :
                                      typeof value === 'number' ? value.toLocaleString('vi-VN') : value}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : !detailLoading && <p className="px-6 py-8 text-center text-sm text-[var(--color-muted)]">Không có dữ liệu chi tiết trong phạm vi đã chọn.</p>}
                </div>
                <footer className="flex items-center justify-between gap-3 border-t border-[var(--color-line)] p-4">
                  <span className="font-mono text-xs text-[var(--color-muted)]">
                    {detailData?.total ? `${(detailPage - 1) * (detailData.pageSize) + 1}–${Math.min(detailPage * detailData.pageSize, detailData.total)} / ${detailData.total}` : '0 bản ghi'}
                  </span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setDetailPage((current) => Math.max(1, current - 1))} disabled={detailPage <= 1 || detailLoading} className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:bg-[var(--color-surface-hover)] disabled:opacity-40">Trước</button>
                    <button type="button" onClick={() => setDetailPage((current) => current + 1)} disabled={!detailData || detailPage * detailData.pageSize >= detailData.total || detailLoading} className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] focus-visible:bg-[var(--color-surface-hover)] disabled:opacity-40">Tiếp</button>
                  </div>
                </footer>
              </section>
            </div>
          )}

          <section aria-label="Chỉ số vận hành hệ thống" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className={cardClass}>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-secondary)]"><Users size={16} strokeWidth={1.5} className="text-[var(--color-admin)]" /> Lượt truy cập hệ thống</div>
              <p className="mt-2 text-2xl font-medium text-[var(--color-ink)]">
                {data.telemetry?.available ? data.telemetry.totalRequests.toLocaleString('vi-VN') : 'Chưa có dữ liệu'}
              </p>
              <p className="mt-1 text-xs leading-5 text-[var(--color-muted)]">
                {data.telemetry?.available
                  ? `Tổng lượt yêu cầu API ghi nhận từ lúc khởi chạy phiên máy chủ${data.telemetry.startedAt ? ` (${new Date(data.telemetry.startedAt).toLocaleString('vi-VN')})` : ''}.`
                  : 'Hệ thống hiện chưa lưu lịch sử truy cập để thống kê chỉ số này.'}
              </p>
            </article>
            <article className={cardClass}>
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-secondary)]"><Clock3 size={16} strokeWidth={1.5} className="text-[var(--color-success)]" /> Hiệu suất hệ thống</div>
              <p className="mt-2 text-2xl font-medium text-[var(--color-ink)]">
                {data.telemetry?.available ? `${data.telemetry.avgResponseMs.toLocaleString('vi-VN')} ms` : 'Chưa có dữ liệu'}
              </p>
              <p className="mt-1 text-xs leading-5 text-[var(--color-muted)]">
                {data.telemetry?.available
                  ? `Thời gian phản hồi API trung bình thực tế · ${data.telemetry.errorCount.toLocaleString('vi-VN')} lỗi máy chủ (5xx).`
                  : 'Chưa có số liệu đo hiệu suất được lưu trong hệ thống; không thay bằng ước tính.'}
              </p>
            </article>
          </section>

          <p className="text-xs leading-5 text-[var(--color-muted)]">
            Người dùng và số khóa học là số liệu hiện tại của toàn hệ thống. Các chỉ số có bộ lọc thời gian được tổng hợp từ các bản ghi phát sinh trong kỳ đã chọn.
          </p>
        </>
      ) : !error ? (
        <p role="status" className={`${cardClass} text-center text-sm text-[var(--color-muted)]`}>
          Chưa có dữ liệu để thống kê.
        </p>
      ) : null}
    </div>
  );
}
