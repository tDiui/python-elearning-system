"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { BarChart3, Bell, BookOpen, ClipboardCheck, Compass, LayoutDashboard, Map, Search, UserRound, Zap } from 'lucide-react';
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

const getStudentAuthSnapshot = () => {
  const token = localStorage.getItem('token');
  const storedUser = localStorage.getItem('user');
  if (!token || !storedUser) return 'guest';

  try {
    const user = JSON.parse(storedUser) as { fullName?: string; role?: string };
    const role = normalizeRole(user.role || '');
    if (!['student', 'sinh vien'].includes(role)) return 'invalid';
    return `ready:${user.fullName || 'Student'}`;
  } catch {
    return 'guest';
  }
};

const subscribeToHydration = () => () => {};
const getClientHydrationSnapshot = () => true;
const getServerHydrationSnapshot = () => false;

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const isPublicExploreRoute = pathname === '/student/explore' || pathname.startsWith('/student/explore/');
  const authSnapshot = useSyncExternalStore(subscribeToAuth, getStudentAuthSnapshot, () => 'loading');
  const isUnauthorized = !isPublicExploreRoute && !authSnapshot.startsWith('ready:');

  const [userName, setUserName] = useState('Student');
  const [notificationCount, setNotificationCount] = useState(0);
  const isMounted = useSyncExternalStore(
    subscribeToHydration,
    getClientHydrationSnapshot,
    getServerHydrationSnapshot
  );

  useEffect(() => {
    if (authSnapshot !== 'loading' && isUnauthorized) {
      router.replace('/login');
    }
  }, [authSnapshot, isUnauthorized, router]);

  useEffect(() => {
    const fetchStudentProfile = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;

        const response = await fetch('http://localhost:5000/api/student/dashboard', {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        const result = await response.json();
        if (result?.success) {
          if (result?.data?.fullName) {
            setUserName(result.data.fullName);
          }
          if (typeof result?.data?.notificationCount === 'number') {
            setNotificationCount(result.data.notificationCount);
          }
        }
      } catch (error) {
        console.error('Không lấy được thông tin người dùng:', error);
      }
    };

    fetchStudentProfile();
  }, []);

  useEffect(() => {
    const updateNotificationCount = (event: Event) => {
      const detail = (event as CustomEvent<{ unreadCount: number }>).detail;
      if (typeof detail?.unreadCount === 'number') setNotificationCount(detail.unreadCount);
    };
    window.addEventListener('student-notifications-updated', updateNotificationCount);
    return () => window.removeEventListener('student-notifications-updated', updateNotificationCount);
  }, []);

  const menuItems = [
    { title: 'Dashboard', path: '/student/dashboard', Icon: LayoutDashboard },
    { title: 'Courses', path: '/student/courses', Icon: BookOpen },
    { title: 'Khám phá khóa học', path: '/student/explore', Icon: Compass },
    { title: 'My Learning Path', path: '/student/learning-path', Icon: Map },
    { title: 'Exercises', path: '/student/exercises', Icon: ClipboardCheck },
    { title: 'Results & Analytics', path: '/student/analytics', Icon: BarChart3 },
    { title: 'Profile', path: '/student/profile', Icon: UserRound },
  ];

  if (!isPublicExploreRoute && (authSnapshot === 'loading' || isUnauthorized)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-page)] text-sm font-medium text-[var(--color-secondary)]">
        Đang xác thực tài khoản học viên...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-[var(--color-page)]">
      <aside className="z-10 flex w-64 shrink-0 flex-col justify-between border-r border-[var(--color-line)] bg-[var(--color-surface)]">
        <div>
          <div className="flex h-16 items-center border-b border-[var(--color-line)] px-6">
            <div className="mr-3 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-student)]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="white" />
                <path d="M2 12L12 17L22 12" stroke="white" strokeWidth="2" />
              </svg>
            </div>
            <span className="text-base font-medium text-[var(--color-ink)]">PyLearn AI</span>
          </div>

          <nav className="mt-4 flex flex-col gap-1 px-3">
            {menuItems.map((item) => {
              const isActive = isMounted && pathname === item.path;

              return (
                <Link
                  key={item.path}
                  href={item.path}
                  className={`flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[var(--color-student-soft)] text-[var(--color-student)]'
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

        <div className="border-t border-[var(--color-line)] p-4">
          <div className="mb-4 flex flex-col gap-1">
            <Link
              href="/student/notifications"
              className="flex items-center justify-between rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center"><Bell size={18} strokeWidth={1.5} aria-hidden="true" /></span>
                Thông báo
              </span>
              {notificationCount > 0 && (
                <span className="min-w-5 rounded-[var(--radius-control)] bg-[var(--color-student-soft)] px-1.5 py-0.5 text-center text-xs font-medium text-[var(--color-student)]">
                  {notificationCount}
                </span>
              )}
            </Link>
            <Link
              href="/student/quiz"
              className={`flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors ${
                isMounted && pathname.startsWith('/student/quiz')
                  ? 'bg-[var(--color-student-soft)] text-[var(--color-student)]'
                  : 'text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]'
              }`}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center"><Zap size={18} strokeWidth={1.5} aria-hidden="true" /></span>
              Luyện quiz
            </Link>
          </div>
          <div className="border-t border-[var(--color-line)] px-3 pt-4">
            <p className="truncate text-sm font-medium text-[var(--color-ink)]">{userName}</p>
            <p className="text-[11px] text-[var(--color-muted)]">Sinh viên</p>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-surface)] px-8">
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
          <AccountMenu
            fullName={userName}
            roleLabel="Sinh viên"
            onProfileUpdated={(account) => setUserName(account.fullName)}
          />
        </header>

        <div className="flex-1 overflow-y-auto bg-[var(--color-page)] p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
