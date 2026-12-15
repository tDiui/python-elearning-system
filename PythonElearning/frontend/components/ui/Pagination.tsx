"use client";

import { ChevronLeft, ChevronRight } from 'lucide-react';

export function paginateItems<T>(items: T[], page: number, pageSize: number) {
  const safeSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const startIndex = (currentPage - 1) * safeSize;

  return {
    items: items.slice(startIndex, startIndex + safeSize),
    currentPage,
    totalPages,
    totalItems,
    startIndex,
  };
}

export function buildPageTokens(currentPage: number, totalPages: number): Array<number | 'ellipsis-left' | 'ellipsis-right'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  if (currentPage <= 4) {
    return [1, 2, 3, 4, 5, 'ellipsis-right', totalPages];
  }
  if (currentPage >= totalPages - 3) {
    return [1, 'ellipsis-left', totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }
  return [1, 'ellipsis-left', currentPage - 1, currentPage, currentPage + 1, 'ellipsis-right', totalPages];
}

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  unit?: string;
  flush?: boolean;
  className?: string;
}

export function Pagination({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  unit = 'bản ghi',
  flush = false,
  className = '',
}: PaginationProps) {
  if (totalItems <= 0) return null;

  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * safeSize + 1;
  const end = Math.min(safePage * safeSize, totalItems);
  const tokens = buildPageTokens(safePage, totalPages);

  const containerClass = flush
    ? 'flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-line)] px-5 py-3.5 print:hidden'
    : 'mt-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 print:hidden';

  const navBtnClass =
    'inline-flex h-8 items-center gap-1 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 text-xs font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <nav aria-label="Phân trang danh sách" className={`${containerClass} ${className}`.trim()}>
      <span className="text-xs tabular-nums text-[var(--color-muted)]">
        Hiển thị <span className="font-medium text-[var(--color-ink)]">{start}–{end}</span> / {totalItems.toLocaleString('vi-VN')} {unit}
      </span>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          disabled={safePage <= 1}
          aria-label="Trang trước"
          className={navBtnClass}
        >
          <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
          Trước
        </button>

        {tokens.map((token) =>
          typeof token === 'number' ? (
            <button
              key={token}
              type="button"
              onClick={() => onPageChange(token)}
              aria-current={token === safePage ? 'page' : undefined}
              aria-label={`Trang ${token}`}
              className={`inline-flex h-8 min-w-8 items-center justify-center rounded-[var(--radius-control)] border px-2 text-xs font-medium tabular-nums transition-colors ${
                token === safePage
                  ? 'border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-secondary)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]'
              }`}
            >
              {token}
            </button>
          ) : (
            <span
              key={token}
              aria-hidden="true"
              className="inline-flex h-8 w-6 items-center justify-center text-xs text-[var(--color-muted)]"
            >
              …
            </span>
          )
        )}

        <button
          type="button"
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          disabled={safePage >= totalPages}
          aria-label="Trang tiếp"
          className={navBtnClass}
        >
          Tiếp
          <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
