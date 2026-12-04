"use client";

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export default function RegisterPage() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    studentId: '',
    password: '',
    confirmPassword: ''
  });

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.studentId.trim()) {
      setMessage({ type: 'error', text: 'Vui lòng nhập mã sinh viên' });
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setMessage({ type: 'error', text: 'Mật khẩu xác nhận không khớp' });
      return;
    }

    setLoading(true);
    setMessage({ type: '', text: '' });

    try {
      const response = await fetch('http://localhost:5000/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firstName: formData.firstName,
          lastName: formData.lastName,
          email: formData.email,
          studentId: formData.studentId,
          password: formData.password
        }),
      });

      const data = await response.json();

      if (data.success) {
        setMessage({ type: 'success', text: 'Đăng ký thành công, đang chuyển trang...' });
        const returnUrl = sessionStorage.getItem('enrollment-return-url');
        const loginPath = returnUrl?.startsWith('/student/') && !returnUrl.startsWith('//')
          ? `/login?returnUrl=${encodeURIComponent(returnUrl)}`
          : '/login';
        setTimeout(() => {
          router.push(loginPath);
        }, 1500);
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
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-8 shadow-sm">
        <Link href="/login" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[var(--color-accent)] hover:text-[var(--color-accent-hover)]">
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          Quay lại đăng nhập
        </Link>

        <h1 className="mb-1 text-2xl font-medium text-[var(--color-ink)]">Tạo tài khoản</h1>
        <p className="mb-6 text-sm text-[var(--color-muted)]">Đăng ký để bắt đầu học Python</p>

        {message.text && (
          <div className={`mb-4 rounded-[var(--radius-control)] p-3 text-sm ${message.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'}`}>
            {message.text}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex gap-4">
            <Input label="Họ" name="firstName" value={formData.firstName} onChange={handleChange} required maxLength={100} />
            <Input label="Tên" name="lastName" value={formData.lastName} onChange={handleChange} required maxLength={100} />
          </div>

          <Input label="Email" type="email" name="email" value={formData.email} onChange={handleChange} required maxLength={150} />
          <Input label="Mã sinh viên" name="studentId" value={formData.studentId} onChange={handleChange} required maxLength={50} />
          <Input label="Mật khẩu" type="password" name="password" value={formData.password} onChange={handleChange} required minLength={6} maxLength={128} />
          <Input label="Xác nhận mật khẩu" type="password" name="confirmPassword" value={formData.confirmPassword} onChange={handleChange} required minLength={6} maxLength={128} />

          <Button type="submit" fullWidth disabled={loading}>
            {loading ? 'Đang xử lý...' : 'Tạo tài khoản'}
          </Button>
        </form>
      </div>
    </div>
  );
}
