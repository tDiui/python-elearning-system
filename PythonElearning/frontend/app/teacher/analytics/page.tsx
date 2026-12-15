"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, Award, Download, Printer, RefreshCw, Users } from 'lucide-react';

type Student = {
  id: number;
  name: string;
  studentId: string | null;
  avatar: string;
  progress: number;
  avgScore: number | null;
  weakTopics: string[];
  lastActive: string;
  status: string;
  color: string;
};

type CourseOption = { id: number; title: string };
type DashboardData = {
  courseId: number;
  courseName: string;
  totalStudentsClass: number;
  stats: {
    totalStudents: number;
    activeStudents: number;
    courseCompletion: number;
    completedStudents: number;
    inProgressStudents: number;
    notStartedStudents: number;
    avgScore: number | null;
  };
  pendingApprovals: number;
  gradeDistribution: { range: string; count: number; height: string }[];
  hardTopics: { name: string; percent: number; color: string; text: string }[];
  students: Student[];
};
type ApiResponse = {
  success: boolean;
  message?: string;
  data: DashboardData | null;
  courses: CourseOption[];
};
type StudentFilter = 'Tất cả' | 'Đang học' | 'Không hoạt động';

const studentFilters: StudentFilter[] = ['Tất cả', 'Đang học', 'Không hoạt động'];

export default function TeacherAnalyticsPage() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [filter, setFilter] = useState<StudentFilter>('Tất cả');
  const [studentSearch, setStudentSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const loadAnalytics = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        router.replace('/login');
        return;
      }

      try {
        const query = selectedCourseId
          ? `?courseId=${encodeURIComponent(selectedCourseId)}`
          : '';
        const response = await fetch(`http://localhost:5000/api/teacher/dashboard${query}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        const payload = await response.json() as ApiResponse;
        if (!response.ok || !payload.success) {
          throw new Error(payload.message || 'Không thể tải dữ liệu Analytics.');
        }
        setDashboard(payload.data);
        setCourses(payload.courses || []);
        setError('');
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Lỗi tải Analytics giảng viên:', loadError);
        setError(loadError instanceof Error ? loadError.message : 'Không thể tải dữ liệu Analytics.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadAnalytics();
    return () => controller.abort();
  }, [router, selectedCourseId, refreshKey]);

  const filteredStudents = (dashboard?.students || [])
    .filter((student) => filter === 'Tất cả' || student.status === filter)
    .filter((student) =>
      `${student.name} ${student.studentId || ''} ${student.weakTopics.join(' ')}`
        .toLowerCase()
        .includes(studentSearch.toLowerCase())
    );

  const refresh = () => {
    setLoading(true);
    setError('');
    setRefreshKey((key) => key + 1);
  };

  const selectCourse = (courseId: string) => {
    setLoading(true);
    setDashboard(null);
    setSelectedCourseId(courseId);
  };

  const exportAnalyticsCsv = () => {
    if (!dashboard) return;
    const escapeCsv = (value: string | number | null | undefined) => {
      const str = String(value ?? '');
      const safe = /^[=+\-@]/.test(str) && Number.isNaN(Number(str)) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows: Array<Array<string | number>> = [
      ['PHÂN TÍCH KHÓA HỌC', dashboard.courseName],
      ['Mã khóa học', dashboard.courseId],
      ['Học viên đang tham gia', dashboard.stats.totalStudents],
      ['Yêu cầu ghi danh đang chờ', dashboard.pendingApprovals],
      ['Hoạt động trong 7 ngày', dashboard.stats.activeStudents],
      ['Tiến độ hoàn thành trung bình', `${dashboard.stats.courseCompletion}%`],
      ['Hoàn thành / Đang học / Chưa bắt đầu', `${dashboard.stats.completedStudents} / ${dashboard.stats.inProgressStudents} / ${dashboard.stats.notStartedStudents}`],
      ['Điểm trung bình bài đã chấm', dashboard.stats.avgScore === null ? 'Chưa có' : `${dashboard.stats.avgScore}%`],
      [],
      ['PHÂN BỐ ĐIỂM CÁC LƯỢT ĐÃ CHẤM', 'Số lượt'],
      ...dashboard.gradeDistribution.map((item) => [item.range, item.count]),
      [],
      ['CHỦ ĐỀ CÓ MỨC ĐỘ NẮM VỮNG THẤP', 'Mức nắm vững TB'],
      ...(dashboard.hardTopics.length
        ? dashboard.hardTopics.map((topic) => [topic.name, `${topic.percent}%`])
        : [['Không có chủ đề dưới 60%', '—']]),
      [],
      ['DANH SÁCH HỌC VIÊN THEO DÕI', `Bộ lọc: ${filter}`],
      ['MSSV', 'Học viên', 'Tiến độ', 'Điểm trung bình', 'Chủ đề yếu', 'Hoạt động cuối', 'Trạng thái'],
      ...filteredStudents.map((student) => [
        student.studentId || '',
        student.name,
        `${student.progress}%`,
        student.avgScore === null ? '' : `${student.avgScore}%`,
        student.weakTopics.length ? student.weakTopics.join('; ') : 'Không có',
        student.lastActive,
        student.status,
      ]),
    ];
    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `phan-tich-khoa-hoc-${dashboard.courseId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Phân tích khóa học</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">Số liệu học viên, tiến độ, kết quả và chủ đề cần củng cố.</p>
        </div>
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          {courses.length > 0 && (
            <label className="text-xs font-medium text-[var(--color-secondary)]">
              Khóa học
              <select
                value={selectedCourseId || String(dashboard?.courseId ?? '')}
                onChange={(event) => selectCourse(event.target.value)}
                className="mt-1 block min-w-52 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)]"
              >
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>{course.title}</option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw size={16} strokeWidth={1.5} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
            Làm mới
          </button>
          <button
            type="button"
            onClick={exportAnalyticsCsv}
            disabled={!dashboard}
            className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Download size={16} strokeWidth={1.5} aria-hidden="true" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!dashboard}
            className="inline-flex items-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Printer size={16} strokeWidth={1.5} aria-hidden="true" />
            In PDF
          </button>
        </div>
      </header>

      {dashboard && (
        <p className="text-sm text-[var(--color-muted)]">
          {dashboard.courseName} · {dashboard.totalStudentsClass} học viên đang tham gia
        </p>
      )}

      {error && (
        <div role="alert" className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-ink)]">
          {error}
        </div>
      )}

      {loading && !dashboard ? (
        <div role="status" className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center text-sm text-[var(--color-muted)]">
          Đang tải dữ liệu Analytics...
        </div>
      ) : !dashboard ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
          <h2 className="font-medium text-[var(--color-ink)]">Chưa có dữ liệu khóa học</h2>
          <p className="mt-2 text-sm text-[var(--color-muted)]">
            {error || 'Bạn chưa được phân công khóa học để xem thống kê.'}
          </p>
        </div>
      ) : (
        <>
          <section aria-label="Thống kê khóa học" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              label="Học viên đang tham gia"
              value={dashboard.stats.totalStudents}
              detail={`${dashboard.pendingApprovals} yêu cầu ghi danh đang chờ`}
              icon={Users}
              tone="bg-[var(--color-teacher-soft)] text-[var(--color-teacher)]"
            />
            <MetricCard
              label="Hoạt động trong 7 ngày"
              value={dashboard.stats.activeStudents}
              detail="Học viên có hoạt động gần đây"
              icon={Activity}
              tone="bg-[var(--color-cyan-soft)] text-[var(--color-cyan)]"
            />
            <MetricCard
              label="Tiến độ hoàn thành trung bình"
              value={`${dashboard.stats.courseCompletion}%`}
              detail={`${dashboard.stats.completedStudents} học viên hoàn thành`}
              icon={RefreshCw}
              tone="bg-[var(--color-success-soft)] text-[var(--color-success)]"
            />
            <MetricCard
              label="Điểm trung bình bài đã chấm"
              value={dashboard.stats.avgScore === null ? '—' : `${dashboard.stats.avgScore}%`}
              detail="Theo các lượt làm đã chấm"
              icon={Award}
              tone="bg-[var(--color-warning-soft)] text-[var(--color-warning)]"
            />
          </section>

          <section aria-label="Tiến độ và kết quả" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 ">
              <h2 className="text-sm font-medium text-[var(--color-ink)]">Tình trạng hoàn thành khóa học</h2>
              <div className="mt-5 space-y-4">
                <ProgressRow label="Hoàn thành" value={dashboard.stats.completedStudents} total={dashboard.stats.totalStudents} tone="bg-[var(--color-success)]" />
                <ProgressRow label="Đang học" value={dashboard.stats.inProgressStudents} total={dashboard.stats.totalStudents} tone="bg-[var(--color-accent)]" />
                <ProgressRow label="Chưa bắt đầu" value={dashboard.stats.notStartedStudents} total={dashboard.stats.totalStudents} tone="bg-[var(--color-line)]" />
              </div>
            </div>

            <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 ">
              <h2 className="text-sm font-medium text-[var(--color-ink)]">Phân bố điểm các lượt đã chấm</h2>
              <div className="mt-5 space-y-3">
                {dashboard.gradeDistribution.map((item, index) => (
                  <div key={item.range} className="grid grid-cols-[4rem_1fr_2rem] items-center gap-3 text-xs">
                    <span className="text-[var(--color-muted)]">{item.range}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
                      <div className={`h-full rounded-full ${['bg-[var(--color-danger)]', 'bg-[var(--color-warning)]', 'bg-[var(--color-cyan)]', 'bg-[var(--color-accent)]', 'bg-[var(--color-success)]'][index]}`} style={{ width: item.height }} />
                    </div>
                    <span className="text-right font-medium text-[var(--color-ink)]">{item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 ">
            <h2 className="text-sm font-medium text-[var(--color-ink)]">Chủ đề có mức độ nắm vững thấp</h2>
            {dashboard.hardTopics.length ? (
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {dashboard.hardTopics.map((topic) => (
                  <div key={topic.name} className="rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
                    <div className="mb-2 flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-[var(--color-ink)]">{topic.name}</span>
                      <span className={`font-medium ${topic.text}`}>{topic.percent}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
                      <div className={`h-full rounded-full ${topic.color}`} style={{ width: `${topic.percent}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-[var(--color-muted)]">Mức độ nắm vững trung bình</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-4 rounded-[var(--radius-control)] bg-[var(--color-page)] p-4 text-sm text-[var(--color-muted)]">
                Chưa có chủ đề nào được ghi nhận ở mức nắm vững thấp.
              </p>
            )}
          </section>

          <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] ">
            <div className="flex flex-col gap-3 border-b border-[var(--color-line)] p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="text-sm font-medium text-[var(--color-ink)]">Danh sách học viên theo dõi</h2>
                <p className="mt-1 text-xs text-[var(--color-muted)]">{filteredStudents.length} học viên theo bộ lọc hiện tại</p>
              </div>
              <div className="flex flex-wrap gap-3 print:hidden">
                <input
                  type="search"
                  value={studentSearch}
                  onChange={(event) => setStudentSearch(event.target.value)}
                  placeholder="Tìm tên, MSSV, chủ đề yếu..."
                  aria-label="Tìm học viên"
                  className="min-w-60 rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 text-sm outline-none focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                />
                <div className="flex rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-1">
                  {studentFilters.map((studentFilter) => (
                    <button
                      key={studentFilter}
                      type="button"
                      onClick={() => setFilter(studentFilter)}
                      aria-pressed={filter === studentFilter}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                        filter === studentFilter ? 'bg-[var(--color-surface)] text-[var(--color-ink)]' : 'text-[var(--color-muted)]'
                      }`}
                    >
                      {studentFilter}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredStudents.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left">
                  <thead>
                    <tr className="border-b border-[var(--color-line)] text-xs font-medium text-[var(--color-muted)] bg-[var(--color-page)]">
                      <th className="px-5 py-3">Học viên</th>
                      <th className="px-5 py-3">Tiến độ</th>
                      <th className="px-5 py-3">Điểm trung bình</th>
                      <th className="px-5 py-3">Chủ đề yếu</th>
                      <th className="px-5 py-3">Hoạt động cuối</th>
                      <th className="px-5 py-3">Trạng thái</th>
                      <th className="px-5 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-line)]">
                    {filteredStudents.map((student) => (
                      <tr key={student.id} className="hover:bg-[var(--color-page)]">
                        <td className="px-5 py-4">
                          <span className="font-medium text-[var(--color-ink)]">{student.name}</span>
                          {student.studentId && <span className="mt-1 block text-xs text-[var(--color-muted)]">{student.studentId}</span>}
                        </td>
                        <td className="px-5 py-4 text-sm text-[var(--color-ink)]">{student.progress}%</td>
                        <td className="px-5 py-4 text-sm text-[var(--color-ink)]">
                          {student.avgScore === null ? '—' : `${student.avgScore}%`}
                        </td>
                        <td className="px-5 py-4 text-sm text-[var(--color-ink)]">
                          {student.weakTopics.length ? student.weakTopics.join(', ') : 'Không có'}
                        </td>
                        <td className="px-5 py-4 text-xs text-[var(--color-muted)]">{student.lastActive}</td>
                        <td className="px-5 py-4 text-xs font-medium text-[var(--color-secondary)]">{student.status}</td>
                        <td className="px-5 py-4 text-right">
                          <Link
                            href={`/teacher/dashboard/students/${dashboard.courseId}/${student.id}`}
                            className="whitespace-nowrap text-xs font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]"
                          >
                            Chi tiết
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="p-8 text-center text-sm text-[var(--color-muted)]">
                {dashboard.students.length ? 'Không có học viên phù hợp với bộ lọc.' : 'Khóa học chưa có học viên đang tham gia.'}
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  detail: string;
  icon: typeof Users;
  tone: string;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 ">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[var(--color-muted)]">{label}</p>
          <p className="mt-3 text-2xl font-medium text-[var(--color-ink)]">{value}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">{detail}</p>
        </div>
        <span className={`flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] ${tone}`}>
          <Icon size={19} strokeWidth={1.5} aria-hidden="true" />
        </span>
      </div>
    </section>
  );
}

function ProgressRow({
  label,
  value,
  total,
  tone,
}: {
  label: string;
  value: number;
  total: number;
  tone: string;
}) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="text-[var(--color-secondary)]">{label}</span>
        <span className="font-medium text-[var(--color-ink)]">{value} · {percent}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[var(--color-surface-hover)]">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
