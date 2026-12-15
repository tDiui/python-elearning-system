"use client";

import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  GraduationCap,
  LockKeyhole,
  LockKeyholeOpen,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { Input } from '@/components/ui/Input';

type Role = { id: number; name: string };
type AdminUser = {
  id: number;
  fullName: string;
  email: string;
  studentId: string | null;
  role: Role;
  isActive: boolean;
  createdAt: string;
};
type ApiResponse<T> = { success: boolean; message?: string; data: T };
type UserList = { users: AdminUser[]; roles: Role[] };
type UserForm = { fullName: string; email: string; studentId: string; roleId: string; password: string };

const initialForm: UserForm = { fullName: '', email: '', studentId: '', roleId: '', password: '' };
const normalizeRole = (role: string) => role
  .trim()
  .toLowerCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '');
const isStudentRoleName = (roleName: string) => ['student', 'sinh vien'].includes(normalizeRole(roleName));
const formatRoleLabel = (roleName: string) => {
  const norm = normalizeRole(roleName);
  if (['student', 'sinh vien'].includes(norm)) return 'Sinh viên';
  if (['teacher', 'giang vien', 'instructor'].includes(norm)) return 'Giảng viên';
  if (['admin', 'quan tri vien'].includes(norm)) return 'Quản trị viên';
  return roleName;
};

const cardClass = 'rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)] p-6';
const controlClass = 'rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2.5 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]';
const modalControlClass = 'w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-sm text-[var(--color-ink)] focus-visible:border-[var(--color-accent-line)]';
const primaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] bg-[var(--color-accent)] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--color-accent-hover)] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton = 'inline-flex items-center justify-center gap-2 rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-2.5 text-sm font-medium text-[var(--color-ink)] transition-colors hover:bg-[var(--color-surface-hover)] disabled:cursor-not-allowed disabled:opacity-50';
const rowAction = 'rounded-[var(--radius-control)] p-2 text-[var(--color-secondary)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)] focus-visible:bg-[var(--color-surface-hover)] disabled:opacity-50';

const subscribeToUser = (callback: () => void) => {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
};

const getCurrentUserId = () => {
  const storedUser = localStorage.getItem('user');
  if (!storedUser) return '';
  try {
    const user = JSON.parse(storedUser) as { id?: number };
    return typeof user.id === 'number' ? String(user.id) : '';
  } catch {
    return '';
  }
};

async function adminRequest<T>(path: string, init: RequestInit = {}): Promise<ApiResponse<T>> {
  const token = localStorage.getItem('token');
  if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');

  const response = await fetch(`http://localhost:5000/api/admin${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...init.headers
    }
  });
  const result = await response.json() as ApiResponse<T>;
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Không thể hoàn tất yêu cầu.');
  }
  return result;
}

export default function AdminUsersPage() {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [form, setForm] = useState<UserForm>(initialForm);
  const [saving, setSaving] = useState(false);
  const [actionUserId, setActionUserId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const currentUserIdSnapshot = useSyncExternalStore(subscribeToUser, getCurrentUserId, () => '');
  const currentUserId = currentUserIdSnapshot ? Number(currentUserIdSnapshot) : null;

  useEffect(() => {
    let ignoreResult = false;
    adminRequest<UserList>('/users')
      .then((result) => {
        if (ignoreResult) return;
        setUsers(result.data.users);
        setRoles(result.data.roles);
        setLoading(false);
      })
      .catch((loadError: unknown) => {
        if (ignoreResult) return;
        const message = loadError instanceof Error ? loadError.message : 'Không thể tải danh sách người dùng.';
        setError(message);
        setLoading(false);
        if (message.includes('đăng nhập lại')) router.replace('/login');
      });
    return () => {
      ignoreResult = true;
    };
  }, [refreshKey, router]);

  const filteredUsers = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return users.filter((user) => {
      const matchesSearch = !normalizedSearch || [
        user.fullName,
        user.email,
        isStudentRoleName(user.role.name) ? user.studentId || '' : '',
        user.role.name
      ].some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
      const matchesRole = roleFilter === 'all' || String(user.role.id) === roleFilter;
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'active' ? user.isActive : !user.isActive);
      return matchesSearch && matchesRole && matchesStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const activeCount = users.filter((user) => user.isActive).length;
  const adminCount = users.filter((user) => adminRole(user.role.name)).length;

  function adminRole(roleName: string) {
    return ['admin', 'quan tri vien'].includes(normalizeRole(roleName));
  }

  function openCreateModal() {
    setEditingUser(null);
    setForm({ ...initialForm, roleId: roles[0] ? String(roles[0].id) : '' });
    setError('');
    setModalOpen(true);
  }

  function openEditModal(user: AdminUser) {
    setEditingUser(user);
    setForm({
      fullName: user.fullName,
      email: user.email,
      studentId: user.studentId || '',
      roleId: String(user.role.id),
      password: ''
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const body = {
        fullName: form.fullName,
        email: form.email,
        roleId: Number(form.roleId),
        ...(isStudentRole ? { studentId: form.studentId } : {}),
        ...(editingUser ? {} : { password: form.password })
      };
      const result = await adminRequest<AdminUser>(
        editingUser ? `/users/${editingUser.id}` : '/users',
        {
          method: editingUser ? 'PUT' : 'POST',
          body: JSON.stringify(body)
        }
      );
      setNotice(result.message || (editingUser ? 'Đã cập nhật người dùng.' : 'Đã thêm người dùng.'));
      setModalOpen(false);
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu người dùng.');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(user: AdminUser) {
    const action = user.isActive ? 'khóa' : 'mở khóa';
    if (!window.confirm(`Bạn có chắc muốn ${action} tài khoản "${user.fullName}" không?`)) return;

    setActionUserId(user.id);
    setError('');
    try {
      const result = await adminRequest<{ id: number; isActive: boolean }>(`/users/${user.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !user.isActive })
      });
      setNotice(result.message || `Đã ${action} tài khoản.`);
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : 'Không thể thay đổi trạng thái tài khoản.');
    } finally {
      setActionUserId(null);
    }
  }

  async function deleteUser(user: AdminUser) {
    if (!window.confirm(`Xóa tài khoản "${user.fullName}"? Thao tác này không thể hoàn tác.`)) return;

    setActionUserId(user.id);
    setError('');
    try {
      const result = await adminRequest<null>(`/users/${user.id}`, { method: 'DELETE' });
      setNotice(result.message || 'Đã xóa người dùng.');
      setLoading(true);
      setRefreshKey((key) => key + 1);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Không thể xóa người dùng.');
    } finally {
      setActionUserId(null);
    }
  }

  const selectedRole = roles.find((role) => String(role.id) === form.roleId);
  const isStudentRole = selectedRole ? isStudentRoleName(selectedRole.name) : false;

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-6 pb-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-medium text-[var(--color-ink)]">Quản lý người dùng</h1>
          <p className="mt-1 text-sm text-[var(--color-secondary)]">Quản lý tài khoản, trạng thái và phân quyền trong hệ thống.</p>
        </div>
        <button type="button" onClick={openCreateModal} className={primaryButton}>
          <Plus size={18} strokeWidth={1.5} />
          Thêm người dùng
        </button>
      </div>

      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {notice}
          <button type="button" onClick={() => setNotice('')} aria-label="Đóng thông báo" className="rounded-[var(--radius-control)] p-1 text-emerald-800 transition-colors hover:bg-emerald-100">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
          <button type="button" onClick={() => setError('')} aria-label="Đóng thông báo lỗi" className="rounded-[var(--radius-control)] p-1 text-red-700 transition-colors hover:bg-red-100">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      )}

      <section aria-label="Tổng quan người dùng" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className={`${cardClass} flex items-center gap-4`}>
          <Users size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{users.length}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Tổng người dùng</p>
          </div>
        </div>
        <div className={`${cardClass} flex items-center gap-4`}>
          <GraduationCap size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{activeCount}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Tài khoản hoạt động</p>
          </div>
        </div>
        <div className={`${cardClass} flex items-center gap-4`}>
          <ShieldCheck size={18} strokeWidth={1.5} className="shrink-0 text-[var(--color-muted)]" />
          <div>
            <p className="text-2xl font-medium text-[var(--color-ink)]">{adminCount}</p>
            <p className="mt-0.5 text-xs text-[var(--color-secondary)]">Tài khoản quản trị</p>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--color-line)] bg-[var(--color-surface)]">
        <div className="flex flex-col gap-3 border-b border-[var(--color-line)] p-4 md:flex-row md:items-center">
          <div className="relative min-w-0 flex-1">
            <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-muted)]" />
            <input
              aria-label="Tìm kiếm người dùng"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Tìm người dùng"
              className="w-full rounded-[var(--radius-control)] border border-[var(--color-line)] bg-[var(--color-surface-hover)] py-2.5 pl-9 pr-3 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-muted)] focus-visible:border-[var(--color-accent-line)]"
            />
          </div>
          <select
            aria-label="Lọc theo vai trò"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
            className={controlClass}
          >
            <option value="all">Tất cả vai trò</option>
            {roles.map((role) => <option key={role.id} value={role.id}>{formatRoleLabel(role.name)}</option>)}
          </select>
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className={controlClass}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang hoạt động</option>
            <option value="inactive">Đã khóa</option>
          </select>
        </div>

        {loading ? (
          <div className="px-6 py-12 text-center text-sm text-[var(--color-secondary)]">Đang tải người dùng...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[var(--color-muted)]">
            {users.length ? 'Không tìm thấy người dùng phù hợp.' : 'Chưa có người dùng nào trong hệ thống.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--color-surface-hover)] text-xs font-medium text-[var(--color-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">Người dùng</th>
                  <th className="px-4 py-3 font-medium">Mã sinh viên</th>
                  <th className="px-4 py-3 font-medium">Vai trò</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th>
                  <th className="px-4 py-3 font-medium">Ngày tạo</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-line)]">
                {filteredUsers.map((user) => (
                  <tr key={user.id} className="transition-colors hover:bg-[var(--color-surface-hover)]">
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[var(--color-ink)]">{user.fullName}</p>
                      <p className="mt-0.5 text-xs text-[var(--color-muted)]">{user.email}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-[var(--color-secondary)]">
                      {isStudentRoleName(user.role.name) ? user.studentId || '—' : '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[var(--radius-control)] border border-[var(--color-line)] px-2 py-1 text-xs text-[var(--color-secondary)]">
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${adminRole(user.role.name) ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-muted)]'}`} />
                        {formatRoleLabel(user.role.name)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-xs ${user.isActive ? 'text-emerald-700' : 'text-[var(--color-muted)]'}`}>
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${user.isActive ? 'bg-emerald-600' : 'bg-[var(--color-muted)]'}`} />
                        {user.isActive ? 'Hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 font-mono text-xs text-[var(--color-muted)]">
                      {new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(new Date(user.createdAt))}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button type="button" onClick={() => openEditModal(user)} title="Chỉnh sửa người dùng" aria-label={`Chỉnh sửa ${user.fullName}`} className={rowAction}>
                          <Pencil size={16} strokeWidth={1.5} />
                        </button>
                        <button type="button" disabled={actionUserId === user.id} onClick={() => void toggleStatus(user)} title={user.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} aria-label={`${user.isActive ? 'Khóa' : 'Mở khóa'} ${user.fullName}`} className={`${rowAction} disabled:cursor-not-allowed`}>
                          {user.isActive ? <LockKeyhole size={16} strokeWidth={1.5} /> : <LockKeyholeOpen size={16} strokeWidth={1.5} />}
                        </button>
                        <button type="button" disabled={actionUserId === user.id || user.id === currentUserId} onClick={() => void deleteUser(user)} title={user.id === currentUserId ? 'Không thể xóa tài khoản đang đăng nhập' : 'Xóa người dùng'} aria-label={`Xóa ${user.fullName}`} className={`${rowAction} hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40`}>
                          <Trash2 size={16} strokeWidth={1.5} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-[var(--color-line)] px-6 py-3 text-xs text-[var(--color-muted)]">
          Hiển thị {filteredUsers.length} / {users.length} người dùng
        </div>
      </section>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/40 p-4" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !saving) setModalOpen(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="user-form-title" className={`${cardClass} my-auto w-full max-w-xl`}>
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="user-form-title" className="text-lg font-medium text-[var(--color-ink)]">{editingUser ? 'Chỉnh sửa người dùng' : 'Thêm người dùng'}</h2>
                <p className="mt-1 text-sm text-[var(--color-secondary)]">{editingUser ? 'Cập nhật thông tin và vai trò tài khoản.' : 'Tạo tài khoản mới trong hệ thống.'}</p>
              </div>
              <button type="button" disabled={saving} onClick={() => setModalOpen(false)} aria-label="Đóng biểu mẫu" className="rounded-[var(--radius-control)] p-2 text-[var(--color-muted)] transition-colors hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-ink)]">
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col gap-4">
              <Input label="Họ và tên" value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} maxLength={100} required />
              <Input label="Email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} maxLength={150} required />
              {isStudentRole && (
                <Input
                  label="Mã sinh viên"
                  value={form.studentId}
                  onChange={(event) => setForm({ ...form, studentId: event.target.value })}
                  maxLength={50}
                  required
                />
              )}
              <label className="flex flex-col gap-1.5 text-sm font-medium text-[var(--color-secondary)]">
                Vai trò
                <select required value={form.roleId} onChange={(event) => setForm({ ...form, roleId: event.target.value })} className={modalControlClass}>
                  <option value="" disabled>Chọn vai trò</option>
                  {roles.map((role) => <option key={role.id} value={role.id}>{formatRoleLabel(role.name)}</option>)}
                </select>
              </label>
              {!editingUser && (
                <Input label="Mật khẩu ban đầu" type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} minLength={6} required />
              )}
              {error && <p role="alert" className="rounded-[var(--radius-control)] bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <div className="mt-2 flex justify-end gap-3">
                <button type="button" disabled={saving} onClick={() => setModalOpen(false)} className={secondaryButton}>
                  Hủy
                </button>
                <button type="submit" disabled={saving || roles.length === 0} className={primaryButton}>
                  {saving ? 'Đang lưu...' : editingUser ? 'Lưu thay đổi' : 'Tạo tài khoản'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
