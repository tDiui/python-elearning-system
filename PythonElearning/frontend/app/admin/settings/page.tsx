"use client";

import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck
} from 'lucide-react';

type Provider = '' | 'openai' | 'gemini';
type SystemSettings = {
  provider: Provider;
  model: string;
  apiKeyConfigured: boolean;
  prompt: string;
  updatedAt: string | null;
  encryptionConfigured: boolean;
};
type SettingsForm = {
  provider: Provider;
  model: string;
  apiKey: string;
  prompt: string;
};
type BackupItem = { name: string; size: number; createdAt: string; modifiedAt: string };
type BackupData = { backupDirConfigured: boolean; backups: BackupItem[] };
type ApiResponse<T> = { success: boolean; message?: string; code?: string; data: T };

const emptyForm: SettingsForm = { provider: '', model: '', apiKey: '', prompt: '' };

const controlClass = 'rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-60';
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-60';

async function adminRequest<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');

  const response = await fetch(`http://localhost:5000/api/admin${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: ['Bearer', token].join(' '),
      ...init?.headers
    }
  });
  const payload = await response.json() as ApiResponse<T>;
  if (!response.ok || !payload.success) {
    throw new Error(payload.message || 'Không thể hoàn tất yêu cầu cấu hình.');
  }
  return payload;
}

function formFromSettings(settings: SystemSettings): SettingsForm {
  return {
    provider: settings.provider,
    model: settings.model,
    apiKey: '',
    prompt: settings.prompt
  };
}

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [form, setForm] = useState<SettingsForm>(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupBusy, setBackupBusy] = useState<'backup' | 'restore' | null>(null);
  const [selectedBackup, setSelectedBackup] = useState('');
  const [backupNotice, setBackupNotice] = useState('');
  const [backupError, setBackupError] = useState('');

  const loadBackups = async (signal?: AbortSignal) => {
    setBackupError('');
    try {
      const result = await adminRequest<BackupData>('/system/backups', signal ? { signal } : undefined);
      setBackups(result.data.backups || []);
      setSelectedBackup((current) => current || result.data.backups?.[0]?.name || '');
    } catch (loadError) {
      if (signal?.aborted) return;
      console.error('Lỗi tải danh sách backup:', loadError);
      setBackupError(loadError instanceof Error ? loadError.message : 'Không thể tải danh sách bản sao lưu.');
    } finally {
      if (!signal?.aborted) setBackupsLoading(false);
    }
  };

  const handleCreateBackup = async () => {
    setBackupBusy('backup');
    setBackupError('');
    setBackupNotice('');
    try {
      const result = await adminRequest<Record<string, never>>('/system/backup', { method: 'POST' });
      setBackupNotice(result.message || 'Đã tạo yêu cầu sao lưu.');
      await loadBackups();
    } catch (actionError) {
      console.error('Lỗi tạo backup:', actionError);
      setBackupError(actionError instanceof Error ? actionError.message : 'Không thể tạo bản sao lưu.');
    } finally {
      setBackupBusy(null);
    }
  };

  const handleRestoreBackup = async () => {
    if (!selectedBackup) {
      setBackupError('Vui lòng chọn bản sao lưu để phục hồi.');
      return;
    }
    const confirmed = window.confirm(`Phục hồi từ "${selectedBackup}"? Thao tác này có thể ghi đè dữ liệu. Chỉ thực hiện trên DB thử nghiệm.`);

    if (!confirmed) return;
    setBackupBusy('restore');
    setBackupError('');
    setBackupNotice('');
    try {
      const result = await adminRequest<Record<string, never>>('/system/restore', {
        method: 'POST',
        body: JSON.stringify({ name: selectedBackup })
      });
      setBackupNotice(result.message || 'Đã gửi yêu cầu phục hồi.');
    } catch (actionError) {
      console.error('Lỗi phục hồi backup:', actionError);
      setBackupError(actionError instanceof Error ? actionError.message : 'Không thể phục hồi bản sao lưu.');
    } finally {
      setBackupBusy(null);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    const loadSettings = async () => {
      try {
        const result = await adminRequest<SystemSettings>('/settings', { signal: controller.signal });
        setSettings(result.data);
        setForm(formFromSettings(result.data));
        setError('');
      } catch (loadError) {
        if (controller.signal.aborted) return;
        console.error('Lỗi tải cấu hình hệ thống:', loadError);
        setError(loadError instanceof Error ? loadError.message : 'Không thể tải cấu hình hệ thống.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void loadSettings();
    const timer = window.setTimeout(() => { setBackupsLoading(true); void loadBackups(controller.signal); }, 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [refreshKey]);

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');

    try {
      const result = await adminRequest<SystemSettings>('/settings', {
        method: 'PUT',
        body: JSON.stringify(form)
      });
      setSettings(result.data);
      setForm(formFromSettings(result.data));
      setNotice(result.message || 'Đã lưu cấu hình.');
    } catch (saveError) {
      console.error('Lỗi lưu cấu hình hệ thống:', saveError);
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu cấu hình hệ thống.');
    } finally {
      setSaving(false);
    }
  };

  const cancelChanges = () => {
    if (settings) setForm(formFromSettings(settings));
    setError('');
    setNotice('');
    setShowApiKey(false);
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6 pb-10">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-xs text-[var(--color-muted)]">Quản trị <span className="text-[var(--color-accent)]">› Thiết lập</span></p>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Thiết lập hệ thống</h1>
          <p className="mt-1 text-sm text-[var(--color-secondary)]">Quản lý cấu hình AI Lộ trình và trạng thái các nhóm thiết lập khác.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            setError('');
            setNotice('');
            setRefreshKey((key) => key + 1);
          }}
          disabled={loading || saving}
          className={secondaryButton}
        >
          <RefreshCw size={16} strokeWidth={1.5} className={loading ? 'animate-spin' : ''} />
          Làm mới
        </button>
      </header>

      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-[var(--radius-control)] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <Check size={16} strokeWidth={1.5} /> {notice}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-[var(--radius-control)] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {!settings?.encryptionConfigured && (
        <section aria-label="Thiết lập khóa mã hóa" className="rounded-[var(--radius-card)] border border-amber-200 bg-amber-50 p-6">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-amber-700" />
            <div className="min-w-0">
              <h2 className="text-sm font-medium text-amber-950">Cần cấu hình khóa mã hóa trên máy chủ</h2>
              <p className="mt-1 text-sm leading-6 text-amber-900">
                API Key sẽ chỉ được lưu sau khi backend có biến môi trường <code className="rounded-[var(--radius-control)] bg-amber-100 px-1 py-0.5">SYSTEM_SETTINGS_ENCRYPTION_KEY</code> gồm 64 ký tự hex.
                Tạo khóa cục bộ bằng lệnh dưới đây, thêm kết quả vào <code className="rounded-[var(--radius-control)] bg-amber-100 px-1 py-0.5">backend/.env</code>, rồi khởi động lại backend.
              </p>
              <code className="mt-3 block overflow-x-auto rounded-[var(--radius-control)] border border-amber-200 bg-[var(--color-surface)] p-3 font-mono text-xs text-[var(--color-secondary)]">
                node -e &quot;console.log(require(&apos;crypto&apos;).randomBytes(32).toString(&apos;hex&apos;))&quot;
              </code>
              <p className="mt-2 text-xs leading-5 text-amber-800">
                Chỉ tạo khóa mới khi chưa có tệp cấu hình được lưu. Nếu tệp đã tồn tại, hãy khôi phục khóa cũ thay vì tạo khóa khác. Không chia sẻ khóa; nếu mất khóa, backend không thể giải mã API Key đã lưu.
              </p>
            </div>
          </div>
        </section>
      )}

      {loading && !settings ? (
        <div className="flex min-h-48 items-center justify-center text-sm text-[var(--color-secondary)]">
          <span className="flex items-center gap-2"><RefreshCw size={16} strokeWidth={1.5} className="animate-spin" /> Đang tải cấu hình...</span>
        </div>
      ) : (
        <>
          <form onSubmit={(event) => void saveSettings(event)} className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
            <div className="flex items-start gap-3 border-b border-[var(--color-line)] px-6 py-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--color-surface-hover)] text-[var(--color-muted)]"><Bot size={18} strokeWidth={1.5} /></span>
              <div>
                <h2 className="font-medium text-[var(--color-ink)]">AI Lộ trình học tập</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--color-muted)]">Cấu hình nhà cung cấp, model, API Key và prompt mẫu theo đặc tả UC3.3.</p>
              </div>
            </div>

            <div className="space-y-5 p-6">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
                  Nhà cung cấp AI
                  <select
                    value={form.provider}
                    onChange={(event) => setForm((current) => ({ ...current, provider: event.target.value as Provider }))}
                    required
                    className={controlClass}
                  >
                    <option value="" disabled>Chọn nhà cung cấp</option>
                    <option value="openai">OpenAI</option>
                    <option value="gemini">Gemini</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
                  Model
                  <input
                    value={form.model}
                    onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
                    required
                    maxLength={150}
                    placeholder="Tên model"
                    className={`${controlClass} placeholder:text-[var(--color-muted)]`}
                  />
                  <span className="font-normal text-[var(--color-muted)]">Nhập đúng tên model của nhà cung cấp; hệ thống không tự chọn model.</span>
                </label>
              </div>

              <label className="flex flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
                API Key
                <span className="relative">
                  <input
                    type={showApiKey ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={form.apiKey}
                    onChange={(event) => setForm((current) => ({ ...current, apiKey: event.target.value }))}
                    required={!settings?.apiKeyConfigured}
                    maxLength={2048}
                    placeholder={settings?.apiKeyConfigured ? 'Đã lưu — nhập key mới để thay thế' : 'Nhập API Key'}
                    className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] py-2.5 pl-3 pr-11 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus-visible:border-[var(--color-accent-line)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey((visible) => !visible)}
                    aria-label={showApiKey ? 'Ẩn API Key' : 'Hiện API Key'}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-[var(--color-muted)] transition-colors hover:text-[var(--color-ink)] focus-visible:text-[var(--color-accent)]"
                  >
                    {showApiKey ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                  </button>
                </span>
                <span className="font-normal text-[var(--color-muted)]">
                  {settings?.apiKeyConfigured
                    ? 'Để trống nếu giữ nguyên key hiện tại. Giá trị đã lưu không được gửi về trình duyệt.'
                    : 'Key được mã hóa AES-256-GCM trước khi ghi vào tệp cấu hình trên máy chủ.'}
                </span>
              </label>

              <label className="flex flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
                Prompt mẫu
                <textarea
                  value={form.prompt}
                  onChange={(event) => setForm((current) => ({ ...current, prompt: event.target.value }))}
                  required
                  maxLength={20000}
                  rows={9}
                  placeholder="Prompt mẫu"
                  className={`${controlClass} resize-y leading-6 placeholder:text-[var(--color-muted)]`}
                />
                <span className="text-right font-normal text-[var(--color-muted)]">{form.prompt.length.toLocaleString('vi-VN')} / 20.000 ký tự</span>
              </label>

              {settings?.updatedAt && (
                <p className="font-mono text-xs text-[var(--color-muted)]">
                  Lưu lần cuối: {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(settings.updatedAt))}
                </p>
              )}

              <div className="flex flex-col-reverse justify-between gap-3 border-t border-[var(--color-line)] pt-5 sm:flex-row sm:items-center">
                <p className="flex items-center gap-1.5 text-xs text-[var(--color-secondary)]"><LockKeyhole size={16} strokeWidth={1.5} /> API Key được mã hóa khi lưu trên máy chủ.</p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={cancelChanges}
                    disabled={saving}
                    className="rounded-[var(--radius-control)] border border-[var(--color-line)] px-4 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:opacity-60"
                  >
                    Hủy thay đổi
                  </button>
                  <button
                    type="submit"
                    disabled={saving || loading || !settings?.encryptionConfigured}
                    className={primaryButton}
                  >
                    {saving ? <RefreshCw size={16} strokeWidth={1.5} className="animate-spin" /> : <Save size={16} strokeWidth={1.5} />}
                    {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
                  </button>
                </div>
              </div>
            </div>
          </form>

          <section className="flex items-start gap-3 rounded-[var(--radius-card)] border border-[var(--color-accent-line)] bg-[var(--color-accent-soft)] p-6">
            <ShieldCheck size={18} strokeWidth={1.5} className="mt-0.5 shrink-0 text-[var(--color-accent)]" />
            <div>
              <h2 className="text-sm font-medium text-[var(--color-ink)]">Cấu hình AI được dùng khi tạo lộ trình</h2>
              <p className="mt-1 text-sm leading-6 text-[var(--color-secondary)]">
                Provider, model và API Key đã lưu được ưu tiên khi tạo lộ trình; nếu chưa có cấu hình đã lưu, backend dùng các biến môi trường. Lưu cấu hình không gửi yêu cầu kiểm tra tới nhà cung cấp AI.
              </p>
            </div>
          </section>

          <section aria-label="Thiết lập hệ thống" className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <article className="rounded-[var(--radius-card)] border border-dashed border-[var(--color-line)] bg-[var(--color-surface-hover)] p-6">
              <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-secondary)]"><Settings2 size={16} strokeWidth={1.5} /> Thông báo</div>
              <p className="mt-2 text-sm text-[var(--color-muted)]">Chưa hỗ trợ cấu hình chung.</p>
            </article>
            <article className="rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--color-secondary)]"><LockKeyhole size={16} strokeWidth={1.5} /> Sao lưu / phục hồi</div>
                <button type="button" onClick={() => void loadBackups()} disabled={backupsLoading || backupBusy !== null} className={secondaryButton}>Làm mới</button>
              </div>
              {backupNotice && <p role="status" className="mt-3 rounded-[var(--radius-control)] border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{backupNotice}</p>}
              {backupError && <p role="alert" className="mt-3 rounded-[var(--radius-control)] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{backupError}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleCreateBackup()} disabled={backupBusy !== null} className={primaryButton}>{backupBusy === 'backup' ? 'Đang xử lý...' : 'Sao lưu'}</button>
              </div>
              <label className="mt-4 flex flex-col gap-1.5 text-xs text-[var(--color-secondary)]">
                Chọn bản sao lưu
                <select value={selectedBackup} onChange={(e) => setSelectedBackup(e.target.value)} className={controlClass}>
                  <option value="">-- Chọn bản sao lưu --</option>
                  {backups.map((item) => (
                    <option key={item.name} value={item.name}>{item.name}</option>
                  ))}
                </select>
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleRestoreBackup()} disabled={backupBusy !== null || !selectedBackup} className={secondaryButton}>{backupBusy === 'restore' ? 'Đang xử lý...' : 'Phục hồi'}</button>
              </div>
              <div className="mt-4 max-h-48 overflow-auto rounded-[var(--radius-control)] border border-[var(--color-line)]">
                {backupsLoading ? (
                  <p className="p-3 text-sm text-[var(--color-muted)]">Đang tải danh sách...</p>
                ) : backups.length ? (
                  <ul className="divide-y divide-[var(--color-line)] text-sm">
                    {backups.map((item) => (
                      <li key={item.name} className="flex items-center justify-between gap-3 p-3">
                        <span className="min-w-0 truncate text-[var(--color-ink)]">{item.name}</span>
                        <span className="shrink-0 text-xs text-[var(--color-muted)]">{new Date(item.modifiedAt).toLocaleString('vi-VN')}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="p-3 text-sm text-[var(--color-muted)]">Chưa có bản sao lưu trong thư mục cấu hình.</p>
                )}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}