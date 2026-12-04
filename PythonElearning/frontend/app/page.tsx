import Link from 'next/link';

export default function Home() {
  return (
    <main className="flex min-h-screen items-center bg-[var(--color-page)] px-6 py-12">
      <section className="mx-auto grid w-full max-w-5xl items-center gap-12 md:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-[var(--color-accent)]">PyLearn</p>
          <h1 className="mt-3 text-3xl font-medium text-[var(--color-ink)]">Học Python theo lộ trình, bài tập và quiz</h1>
          <p className="mt-4 text-base text-[var(--color-secondary)]">
            Hệ thống e-learning Python dành cho sinh viên, giảng viên và quản trị viên
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex items-center rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)]"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2 text-sm font-medium text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]"
            >
              Tạo tài khoản
            </Link>
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6 shadow-sm">
          <p className="font-mono text-xs text-[var(--color-muted)]">Python · thực hành</p>
          <pre className="mt-4 overflow-x-auto font-mono text-sm leading-7 text-[var(--color-ink)]"><code><span className="text-[var(--color-accent)]">&gt;&gt;&gt;</span> def chao(name):{'\n'}
  <span className="text-[var(--color-accent)]">&gt;&gt;&gt;</span> return f&quot;Xin chào, {`{name}`}&quot;{'\n'}
<span className="text-[var(--color-accent)]">&gt;&gt;&gt;</span> chao(&quot;PyLearn&quot;){'\n'}
&apos;Xin chào, PyLearn&apos;</code></pre>
        </div>
      </section>
    </main>
  );
}
