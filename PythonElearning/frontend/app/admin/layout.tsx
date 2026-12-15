"use client";

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { BarChart3, BookOpen, LayoutDashboard, Settings, Users } from 'lucide-react';
import AccountMenu from '../../components/AccountMenu';

const adminNavigation = [
  { label: 'Tổng quan', href: '/admin/dashboard', available: true, Icon: LayoutDashboard },
  { label: 'Người dùng', href: '/admin/users', available: true, Icon: Users },
  { label: 'Khóa học', href: '/admin/courses', available: true, Icon: BookOpen },
  { label: 'Phân tích', href: '/admin/analytics', available: true, Icon: BarChart3 },
  { label: 'Cài đặt', href: '/admin/settings', available: true, Icon: Settings }
];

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

const getAuthSnapshot = () => {
  const token = localStorage.getItem('token');
  const storedUser = localStorage.getItem('user');
  if (!token || !storedUser) return 'invalid';

  try {
    const user = JSON.parse(storedUser) as { fullName?: string; role?: string };
    const role = normalizeRole(user.role || '');
    if (!['admin', 'quan tri vien'].includes(role)) return 'invalid';
    return `ready:${user.fullName || 'Admin'}`;
  } catch {
    return 'invalid';
  }
};

export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const authSnapshot = useSyncExternalStore(subscribeToAuth, getAuthSnapshot, () => 'loading');
  const isInvalid = authSnapshot === 'invalid';
  const userName = authSnapshot.startsWith('ready:') ? authSnapshot.slice(6) : 'Admin';

  useEffect(() => {
    if (isInvalid) router.replace('/login');
  }, [isInvalid, router]);

  if (authSnapshot === 'loading' || isInvalid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-page)] text-sm font-medium text-[var(--color-secondary)]">
        Đang xác thực quyền quản trị...
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full bg-[var(--color-page)] print:block print:h-auto print:bg-white">
      <aside className="z-10 flex w-64 shrink-0 flex-col justify-between border-r border-[var(--color-line)] bg-[var(--color-surface)] print:hidden">
        <div>
          <div className="flex h-16 items-center border-b border-[var(--color-line)] px-6">
            <div className="mr-3 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-admin)] text-sm font-medium text-white">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="white" />
                <path d="M2 12L12 17L22 12" stroke="white" strokeWidth="2" />
                <path d="M2 17L12 22L22 17" stroke="white" strokeWidth="2" />
              </svg>
            </div>
            <span className="text-base font-medium text-[var(--color-ink)]">PyLearn AI</span>
          </div>
          <nav aria-label="Điều hướng quản trị" className="mt-4 flex flex-col gap-1 px-3">
            {adminNavigation.map((item) => item.available ? (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname === item.href ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors ${
                  pathname === item.href
                    ? 'bg-[var(--color-admin-soft)] text-[var(--color-admin)]'
                    : 'text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]'
                }`}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                  <item.Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                </span>
                {item.label}
              </Link>
            ) : (
              <span key={item.href} aria-disabled="true" className="flex cursor-not-allowed items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium text-[var(--color-muted)]">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                  <item.Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                </span>
                {item.label}
              </span>
            ))}
          </nav>
        </div>
        <div className="border-t border-[var(--color-line)] px-6 py-4">
          <p className="truncate text-sm font-medium text-[var(--color-ink)]">{userName}</p>
          <p className="text-[11px] font-medium text-[var(--color-admin)]">Quản trị viên</p>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden print:block print:overflow-visible">
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--color-line)] bg-[var(--color-surface)] px-8 print:hidden">
          <p className="text-sm font-medium text-[var(--color-secondary)]">Quản trị hệ thống</p>
          <AccountMenu
            fullName={userName}
            roleLabel="Quản trị viên"
            avatarClassName="bg-[var(--color-admin)] text-white"
          />
        </header>
        <div className="flex-1 overflow-y-auto bg-[var(--color-page)] p-8 print:overflow-visible print:bg-white print:p-0">{children}</div>
      </main>
    </div>
  );
}
