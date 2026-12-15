"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { BarChart3, Bell, BookOpen, ClipboardCheck, LayoutDashboard, Search, Settings, UserRound, Users } from 'lucide-react';
import AccountMenu from '../../components/AccountMenu';

const normalizeRole = (role: string) => role
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');

const subscribeToAuth = (callback: () => void) => {
  window.addEventListener('storage', callback);
  window.addEventListener('account-profile-updated', callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener('account-profile-updated', callback);
  };
};

const getTeacherAuthSnapshot = () => {
  const token = localStorage.getItem('token');
  const storedUser = localStorage.getItem('user');
  if (!token || !storedUser) return 'invalid';

  try {
    const user = JSON.parse(storedUser) as { fullName?: string; role?: string };
    const role = normalizeRole(user.role || '');
    if (!['teacher', 'giang vien', 'instructor'].includes(role)) return 'invalid';
    return `ready:${user.fullName || 'Instructor'}`;
  } catch {
    return 'invalid';
  }
};

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const authSnapshot = useSyncExternalStore(subscribeToAuth, getTeacherAuthSnapshot, () => 'loading');
  const isInvalid = authSnapshot === 'invalid';

  const [userName, setUserName] = useState('Instructor');
  const [notificationCount, setNotificationCount] = useState(0);

  useEffect(() => {
    if (isInvalid) router.replace('/login');
  }, [isInvalid, router]);

  useEffect(() => {
    const fetchLayoutData = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) {
          router.push('/login');
          return;
        }

        const response = await fetch('http://localhost:5000/api/teacher/layout', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const result = await response.json();
        if (result.success && result.data) {
          setUserName(result.data.fullName);
          setNotificationCount(result.data.notificationCount);
        }
      } catch (error) {
        console.error('Không lấy được thông tin layout:', error);
      }
    };

    fetchLayoutData();
  }, [router]);

  useEffect(() => {
    const handleProfileUpdated = (event: Event) => {
      const account = (event as CustomEvent<{ fullName?: string }>).detail;
      if (account?.fullName) setUserName(account.fullName);
    };

    window.addEventListener('account-profile-updated', handleProfileUpdated);
    return () => window.removeEventListener('account-profile-updated', handleProfileUpdated);
  }, []);

  const menuItems = [
    { title: 'Tổng quan', path: '/teacher/dashboard', Icon: LayoutDashboard },
    { title: 'Quản lý khóa học', path: '/teacher/courses', Icon: BookOpen },
    { title: 'Chấm bài tự luận', path: '/teacher/essay-grading', Icon: ClipboardCheck },
    { title: 'Gửi thông báo', path: '/teacher/notifications', Icon: Bell },
    { title: 'Quản lý đăng ký', path: '/teacher/enrollments', Icon: Users },
    { title: 'Phân tích', path: '/teacher/analytics', Icon: BarChart3 },
    { title: 'Hồ sơ', path: '/teacher/profile', Icon: UserRound },
    { title: 'Cài đặt', path: '/teacher/settings', Icon: Settings },
  ];

  if (authSnapshot === 'loading' || isInvalid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-page)] text-sm font-medium text-[var(--color-secondary)]">
        Đang xác thực quyền giảng viên...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-[var(--color-page)] print:block print:h-auto print:bg-white">
      <aside className="z-10 flex w-64 shrink-0 flex-col justify-between border-r border-[var(--color-line)] bg-[var(--color-surface)] print:hidden">
        <div>
          <div className="flex h-16 items-center border-b border-[var(--color-line)] px-6">
            <div className="mr-3 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-teacher)]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="white" />
                <path d="M2 12L12 17L22 12" stroke="white" strokeWidth="2" />
              </svg>
            </div>
            <span className="text-base font-medium text-[var(--color-ink)]">PyLearn AI</span>
          </div>

          <nav className="mt-4 flex flex-col gap-1 px-3">
            {menuItems.map((item) => {
              const isActive = pathname.startsWith(item.path);

              return (
                <Link
                  key={item.path}
                  href={item.path}
                  className={`flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--color-teacher-soft)] text-[var(--color-teacher)]'
                      : 'text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                    <item.Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  {item.title}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-[var(--color-line)] px-6 py-4">
          <p className="truncate text-sm font-medium text-[var(--color-ink)]">{userName}</p>
          <p className="text-[11px] font-medium text-[var(--color-teacher)]">Giảng viên</p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-surface)] px-8 print:hidden">
          <div className="relative w-80">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]">
              <Search size={18} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <input
              type="search"
              placeholder="Tìm kiếm"
              aria-label="Tìm kiếm"
              className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] py-2 pl-10 pr-4 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus:border-[var(--color-accent-line)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent-line)] transition-colors"
            />
          </div>
          <div className="flex items-center gap-4">
            <Link href="/teacher/notifications" aria-label="Thông báo" className="relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
              <Bell size={18} strokeWidth={1.5} aria-hidden="true" />
              {notificationCount > 0 && (
                <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--color-teacher)]" />
              )}
            </Link>
            <AccountMenu
              fullName={userName}
              roleLabel="Giảng viên"
              onProfileUpdated={(account) => setUserName(account.fullName)}
            />
          </div>
        </header>

        <div className="flex-1 overflow-y-auto bg-[var(--color-page)] p-8 print:overflow-visible print:bg-white print:p-0">
          {children}
        </div>
      </main>
    </div>
  );
}
