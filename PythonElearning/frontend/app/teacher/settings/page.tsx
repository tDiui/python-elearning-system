"use client";

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';

const emptyForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
type ApiResponse = { success: boolean; message?: string };

export default function TeacherSettingsPage() {
  const router = useRouter();
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (form.newPassword !== form.confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      setNotice('');
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      router.replace('/login');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('http://localhost:5000/api/auth/password', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword: form.currentPassword,
          newPassword: form.newPassword,
        }),
      });
      const payload = await response.json() as ApiResponse;
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể đổi mật khẩu.');
      }

      setForm(emptyForm);
      setNotice(payload.message || 'Đã đổi mật khẩu thành công.');
    } catch (saveError) {
      console.error('Lỗi đổi mật khẩu giảng viên:', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Không thể đổi mật khẩu.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6 pb-10">
      <header>
        <h1 className="text-2xl font-medium text-[var(--color-ink)]">Cài đặt tài khoản</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Quản lý mật khẩu bằng chức năng tài khoản hiện có.</p>
      </header>

      {notice && <p role="status" className="rounded-[var(--radius-control)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] px-4 py-3 text-sm text-[var(--color-ink)]">{notice}</p>}
      {error && <p role="alert" className="rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-ink)]">{error}</p>}

      <form onSubmit={changePassword} className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 sm:p-8">
        <div className="mb-5 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
            <KeyRound size={19} strokeWidth={1.5} aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-medium text-[var(--color-ink)]">Đổi mật khẩu</h2>
            <p className="mt-1 text-xs text-[var(--color-muted)]">Mật khẩu mới cần có từ 6 đến 128 ký tự.</p>
          </div>
        </div>

        <div className="space-y-4">
          <label className="block text-sm font-medium text-[var(--color-secondary)]">
            Mật khẩu hiện tại
            <input
              required
              type="password"
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={(event) => setForm((current) => ({ ...current, currentPassword: event.target.value }))}
              className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
            />
          </label>
          <label className="block text-sm font-medium text-[var(--color-secondary)]">
            Mật khẩu mới
            <input
              required
              type="password"
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={form.newPassword}
              onChange={(event) => setForm((current) => ({ ...current, newPassword: event.target.value }))}
              className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
            />
          </label>
          <label className="block text-sm font-medium text-[var(--color-secondary)]">
            Xác nhận mật khẩu mới
            <input
              required
              type="password"
              minLength={6}
              maxLength={128}
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(event) => setForm((current) => ({ ...current, confirmPassword: event.target.value }))}
              className="mt-1.5 w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 font-normal text-[var(--color-ink)] outline-none transition-colors focus:border-[var(--color-accent-line)] focus:ring-2 focus:ring-[var(--color-accent-line)]"
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Đang lưu...' : 'Đổi mật khẩu'}
          </button>
        </div>
      </form>
    </div>
  );
}
