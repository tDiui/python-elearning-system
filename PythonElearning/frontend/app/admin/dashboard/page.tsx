"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Download,
  GraduationCap,
  Printer,
  ShieldCheck,
  Users
} from 'lucide-react';
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area
} from 'recharts';

type DashboardStats = {
  summary: {
    totalUsers: number;
    students: number;
    instructors: number;
    courses: number;
    aiRequests: number;
    aiRequestsToday: number;
    avgMastery: number;
  };
  userActivityData: Array<{ key: string; name: string; actions: number }>;
  aiRequestsData: Array<{ time: string; reqs: number }>;
  activityLogs: Array<{ message: string; time: string }>;
  telemetry?: {
    pageViewsAvailable: boolean;
    apiPerformanceAvailable: boolean;
    totalRequests?: number;
    avgResponseMs?: number;
    errorCount?: number;
  };
};

const cardClass = 'rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6';
const linkClass = 'text-xs text-[var(--color-accent)] transition-colors hover:text-[var(--color-accent-hover)]';
const axisTick = { fontSize: 11, fill: 'var(--color-muted)', fontFamily: 'var(--font-mono)' };
const tooltipStyle = {
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--color-line)',
  background: 'var(--color-surface)',
  color: 'var(--color-ink)',
  boxShadow: 'none',
  fontSize: 12
};

export default function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats | null>(null);

  useEffect(() => {
    const fetchAdminStats = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await fetch('http://localhost:5000/api/admin/dashboard', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const result = await res.json() as { success: boolean; data: DashboardStats };

        if (result.success) {
          setStats(result.data);
        }
      } catch (err) {
        console.error('Lỗi tải Admin Dashboard', err);
      } finally {
        setLoading(false);
      }
    };
    fetchAdminStats();
  }, []);

  if (loading) return (
    <div className="flex min-h-64 items-center justify-center text-sm text-[var(--color-secondary)]">
      Đang tải dữ liệu hệ thống...
    </div>
  );
  if (!stats) return (
    <div className={cardClass}>
      <p className="text-sm text-red-700">Lỗi kết nối đến máy chủ.</p>
    </div>
  );

  const exportDashboardCsv = () => {
    if (!stats) return;
    const escapeCsv = (value: string | number | null | undefined) => {
      const str = String(value ?? '');
      const safe = /^[=+\-@]/.test(str) && Number.isNaN(Number(str)) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows: Array<Array<string | number>> = [
      ['BÁO CÁO TỔNG QUAN HỆ THỐNG PYLEARN AI'],
      ['Tổng người dùng', stats.summary.totalUsers],
      ['Học viên', stats.summary.students],
      ['Giảng viên', stats.summary.instructors],
      ['Khóa học', stats.summary.courses],
      ['Lượt tạo AI tổng cộng', stats.summary.aiRequests],
      ['Lượt tạo AI hôm nay', stats.summary.aiRequestsToday],
      ['Thành thạo trung bình', `${stats.summary.avgMastery}%`],
      ...(stats.telemetry?.pageViewsAvailable
        ? [
            ['Lượt truy cập API phiên hiện tại', stats.telemetry.totalRequests ?? 0],
            ['Độ trễ API trung bình (ms)', stats.telemetry.avgResponseMs ?? 0],
          ]
        : []),
      [],
      ['HOẠT ĐỘNG HỌC TẬP 7 NGÀY QUA', 'Số hoạt động'],
      ...stats.userActivityData.map((item) => [item.name, item.actions]),
      [],
      ['YÊU CẦU AI HÔM NAY THEO KHUNG GIỜ', 'Số yêu cầu'],
      ...stats.aiRequestsData.map((item) => [item.time, item.reqs]),
      [],
      ['HOẠT ĐỘNG HỌC GẦN ĐÂY', 'Thời gian'],
      ...stats.activityLogs.map((log) => [log.message, new Date(log.time).toLocaleString('vi-VN')]),
    ];
    const csv = '\uFEFF' + rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bao-cao-tong-quan-he-thong.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Bảng điều khiển quản trị</h1>
          <p className="mt-1 text-sm text-[var(--color-secondary)]">Tổng quan hệ thống PyLearn AI</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={exportDashboardCsv}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
          >
            <Download size={16} strokeWidth={1.5} aria-hidden="true" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)]"
          >
            <Printer size={16} strokeWidth={1.5} aria-hidden="true" />
            Xuất PDF
          </button>
        </div>
      </header>

      <section aria-label="Tổng quan hệ thống" className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Tổng người dùng</p>
            <Users size={18} strokeWidth={1.5} className="text-[var(--color-admin)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.totalUsers.toLocaleString()}</p>
          <Link href="/admin/users" className={linkClass}>Xem danh sách</Link>
        </div>
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Học viên</p>
            <GraduationCap size={18} strokeWidth={1.5} className="text-[var(--color-cyan)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.students.toLocaleString()}</p>
          <Link href="/admin/users" className={linkClass}>Xem danh sách</Link>
        </div>
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Giảng viên</p>
            <ShieldCheck size={18} strokeWidth={1.5} className="text-[var(--color-violet)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.instructors}</p>
          <Link href="/admin/users" className={linkClass}>Xem danh sách</Link>
        </div>
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Khóa học</p>
            <BookOpen size={18} strokeWidth={1.5} className="text-[var(--color-success)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.courses}</p>
          <Link href="/admin/courses" className={linkClass}>Xem danh sách</Link>
        </div>
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Lượt tạo AI tổng cộng</p>
            <Bot size={18} strokeWidth={1.5} className="text-[var(--color-warning)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.aiRequests.toLocaleString()}</p>
          <Link href="/admin/analytics" className={linkClass}>Xem phân tích</Link>
        </div>
        <div className={`${cardClass} flex flex-col gap-2`}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-[var(--color-secondary)]">Thành thạo trung bình</p>
            <CheckCircle2 size={18} strokeWidth={1.5} className="text-[var(--color-success)]" />
          </div>
          <p className="text-2xl font-medium text-[var(--color-ink)]">{stats.summary.avgMastery}%</p>
          <Link href="/admin/analytics" className={linkClass}>Xem phân tích</Link>
        </div>
      </section>

      <section aria-label="Hoạt động và nguồn số liệu" className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className={`${cardClass} xl:col-span-2`}>
          <div className="mb-6 flex items-start justify-between gap-3">
            <div>
              <p className="font-mono text-xs text-[var(--color-muted)]">&gt;&gt;&gt; hoạt động học tập</p>
              <h2 className="mt-1 text-base font-medium text-[var(--color-ink)]">Hoạt động học tập (7 ngày qua)</h2>
            </div>
            <Link href="/admin/analytics" className={linkClass}>Chi tiết</Link>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.userActivityData} margin={{ top: 5, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-line)" />
                <XAxis dataKey="name" tick={axisTick} axisLine={false} tickLine={false} dy={10} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ stroke: 'var(--color-line)' }} contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="actions"
                  name="Hoạt động học"
                  stroke="var(--color-cyan)"
                  strokeWidth={2}
                  fill="var(--color-cyan-soft)"
                  fillOpacity={1}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cardClass}>
          <h2 className="text-base font-medium text-[var(--color-ink)]">Nguồn số liệu</h2>
          <p className="mt-2 text-sm leading-6 text-[var(--color-secondary)]">
            Biểu đồ bên cạnh phản ánh hoạt động học tập được lưu trong hệ thống, không phải lượt xem trang.
          </p>
          <div className="mt-4 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] p-3 text-xs leading-5 text-[var(--color-secondary)]">
            {stats.telemetry?.pageViewsAvailable
              ? `Phiên máy chủ hiện tại đã phục vụ ${(stats.telemetry.totalRequests ?? 0).toLocaleString('vi-VN')} lượt gọi API với thời gian phản hồi trung bình ${stats.telemetry.avgResponseMs ?? 0} ms.`
              : 'Chưa ghi nhận lượt xem trang và hiệu suất API.'}
          </div>
          <div className="mt-6 border-t border-[var(--color-line)] pt-4">
            <p className="text-xs text-[var(--color-muted)]">Lượt tạo lộ trình AI hôm nay</p>
            <p className="mt-1 text-xl font-medium text-[var(--color-ink)]">{stats.summary.aiRequestsToday.toLocaleString()}</p>
            <Link href="/admin/analytics" className={`${linkClass} mt-2 inline-block`}>Mở phân tích chi tiết</Link>
          </div>
        </div>
      </section>

      <section aria-label="Yêu cầu AI và hoạt động gần đây" className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className={cardClass}>
          <h2 className="text-base font-medium text-[var(--color-ink)]">Yêu cầu AI hôm nay</h2>
          <div className="mt-6 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.aiRequestsData} margin={{ top: 0, right: 0, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--color-line)" />
                <XAxis dataKey="time" tick={axisTick} axisLine={false} tickLine={false} dy={10} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ stroke: 'var(--color-line)' }} contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="reqs"
                  name="Yêu cầu AI"
                  stroke="var(--color-violet)"
                  strokeWidth={2}
                  fill="var(--color-violet-soft)"
                  fillOpacity={1}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className={cardClass}>
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="text-base font-medium text-[var(--color-ink)]">Hoạt động học gần đây</h2>
            <Link href="/admin/analytics" className={linkClass}>Chi tiết</Link>
          </div>
          <div className="space-y-4">
            {stats.activityLogs.map((log, index) => (
              <div key={index} className="flex gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-muted)]" />
                <div className="min-w-0">
                  <p className="text-sm text-[var(--color-secondary)]">{log.message}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--color-muted)]">{new Date(log.time).toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
