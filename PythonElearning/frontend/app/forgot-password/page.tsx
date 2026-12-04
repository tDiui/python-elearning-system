"use client";

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const submitRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      const response = await fetch('http://localhost:5000/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        throw new Error(payload.message || 'Không thể gửi yêu cầu khôi phục mật khẩu.');
      }
      setMessage({ type: 'success', text: payload.message });
    } catch (requestError) {
      console.error('Lỗi gửi yêu cầu khôi phục mật khẩu:', requestError);
      setMessage({
        type: 'error',
        text: requestError instanceof Error ? requestError.message : 'Không thể kết nối máy chủ',
      });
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

        <h1 className="mb-1 text-2xl font-medium text-[var(--color-ink)]">Quên mật khẩu</h1>
        <p className="mb-6 text-sm text-[var(--color-muted)]">
          Nhập email tài khoản của bạn. Nếu email đã đăng ký, chúng tôi sẽ gửi liên kết đặt lại mật khẩu có hiệu lực trong 15 phút.
        </p>

        <form onSubmit={submitRequest} className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            maxLength={150}
            placeholder="name@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
          {message && (
            <p
              role={message.type === 'error' ? 'alert' : 'status'}
              className={`rounded-[var(--radius-control)] p-3 text-sm ${
                message.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              }`}
            >
              {message.text}
            </p>
          )}
          <Button type="submit" fullWidth disabled={loading}>
            {loading ? 'Đang gửi...' : 'Gửi liên kết đặt lại mật khẩu'}
          </Button>
        </form>
      </div>
    </div>
  );
}
