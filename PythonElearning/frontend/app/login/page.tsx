"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export default function LoginPage() {
  const router = useRouter();

  const [activeRole, setActiveRole] = useState<'student' | 'teacher' | 'admin'>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const roleConfig = {
    student: { label: 'Sinh viên', emailPlaceholder: 'nguyenvanan@student.edu.vn' },
    teacher: { label: 'Giảng viên', emailPlaceholder: 'nguyenthilan@edu.vn' },
    admin: { label: 'Quản trị viên', emailPlaceholder: 'admin@pylearn.edu.vn' }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const response = await fetch('http://localhost:5000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (data.success) {
        const roleName = String(data.user?.role || '').trim().toLowerCase();
        const normalizedRole = roleName.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const isAllowedRole = ['sinh vien', 'student', 'giang vien', 'teacher', 'admin', 'quan tri vien'].includes(normalizedRole);

        if (!isAllowedRole) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          setMessage({ type: 'error', text: 'Tài khoản này không có quyền đăng nhập vào hệ thống.' });
          return;
        }

        const actualRoleGroup: 'student' | 'teacher' | 'admin' =
          normalizedRole.includes('admin') || normalizedRole.includes('quan tri vien')
            ? 'admin'
            : normalizedRole.includes('giang vien') || normalizedRole.includes('teacher')
              ? 'teacher'
              : 'student';

        if (actualRoleGroup !== activeRole) {
          localStorage.removeItem('token');
          localStorage.removeItem('user');
          setMessage({
            type: 'error',
            text: `Tài khoản này thuộc vai trò ${roleConfig[actualRoleGroup].label}. Vui lòng chọn đúng vai trò trước khi đăng nhập.`
          });
          return;
        }

        setMessage({ type: 'success', text: 'Đăng nhập thành công, đang vào hệ thống...' });

        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));

        setTimeout(() => {
          if (normalizedRole.includes('admin') || normalizedRole.includes('quan tri vien')) {
            router.push('/admin/users');
          } else if (normalizedRole.includes('giang vien') || normalizedRole.includes('teacher')) {
            router.push('/teacher/dashboard');
          } else {
            const returnUrl = new URLSearchParams(window.location.search).get('returnUrl')
              || sessionStorage.getItem('enrollment-return-url');
            const safeStudentPath = returnUrl?.startsWith('/student/') && !returnUrl.startsWith('//')
              ? returnUrl
              : '/student/dashboard';
            sessionStorage.removeItem('enrollment-return-url');
            router.push(safeStudentPath);
          }
        }, 1000);
      } else {
        setMessage({ type: 'error', text: data.message });
      }
    } catch (error) {
      console.error(error);
      setMessage({ type: 'error', text: 'Không thể kết nối đến máy chủ' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--color-page)] p-4">
      <div className="mb-8 flex flex-col items-center text-center">
        <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-accent)]">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="white" />
            <path d="M2 12L12 17L22 12" stroke="white" strokeWidth="2" />
            <path d="M2 17L12 22L22 17" stroke="white" strokeWidth="2" />
          </svg>
        </div>
        <h1 className="text-2xl font-medium text-[var(--color-ink)]">PyLearn AI</h1>
        <p className="mt-1 text-sm text-[var(--color-muted)]">Học Python qua bài học, bài tập và quiz</p>
      </div>

      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 shadow-sm">
        <div className="mb-6">
          <p className="mb-2 text-sm font-medium text-[var(--color-secondary)]">Chọn vai trò</p>
          <div className="flex rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] p-1">
            {(Object.keys(roleConfig) as Array<keyof typeof roleConfig>).map((role) => (
              <button
                key={role}
                type="button"
                aria-pressed={activeRole === role}
                onClick={() => setActiveRole(role)}
                className={`flex-1 rounded-[var(--radius-control)] py-2 text-sm font-medium transition-colors ${
                  activeRole === role
                    ? 'bg-[var(--color-surface)] text-[var(--color-accent)] shadow-sm'
                    : 'text-[var(--color-secondary)] hover:text-[var(--color-ink)]'
                }`}
              >
                {roleConfig[role].label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {message.text && (
            <div className={`rounded-[var(--radius-control)] p-3 text-sm font-medium ${
              message.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
            }`}>
              {message.text}
            </div>
          )}

          <Input
            label="Email"
            type="email"
            placeholder={roleConfig[activeRole].emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <div className="flex flex-col gap-2">
            <Input
              label="Mật khẩu"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <div className="flex justify-end">
              <Link href="/forgot-password" className="text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">Quên mật khẩu</Link>
            </div>
          </div>

          <Button type="submit" fullWidth disabled={loading}>
            {loading ? 'Đang kiểm tra...' : 'Đăng nhập'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-[var(--color-secondary)]">
          Chưa có tài khoản? <Link href="/register" className="font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">Đăng ký</Link>
        </p>
      </div>

      <p className="mt-6 text-xs text-[var(--color-muted)]">
        Dữ liệu minh hoạ — prototype nghiên cứu E-learning Python
      </p>
    </div>
  );
}
