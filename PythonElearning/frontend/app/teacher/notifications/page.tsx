"use client";

import { useEffect, useState } from 'react';
import { Bell, CheckSquare, Send } from 'lucide-react';

interface Course {
  id: number;
  title: string;
  activeStudentCount: number;
}

interface Recipient {
  id: number;
  name: string;
  email: string;
  studentId: string | null;
}

const notificationTypes = [
  { value: 'General', label: 'Thông báo chung', actionLabel: '', actionUrl: '' },
  { value: 'Lesson', label: 'Bài học mới', actionLabel: 'Học ngay', actionUrl: '/student/learn' },
  { value: 'Quiz', label: 'Bài kiểm tra', actionLabel: 'Xem kết quả', actionUrl: '/student/analytics' },
  { value: 'Exercise', label: 'Bài tập', actionLabel: 'Làm bài tập', actionUrl: '/student/exercises' },
  { value: 'Course', label: 'Khóa học', actionLabel: 'Xem khóa học', actionUrl: '/student/courses' },
  { value: 'AI', label: 'AI Updates', actionLabel: 'Xem phân tích', actionUrl: '/student/analytics' }
] as const;

export default function TeacherNotificationsPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [courseId, setCourseId] = useState('');
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [sendToAll, setSendToAll] = useState(true);
  const [notificationType, setNotificationType] = useState<(typeof notificationTypes)[number]['value']>('General');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const fetchCourses = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) throw new Error('Vui lòng đăng nhập lại.');
        const response = await fetch('http://localhost:5000/api/teacher/notification-courses', {
          headers: { Authorization: `Bearer ${token}` }
        });
        const payload = await response.json();
        if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể tải danh sách khóa học.');
        setCourses(payload.data);
      } catch (fetchError) {
        console.error('Lỗi tải khóa học gửi thông báo:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải danh sách khóa học.');
      } finally {
        setLoadingCourses(false);
      }
    };
    void fetchCourses();
  }, []);

  useEffect(() => {
    if (!courseId) {
      return;
    }
    const fetchRecipients = async () => {
      setLoadingRecipients(true);
      setError('');
      try {
        const token = localStorage.getItem('token');
        if (!token) throw new Error('Vui lòng đăng nhập lại.');
        const response = await fetch(`http://localhost:5000/api/teacher/notification-courses/${courseId}/students`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const payload = await response.json();
        if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể tải danh sách học viên.');
        setRecipients(payload.data);
        setSelectedIds([]);
      } catch (fetchError) {
        console.error('Lỗi tải học viên nhận thông báo:', fetchError);
        setError(fetchError instanceof Error ? fetchError.message : 'Không thể tải danh sách học viên.');
      } finally {
        setLoadingRecipients(false);
      }
    };
    void fetchRecipients();
  }, [courseId]);

  const selectedCourse = courses.find((course) => String(course.id) === courseId);
  const selectedType = notificationTypes.find((type) => type.value === notificationType) || notificationTypes[0];

  const sendNotification = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending) return;
    setError('');
    setNotice('');
    if (!courseId) {
      setError('Vui lòng chọn khóa học.');
      return;
    }
    const recipientIds = sendToAll ? recipients.map((recipient) => recipient.id) : selectedIds;
    if (!recipientIds.length) {
      setError('Vui lòng chọn ít nhất một học viên đang hoạt động.');
      return;
    }

    setSending(true);
    try {
      const token = localStorage.getItem('token');
      if (!token) throw new Error('Vui lòng đăng nhập lại.');
      const response = await fetch('http://localhost:5000/api/teacher/notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          courseId: Number(courseId),
          title,
          message,
          recipientIds,
          notificationType,
          ...(selectedType.actionLabel ? { actionLabel: selectedType.actionLabel, actionUrl: selectedType.actionUrl } : {})
        })
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || 'Không thể gửi thông báo.');
      setNotice(payload.message || `Đã gửi thông báo đến ${recipientIds.length} học viên.`);
      setTitle('');
      setMessage('');
      setSelectedIds([]);
      setSendToAll(true);
    } catch (sendError) {
      console.error('Lỗi gửi thông báo:', sendError);
      setError(sendError instanceof Error ? sendError.message : 'Không thể gửi thông báo.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl pb-12">
      <header className="mb-6">
        <h1 className="flex items-center gap-3 text-2xl font-medium text-[var(--color-ink)]">
          <Bell size={20} strokeWidth={1.5} className="text-[var(--color-accent)]" aria-hidden="true" /> Gửi thông báo
        </h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Thông báo được gửi trong hệ thống đến học viên có trạng thái đăng ký Active.</p>
      </header>

      {error && <div role="alert" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-ink)]">{error}</div>}
      {notice && <div role="status" className="mb-5 rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] p-4 text-sm text-[var(--color-ink)]">{notice}</div>}

      <form onSubmit={sendNotification} className="space-y-6 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-5 sm:p-8">
        <label className="block text-sm font-medium text-[var(--color-secondary)]">
          Khóa học
          <select
            required
            value={courseId}
            onChange={(event) => {
              setRecipients([]);
              setSelectedIds([]);
              setCourseId(event.target.value);
            }}
            disabled={loadingCourses}
            className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
          >
            <option value="">{loadingCourses ? 'Đang tải khóa học...' : 'Chọn khóa học'}</option>
            {courses.map((course) => <option key={course.id} value={course.id}>{course.title} ({course.activeStudentCount} học viên Active)</option>)}
          </select>
        </label>

        <fieldset disabled={!courseId || loadingRecipients} className="rounded-[var(--radius-control)] border border-[var(--color-line)] p-4">
          <legend className="px-2 text-sm font-medium text-[var(--color-secondary)]">Người nhận</legend>
          <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--color-ink)]">
            <input type="radio" name="recipientMode" checked={sendToAll} onChange={() => setSendToAll(true)} className="accent-[var(--color-accent)]" />
            Tất cả học viên Active {selectedCourse ? `(${selectedCourse.activeStudentCount})` : ''}
          </label>
          <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm text-[var(--color-ink)]">
            <input type="radio" name="recipientMode" checked={!sendToAll} onChange={() => setSendToAll(false)} className="accent-[var(--color-accent)]" />
            Chọn nhiều học viên cụ thể
          </label>
          {loadingRecipients ? (
            <p className="mt-4 text-xs text-[var(--color-muted)]">Đang tải danh sách học viên...</p>
          ) : recipients.length === 0 ? (
            <p className="mt-4 text-xs text-[var(--color-muted)]">{courseId ? 'Khóa học hiện chưa có học viên Active.' : 'Chọn khóa học để tải danh sách học viên.'}</p>
          ) : (
            <div className="mt-4 max-h-64 space-y-1 overflow-y-auto border-t border-[var(--color-line)] pt-3">
              {recipients.map((recipient) => (
                <label key={recipient.id} className={`flex cursor-pointer items-start gap-3 rounded-md p-2 text-sm transition-colors ${sendToAll ? 'opacity-60' : 'hover:bg-[var(--color-surface-hover)]'}`}>
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(recipient.id)}
                    disabled={sendToAll}
                    onChange={(event) => setSelectedIds((current) => event.target.checked
                      ? [...current, recipient.id]
                      : current.filter((id) => id !== recipient.id))}
                    className="mt-0.5 accent-[var(--color-accent)]"
                  />
                  <span className="min-w-0">
                    <span className="block font-medium text-[var(--color-ink)]">{recipient.name}{recipient.studentId ? ` · ${recipient.studentId}` : ''}</span>
                    <span className="block truncate text-xs text-[var(--color-muted)]">{recipient.email}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
          {!sendToAll && selectedIds.length > 0 && <p className="mt-3 text-xs font-medium text-[var(--color-accent)]">{selectedIds.length} học viên được chọn</p>}
        </fieldset>

        <label className="block text-sm font-medium text-[var(--color-secondary)]">
          Tiêu đề
          <input
            required
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
          />
        </label>

        <label className="block text-sm font-medium text-[var(--color-secondary)]">
          Loại thông báo
          <select
            value={notificationType}
            onChange={(event) => setNotificationType(event.target.value as (typeof notificationTypes)[number]['value'])}
            className="mt-2 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
          >
            {notificationTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
          {selectedType.actionLabel && (
            <span className="mt-1 block text-xs text-[var(--color-muted)]">
              Tự thêm nút “{selectedType.actionLabel}” vào thông báo của học viên.
            </span>
          )}
        </label>

        <label className="block text-sm font-medium text-[var(--color-secondary)]">
          Nội dung
          <textarea
            required
            rows={6}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="mt-2 w-full resize-y rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
          />
        </label>

        <div className="flex justify-end">
          <button type="submit" disabled={sending || loadingCourses || loadingRecipients} className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60">
            {selectedIds.length > 0 && !sendToAll ? <CheckSquare size={16} strokeWidth={1.5} aria-hidden="true" /> : <Send size={16} strokeWidth={1.5} aria-hidden="true" />}
            {sending ? 'Đang gửi...' : 'Gửi thông báo'}
          </button>
        </div>
      </form>
    </div>
  );
}
