"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound, LogOut, Pencil, Save, UserRound, X } from 'lucide-react';
import { createPortal } from 'react-dom';

type Account = {
  fullName: string;
  email: string;
  role: string;
  studentId?: string | null;
};

type AccountMenuProps = {
  fullName: string;
  roleLabel: string;
  onProfileUpdated?: (account: Account) => void;
  avatarClassName?: string;
  menuPlacement?: 'bottom-end' | 'top-start';
};

type AccountResponse = {
  success: boolean;
  message?: string;
  data?: Account;
};

const API_ENDPOINT = 'http://localhost:5000/api/auth/profile';

export default function AccountMenu({
  fullName,
  roleLabel,
  onProfileUpdated,
  avatarClassName = 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]',
  menuPlacement = 'bottom-end',
}: AccountMenuProps) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const avatarRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [account, setAccount] = useState<Account | null>(null);
  const [form, setForm] = useState({ fullName: '', email: '' });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});

  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setEditing(false);
        setChangingPassword(false);
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, []);

  useLayoutEffect(() => {
    if (!open) return;

    const updateMenuPosition = () => {
      const anchor = avatarRef.current?.getBoundingClientRect();
      if (!anchor) return;

      const menuWidth = 256;
      const left = menuPlacement === 'top-start' ? anchor.left : anchor.right - menuWidth;
      const horizontalPosition = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8));
      setMenuStyle(menuPlacement === 'top-start'
        ? {
            left: horizontalPosition,
            bottom: Math.max(8, window.innerHeight - anchor.top + 8),
            position: 'fixed',
          }
        : {
            left: horizontalPosition,
            top: anchor.bottom + 8,
            position: 'fixed',
          });
    };

    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
    };
  }, [menuPlacement, open]);

  const getToken = () => localStorage.getItem('token');

  const openEditForm = async () => {
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setOpen(false);
    setEditing(true);
    setLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await fetch(API_ENDPOINT, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const payload = await response.json() as AccountResponse;
      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Không thể tải thông tin tài khoản.');
      }
      setAccount(payload.data);
      setForm({ fullName: payload.data.fullName, email: payload.data.email });
    } catch (requestError) {
      console.error('Lỗi tải thông tin tài khoản:', requestError);
      setError(requestError instanceof Error ? requestError.message : 'Không thể tải thông tin tài khoản.');
    } finally {
      setLoading(false);
    }
  };

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }

    setSaving(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await fetch(API_ENDPOINT, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim(),
        }),
      });
      const payload = await response.json() as AccountResponse;
      if (!response.ok || !payload.success || !payload.data) {
        throw new Error(payload.message || 'Không thể cập nhật thông tin tài khoản.');
      }

      setAccount(payload.data);
      setForm({ fullName: payload.data.fullName, email: payload.data.email });
      const storedUser = localStorage.getItem('user');
      if (storedUser) {
        try {
          const user = JSON.parse(storedUser) as Record<string, unknown>;
          localStorage.setItem('user', JSON.stringify({
            ...user,
            fullName: payload.data.fullName,
            email: payload.data.email,
          }));
        } catch (storageError) {
          console.error('Không thể cập nhật cache tài khoản trong trình duyệt:', storageError);
        }
      }
      window.dispatchEvent(new CustomEvent('account-profile-updated', { detail: payload.data }));
      onProfileUpdated?.(payload.data);
      setEditing(false);
    } catch (requestError) {
      console.error('Lỗi cập nhật thông tin tài khoản:', requestError);
      setError(requestError instanceof Error ? requestError.message : 'Không thể cập nhật thông tin tài khoản.');
    } finally {
      setSaving(false);
    }
  };

  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getToken();
    if (!token) {
      router.replace('/login');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setSaving(true);
    setError('');
    setSuccessMessage('');
    try {
      const response = await fetch('http://localhost:5000/api/auth/password', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });
      const payload = await response.json() as AccountResponse;
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể đổi mật khẩu.');
      }

      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setSuccessMessage(payload.message || 'Đã đổi mật khẩu thành công.');
    } catch (requestError) {
      console.error('Lỗi đổi mật khẩu:', requestError);
      setError(requestError instanceof Error ? requestError.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.dispatchEvent(new Event('account-logged-out'));
    router.replace('/login');
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={avatarRef}
        type="button"
        aria-label="Mở menu tài khoản"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((isOpen) => !isOpen)}
        className={`flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] text-sm font-medium transition-opacity hover:opacity-90 ${avatarClassName}`}
      >
        {fullName?.trim().charAt(0) || 'U'}
      </button>

      {open && typeof document !== 'undefined' && createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={menuStyle}
          className="z-[100] w-64 overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] py-2 shadow-sm"
        >
          <div className="border-b border-[var(--color-line)] px-4 py-3">
            <p className="truncate text-sm font-medium text-[var(--color-ink)]">{fullName || 'Tài khoản'}</p>
            <p className="mt-1 text-xs text-[var(--color-muted)]">{roleLabel}</p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => void openEditForm()}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
          >
            <Pencil className="h-4 w-4 text-[var(--color-muted)]" strokeWidth={1.5} />
            Chỉnh sửa thông tin
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setError('');
              setSuccessMessage('');
              setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
              setChangingPassword(true);
            }}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
          >
            <KeyRound className="h-4 w-4 text-[var(--color-muted)]" strokeWidth={1.5} />
            Đổi mật khẩu
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={logout}
            className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.5} />
            Đăng xuất
          </button>
        </div>,
        document.body
      )}

      {(editing || changingPassword) && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--color-ink)]/40 p-4" onMouseDown={(event) => {
          if (event.target === event.currentTarget) {
            setEditing(false);
            setChangingPassword(false);
          }
        }}>
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby={changingPassword ? 'account-password-title' : 'account-edit-title'}
            className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-sm"
          >
            <div className="mb-5 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
                  <UserRound className="h-5 w-5" strokeWidth={1.5} />
                </div>
                <div>
                  <h2 id={changingPassword ? 'account-password-title' : 'account-edit-title'} className="text-base font-medium text-[var(--color-ink)]">
                    {changingPassword ? 'Đổi mật khẩu' : 'Thông tin tài khoản'}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--color-muted)]">
                    {changingPassword ? 'Xác nhận mật khẩu hiện tại để tiếp tục' : 'Cập nhật họ tên và email của bạn'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => {
                  setEditing(false);
                  setChangingPassword(false);
                  setError('');
                  setSuccessMessage('');
                }}
                className="rounded-[var(--radius-control)] p-1.5 text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
              >
                <X className="h-5 w-5" strokeWidth={1.5} />
              </button>
            </div>

            {editing && loading ? (
              <p className="py-8 text-center text-sm text-[var(--color-muted)]">Đang tải thông tin...</p>
            ) : changingPassword ? (
              <form onSubmit={changePassword} className="flex flex-col gap-4">
                <label className="flex flex-col gap-2 text-sm font-medium text-[var(--color-secondary)]">
                  Mật khẩu hiện tại
                  <input
                    required
                    type="password"
                    autoComplete="current-password"
                    value={passwordForm.currentPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                  />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium text-[var(--color-secondary)]">
                  Mật khẩu mới
                  <input
                    required
                    type="password"
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={passwordForm.newPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                  />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium text-[var(--color-secondary)]">
                  Xác nhận mật khẩu mới
                  <input
                    required
                    type="password"
                    minLength={6}
                    maxLength={128}
                    autoComplete="new-password"
                    value={passwordForm.confirmPassword}
                    onChange={(event) => setPasswordForm((current) => ({ ...current, confirmPassword: event.target.value }))}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                  />
                </label>
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                {successMessage && <p role="status" className="rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] px-3 py-2 text-sm text-[var(--color-accent)]">{successMessage}</p>}
                <div className="mt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setChangingPassword(false);
                      setSuccessMessage('');
                    }}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-2 text-sm font-medium text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    {saving ? 'Đang lưu...' : 'Đổi mật khẩu'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={saveProfile} className="flex flex-col gap-4">
                <label className="flex flex-col gap-2 text-sm font-medium text-[var(--color-secondary)]">
                  Họ và tên
                  <input
                    required
                    maxLength={100}
                    value={form.fullName}
                    onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                  />
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium text-[var(--color-secondary)]">
                  Email
                  <input
                    required
                    type="email"
                    maxLength={150}
                    value={form.email}
                    onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-3 py-2 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
                  />
                </label>
                {account?.studentId && (
                  <p className="text-xs text-[var(--color-muted)]">
                    Mã sinh viên: <span className="font-medium text-[var(--color-secondary)]">{account.studentId}</span>
                  </p>
                )}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                <div className="mt-2 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setSuccessMessage('');
                    }}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-2 text-sm font-medium text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
