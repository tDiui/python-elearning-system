"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { BarChart3, CheckCircle2, Clock3, Search, Target, Users } from 'lucide-react';

// 1. ĐỊNH NGHĨA KIỂU DỮ LIỆU TỪ BACKEND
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

type CourseOption = { id: number; title: string };

export default function TeacherDashboard() {
  const router = useRouter();
  
  // 2. KHỞI TẠO STATE
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState('Tất cả');
  const [courses, setCourses] = useState<CourseOption[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [studentSearch, setStudentSearch] = useState('');

  // 3. GỌI API LẤY DỮ LIỆU
  useEffect(() => {
    const fetchDashboard = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const query = selectedCourseId ? `?courseId=${selectedCourseId}` : '';
        const response = await fetch(`http://localhost:5000/api/teacher/dashboard${query}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });

        const result = await response.json();
        
        if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải dữ liệu dashboard.');
        setDashboardData(result.data);
        setCourses(result.courses || []);
        if (!selectedCourseId && result.data?.courseId) setSelectedCourseId(String(result.data.courseId));
        setErrorMessage('');
      } catch (error) {
        console.error('Lỗi tải Teacher Dashboard:', error);
        setErrorMessage(error instanceof Error ? error.message : 'Không thể tải dữ liệu dashboard.');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboard();
  }, [router, selectedCourseId]);

  // 4. XỬ LÝ GIAO DIỆN KHI ĐANG TẢI HOẶC LỖI
  if (loading) {
    return (
      <div className="flex h-[80vh] items-center justify-center">
        <div className="flex items-center gap-2 text-sm text-[var(--color-muted)]">
          <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--color-accent)]" /> Đang tải dữ liệu lớp học...
        </div>
      </div>
    );
  }

  if (!dashboardData) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 text-center">
        <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]">
          <BarChart3 size={22} strokeWidth={1.5} aria-hidden="true" />
        </div>
        <h2 className="text-lg font-medium text-[var(--color-ink)]">Chưa có dữ liệu lớp học</h2>
        <p className="mt-2 max-w-md text-sm text-[var(--color-muted)]">{errorMessage || 'Bạn chưa được phân công giảng dạy khóa học nào hoặc khóa học chưa có sinh viên đăng ký.'}</p>
      </div>
    );
  }

  // 5. HIỂN THỊ DỮ LIỆU ĐỘNG
  return (
    <div className="max-w-[1400px] mx-auto flex flex-col gap-6 pb-12">
      
      {/* HEADER */}
      <div className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Tổng quan lớp học</h1>
          <p className="mt-1 text-sm text-[var(--color-muted)]">{dashboardData.courseName} — {dashboardData.totalStudentsClass} sinh viên</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs font-medium text-[var(--color-secondary)]">
            Khóa học
            <select value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)} className="mt-1 block min-w-52 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)]">
              {courses.map((course) => <option key={course.id} value={course.id}>{course.title}</option>)}
            </select>
          </label>
          <Link href="/teacher/enrollments" className="relative rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]">
            Quản lý đăng ký
            {dashboardData.pendingApprovals > 0 && <span className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--color-surface)] bg-[var(--color-ink)] text-[10px] font-medium text-white">{dashboardData.pendingApprovals}</span>}
          </Link>
        </div>
      </div>

      {/* STAT CARDS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-teacher-soft)] text-[var(--color-teacher)]">
            <Users size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{dashboardData.stats.totalStudents}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Tổng học viên</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-cyan-soft)] text-[var(--color-cyan)]">
            <CheckCircle2 size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{dashboardData.stats.activeStudents}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Hoạt động 7 ngày</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-success-soft)] text-[var(--color-success)]">
            <BarChart3 size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{dashboardData.stats.courseCompletion}%</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Hoàn thành khóa học</p>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5">
          <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-warning-soft)] text-[var(--color-warning)]">
            <Target size={18} strokeWidth={1.5} aria-hidden="true" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{dashboardData.stats.avgScore === null ? '—' : `${dashboardData.stats.avgScore}%`}</p>
          <p className="mt-1 text-xs text-[var(--color-muted)]">Điểm trung bình</p>
        </div>
      </div>

      {/* ALERT BANNER */}
      {dashboardData.pendingApprovals > 0 && (
        <div className="flex items-center justify-between rounded-[var(--radius-card)] border border-[var(--color-warning-line)] bg-[var(--color-warning-soft)] p-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface)] text-[var(--color-warning)]">
              <Clock3 size={18} strokeWidth={1.5} aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-[var(--color-ink)]">{dashboardData.pendingApprovals} đơn đăng ký đang chờ duyệt</p>
              <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Các yêu cầu ghi danh đang chờ xử lý</p>
            </div>
          </div>
          <Link href="/teacher/enrollments" className="text-sm font-medium text-[var(--color-warning)] transition-colors hover:text-[var(--color-warning-hover)]">
            Xem đơn
          </Link>
        </div>
      )}

      {/* CHARTS SECTION */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Phân bổ điểm */}
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 flex flex-col">
          <h3 className="mb-6 text-sm font-medium text-[var(--color-ink)]">Phân bổ điểm</h3>
          <div className="flex-1 flex items-end justify-between px-2 gap-2 h-40">
            {dashboardData.gradeDistribution.map((item, idx) => (
              <div key={idx} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                <div className={`group relative w-full cursor-pointer rounded-t-sm transition-colors ${['bg-[var(--color-danger)]', 'bg-[var(--color-warning)]', 'bg-[var(--color-cyan)]', 'bg-[var(--color-accent)]', 'bg-[var(--color-success)]'][idx]}`} style={{ height: item.height }}>
                  <div className="pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[var(--color-ink)] px-2 py-1 text-[10px] font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">
                    {item.count} lượt đã chấm
                  </div>
                </div>
                <span className="text-[10px] text-[var(--color-muted)]">{item.range}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Tiến độ khóa học */}
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 flex flex-col items-center">
          <h3 className="mb-6 w-full text-left text-sm font-medium text-[var(--color-ink)]">Tiến độ khóa học</h3>
          <div className="relative w-40 h-40 mb-6">
            <svg viewBox="0 0 100 100" className="transform -rotate-90 w-full h-full">
<circle cx="50" cy="50" r="40" fill="transparent" stroke="var(--color-line)" strokeWidth="15" />
              <circle cx="50" cy="50" r="40" fill="transparent" stroke="var(--color-accent)" strokeWidth="15" strokeDasharray={`${dashboardData.stats.inProgressStudents / Math.max(dashboardData.stats.totalStudents, 1) * 251} 251`} />
              <circle cx="50" cy="50" r="40" fill="transparent" stroke="var(--color-success)" strokeWidth="15" strokeDasharray={`${dashboardData.stats.completedStudents / Math.max(dashboardData.stats.totalStudents, 1) * 251} 251`} strokeDashoffset={`${-dashboardData.stats.inProgressStudents / Math.max(dashboardData.stats.totalStudents, 1) * 251}`} />
            </svg>
            <div className="absolute inset-0 m-5 rounded-full bg-[var(--color-surface)]"></div>
          </div>
          <div className="flex gap-4 text-[10px] text-[var(--color-muted)]">
             <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--color-line)]"></span> Chưa bắt đầu: {dashboardData.stats.notStartedStudents}</span>
               <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--color-success)]"></span> Hoàn thành: {dashboardData.stats.completedStudents}</span>
              <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[var(--color-accent)]"></span> Đang học: {dashboardData.stats.inProgressStudents}</span>

          </div>
        </div>

        {/* Topics sinh viên khó */}
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
          <h3 className="mb-5 flex items-center justify-between text-sm font-medium text-[var(--color-ink)]">
            Chủ đề học viên gặp khó
          </h3>
          {dashboardData.hardTopics.length > 0 ? (
            <div className="flex flex-col gap-4">
              {dashboardData.hardTopics.map((topic, idx) => (
                <div key={idx}>
                  <div className="flex justify-between items-center text-xs font-medium mb-1.5">
                    <span className="text-[var(--color-ink)]">{topic.name}</span>
                    <span className={`font-medium ${topic.text}`}>{topic.percent}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[var(--color-surface-hover)]">
                    <div className={`${topic.color} h-1.5 rounded-full`} style={{ width: `${topic.percent}%` }}></div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-[var(--radius-control)] bg-[var(--color-page)] p-4 text-xs text-[var(--color-muted)]">
              Chưa có chủ đề nào ở mức nắm vững dưới 60%.
            </p>
          )}
          <p className="mt-4 border-t border-[var(--color-line)] pt-3 text-[10px] text-[var(--color-muted)]">Mức độ nắm vững trung bình {"<"}60%</p>
        </div>

      </div>

      {/* STUDENT LIST TABLE */}
      <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        
        <div className="flex flex-col items-center justify-between gap-4 border-b border-[var(--color-line)] p-6 md:flex-row">
          <h3 className="text-sm font-medium text-[var(--color-ink)]">Danh sách sinh viên</h3>
          
          <div className="flex items-center gap-4 w-full md:w-auto">
            <div className="relative flex-1 md:w-64">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]">
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
              </span>
              <input type="text" value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Tìm tên, MSSV, chủ đề yếu..." className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-9 pr-4 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent-line)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent-line)] transition-colors" />
            </div>
            
            <div className="flex rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-page)] p-1">
              {['Tất cả', 'Đang học', 'Không hoạt động'].map(filter => (
                <button 
                  key={filter}
                  onClick={() => setActiveFilter(filter)}
                  className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${activeFilter === filter ? 'bg-[var(--color-surface)] text-[var(--color-ink)]' : 'text-[var(--color-muted)] hover:text-[var(--color-ink)]'}`}
                >
                  {filter}
                </button>
              ))}
            </div>
            
            <button
              type="button"
              onClick={() => {
                const rows = dashboardData.students
                  .filter((student) => activeFilter === 'Tất cả' || student.status === activeFilter)
                  .filter((student) =>
                    `${student.name} ${student.studentId || ''} ${student.weakTopics.join(' ')}`
                      .toLowerCase()
                      .includes(studentSearch.toLowerCase())
                  );
                const escapeCsv = (value: string | number | null | undefined) => {
                  const str = String(value ?? '');
                  const safe = /^[=+\-@]/.test(str) && Number.isNaN(Number(str)) ? `'${str}` : str;
                  return `"${safe.replace(/"/g, '""')}"`;
                };
                const summaryLines = [
                  ['BÁO CÁO TỔNG QUAN LỚP HỌC', dashboardData.courseName],
                  ['Tổng học viên', dashboardData.stats.totalStudents, 'Hoạt động 7 ngày', dashboardData.stats.activeStudents],
                  ['Hoàn thành khóa học', `${dashboardData.stats.courseCompletion}%`, 'Điểm trung bình', dashboardData.stats.avgScore === null ? 'Chưa có' : `${dashboardData.stats.avgScore}%`],
                  ['Phân bổ điểm', ...dashboardData.gradeDistribution.map((g) => `${g.range}: ${g.count}`)],
                  ['Chủ đề cần củng cố', dashboardData.hardTopics.length ? dashboardData.hardTopics.map((t) => `${t.name} (${t.percent}%)`).join('; ') : 'Không có'],
                  [],
                ].map((row) => row.map(escapeCsv).join(','));
                const header = ['MSSV', 'Họ tên', 'Tiến độ', 'Điểm TB', 'Chủ đề yếu', 'Hoạt động cuối', 'Trạng thái'];
                const lines = rows.map((student) => [
                  student.studentId || '',
                  student.name,
                  `${student.progress}%`,
                  student.avgScore === null ? '' : `${student.avgScore}%`,
                  student.weakTopics.join('; '),
                  student.lastActive,
                  student.status,
                ].map(escapeCsv).join(','));
                const csv = '\uFEFF' + [...summaryLines, header.map(escapeCsv).join(','), ...lines].join('\n');
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `bao-cao-hoc-vien-${dashboardData.courseId}.csv`;
                link.click();
                URL.revokeObjectURL(url);
              }}
              className="whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] print:hidden"
            >
              Xuất CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--color-line)] bg-[var(--color-page)]">
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Sinh viên</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Tiến độ</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Avg Score</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Chủ đề yếu</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Hoạt động cuối</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)]">Trạng thái</th>
                <th className="py-4 px-6 text-xs font-medium text-[var(--color-muted)] text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-line)]">
              {dashboardData.students
                // Xử lý Lọc dữ liệu theo Tab (Tất cả / Đang học / Không hoạt động)
                .filter(student => activeFilter === 'Tất cả' || student.status === activeFilter)
                .filter((student) => `${student.name} ${student.studentId || ''} ${student.weakTopics.join(' ')}`.toLowerCase().includes(studentSearch.toLowerCase()))
                .map((student) => (
                <tr key={student.id} className="transition-colors hover:bg-[var(--color-surface-hover)]">
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-medium text-white ${student.color}`}>
                        {student.avatar}
                      </div>
                      <span className="text-sm font-medium text-[var(--color-ink)]">{student.name}</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 w-24 rounded-full bg-[var(--color-line)]">
                        <div className={`h-1.5 rounded-full ${student.progress === 100 ? 'bg-[var(--color-success)]' : 'bg-[var(--color-accent)]'}`} style={{ width: `${student.progress}%` }}></div>
                      </div>
                      <span className="text-xs text-[var(--color-muted)]">{student.progress}%</span>
                    </div>
                  </td>
                  <td className="py-4 px-6">
                    <span className="text-sm font-medium text-[var(--color-ink)]">
                      {student.avgScore === null ? '—' : `${student.avgScore}%`}
                    </span>
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex flex-wrap gap-2">
                      {student.weakTopics.length > 0 ? (
                        student.weakTopics.map((topic, i) => (
                          <span key={i} className="rounded border border-[var(--color-line)] bg-[var(--color-page)] px-2 py-1 text-[10px] text-[var(--color-secondary)]">
                            {topic}
                          </span>
                        ))
                      ) : (
                        <span className="text-[10px] text-[var(--color-muted)]">Không có</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-xs text-[var(--color-muted)]">
                    {student.lastActive}
                  </td>
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-1.5">
                      <span className={`h-1.5 w-1.5 rounded-full ${student.status === 'Đang học' ? 'bg-[var(--color-cyan)]' : 'bg-[var(--color-line)]'}`}></span>
                      <span className={`text-xs ${student.status === 'Đang học' ? 'text-[var(--color-ink)]' : 'text-[var(--color-muted)]'}`}>
                        {student.status}
                      </span>
                    </div>
                  </td>
                  <td className="py-4 px-6 text-right">
                    <Link href={`/teacher/dashboard/students/${dashboardData.courseId}/${student.id}`} className="text-xs font-medium text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]">
                      Xem chi tiết
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}