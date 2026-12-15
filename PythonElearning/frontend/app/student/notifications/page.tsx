"use client";

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  BellRing,
  BookOpen,
  Check,
  CheckCheck,
  CircleAlert,
  ClipboardCheck,
  FileText,
  RefreshCw,
  Trophy,
} from 'lucide-react';

interface Notification {
  id: number;
  title: string;
  message: string;
  type: 'system' | 'course' | 'quiz' | 'exercise' | 'achievement' | string;
  isRead: boolean;
  createdAt: string;
  link: string | null;
}

interface RawNotification {
  id?: number;
  NotificationID?: number;
  title?: string;
  Title?: string;
  message?: string;
  Message?: string;
  type?: string;
  NotificationType?: string | null;
  isRead?: boolean;
  IsRead?: boolean;
  createdAt?: string;
  CreatedAt?: string;
  link?: string | null;
  ActionUrl?: string | null;
}

const normalizeNotification = (raw: RawNotification, index: number): Notification => {
  const rawType = String(raw.type ?? raw.NotificationType ?? 'system').trim().toLowerCase();
  const mappedType = rawType === 'lesson' || rawType === 'general' || rawType === 'ai'
    ? (rawType === 'general' ? 'system' : 'course')
    : rawType;
  return {
    id: Number(raw.id ?? raw.NotificationID ?? index + 1),
    title: String(raw.title ?? raw.Title ?? ''),
    message: String(raw.message ?? raw.Message ?? ''),
    type: mappedType,
    isRead: Boolean(raw.isRead ?? raw.IsRead),
    createdAt: String(raw.createdAt ?? raw.CreatedAt ?? ''),
    link: (raw.link ?? raw.ActionUrl ?? null) || null,
  };
};

const formatNotificationDate = (value: string) => {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? '' : parsed.toLocaleString('vi-VN');
};
const iconForType = (type: string) => {
  if (type === 'course') return BookOpen;
  if (type === 'quiz') return ClipboardCheck;
  if (type === 'exercise') return FileText;
  if (type === 'achievement') return Trophy;
  if (type === 'system') return BellRing;
  return CircleAlert;
};

export default function StudentNotificationsPage() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'unread' | 'read' | 'course' | 'exercise' | 'quiz' | 'system'>('all');

  const typeFilters = [
    ['all', 'Tất cả'],
    ['unread', 'Chưa đọc'],
    ['read', 'Đã đọc'],
    ['course', 'Học tập'],
    ['exercise', 'Bài tập'],
    ['quiz', 'Bài kiểm tra'],
    ['system', 'Thông báo hệ thống'],
  ] as const;

  useEffect(() => {
    const fetchNotifications = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/student/notifications', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Không thể tải thông báo.');
        }

        const mapped = Array.isArray(result.data)
          ? (result.data as RawNotification[]).map(normalizeNotification)
          : [];
        setNotifications(mapped);
        window.dispatchEvent(new CustomEvent('student-notifications-updated', {
          detail: { unreadCount: mapped.filter((item) => !item.isRead).length }
        }));
      } catch (fetchError) {
        console.error('Lỗi tải thông báo:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải thông báo.');
      } finally {
        setLoading(false);
      }
    };

    void fetchNotifications();
  }, [router]);

  const unreadCount = notifications.filter((item) => !item.isRead).length;

  const visibleNotifications = useMemo(() => notifications.filter((item) => {
    if (filter === 'unread') return !item.isRead;
    if (filter === 'read') return item.isRead;
    if (filter === 'course') return item.type === 'course';
    if (filter === 'exercise') return item.type === 'exercise';
    if (filter === 'quiz') return item.type === 'quiz';
    if (filter === 'system') return item.type === 'system';
    return true;
  }), [filter, notifications]);

  const markAllAsRead = async () => {
    if (unreadCount === 0) return;
    try {
      const token = localStorage.getItem('token');
      const response = await fetch('http://localhost:5000/api/student/notifications/read-all', {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (response.ok && result.success) {
        setNotifications((previous) => previous.map((item) => ({ ...item, isRead: true })));
        window.dispatchEvent(new CustomEvent('student-notifications-updated', { detail: { unreadCount: 0 } }));
      }
    } catch (markError) {
      console.error('Không thể đánh dấu tất cả thông báo là đã đọc:', markError);
    }
  };

  const markAsRead = async (id: number) => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:5000/api/student/notifications/${id}/read`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (response.ok && result.success) {
        setNotifications((previous) => {
          const next = previous.map((item) => (
            item.id === id ? { ...item, isRead: true } : item
          ));
          window.dispatchEvent(new CustomEvent('student-notifications-updated', {
            detail: { unreadCount: next.filter((item) => !item.isRead).length }
          }));
          return next;
        });
      }
    } catch (markError) {
      console.error('Không thể đánh dấu thông báo là đã đọc:', markError);
    }
  };

  const handleClick = (item: Notification) => {
    if (!item.isRead) void markAsRead(item.id);
    if (item.link) router.push(item.link);
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <span className="flex items-center gap-2 text-sm text-[var(--color-secondary)]">
          <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
          Đang tải thông báo
        </span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-12">
      <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs text-[var(--color-muted)]">Cập nhật từ hệ thống</p>
          <h1 className="mt-2 text-2xl font-medium text-[var(--color-ink)]">Thông báo</h1>
          <p className="mt-2 text-sm text-[var(--color-secondary)]">
            {unreadCount > 0 ? `${unreadCount} thông báo chưa đọc` : 'Bạn đã đọc tất cả thông báo'}
          </p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={() => void markAllAsRead()}
            className="inline-flex items-center gap-2 self-start rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)]"
          >
            <CheckCheck size={16} strokeWidth={1.5} aria-hidden="true" />
            Đánh dấu tất cả đã đọc
          </button>
        )}
      </div>

      <div className="mb-5 flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
        {typeFilters.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`rounded-[var(--radius-control)] px-4 py-2 text-sm transition-colors ${
              filter === value
                ? 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                : 'text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div role="alert" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-secondary)]">{error}</div>
      )}

      {visibleNotifications.length === 0 ? (
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-6 py-14 text-center">
          <Bell size={18} strokeWidth={1.5} className="mx-auto mb-4 text-[var(--color-muted)]" aria-hidden="true" />
          <h2 className="text-base font-medium text-[var(--color-ink)]">
            {filter === 'unread' ? 'Không có thông báo chưa đọc' : filter === 'read' ? 'Không có thông báo đã đọc' : 'Chưa có thông báo'}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[var(--color-secondary)]">
            Thông báo về khóa học, bài tập và kết quả học tập sẽ xuất hiện tại đây.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {visibleNotifications.map((item) => {
            const Icon = iconForType(item.type);
            return (
              <div
                key={item.id}
                className={`flex w-full items-start gap-4 rounded-[var(--radius-card)] border p-4 text-left transition-colors sm:p-5 ${
                  item.isRead
                    ? 'border-[var(--color-line)] bg-[var(--color-surface)]'
                    : 'border-[var(--color-accent-line)] bg-[var(--color-accent-soft)]'
                } hover:border-[var(--color-accent-line)]`}
              >
                <button
                  type="button"
                  onClick={() => handleClick(item)}
                  className="flex min-w-0 flex-1 items-start gap-4 text-left"
                >
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] ${
                    item.isRead
                      ? 'bg-[var(--color-surface-hover)] text-[var(--color-muted)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-accent)]'
                  }`}>
                    <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`text-sm ${item.isRead ? 'text-[var(--color-secondary)]' : 'font-medium text-[var(--color-ink)]'}`}>
                        {item.title}
                      </span>
                      {!item.isRead && (
                        <span className="h-2 w-2 rounded-full bg-[var(--color-accent)]" aria-label="Chưa đọc" />
                      )}
                    </span>
                    <span className="mt-1 block text-sm leading-6 text-[var(--color-secondary)]">{item.message}</span>
                    <span className="mt-2 block text-xs tabular-nums text-[var(--color-muted)]">
                      {formatNotificationDate(item.createdAt)}
                    </span>
                  </span>
                </button>
                {!item.isRead && (
                  <button
                    type="button"
                    aria-label="Đánh dấu đã đọc"
                    onClick={() => void markAsRead(item.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface)] hover:text-[var(--color-accent)]"
                  >
                    <Check size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
