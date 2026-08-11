'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { User, UserRole, ApiResponse } from '@/lib/types';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

const ROLE_OPTIONS: { value: UserRole; label: string; color: string }[] = [
  { value: 'REPORTER', label: 'Reporter', color: 'bg-blue-100 text-blue-700' },
  { value: 'EDITOR', label: 'Editor', color: 'bg-amber-100 text-amber-700' },
  { value: 'SUPER_ADMIN', label: 'Super Admin', color: 'bg-purple-100 text-purple-700' },
];

export default function UsersAdminPage() {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const queryParams = new URLSearchParams();
  queryParams.set('page', page.toString());
  queryParams.set('limit', '20');
  if (search) queryParams.set('search', search);

  const { data, isLoading, mutate } = useSWR<ApiResponse<User[]>>(
    `/admin/users?${queryParams.toString()}`,
    fetcher,
  );
  const users = data?.data ?? [];
  const meta = data?.meta;

  // Guard: only SUPER_ADMIN should see this page
  if (currentUser?.role !== 'SUPER_ADMIN') {
    return (
      <div className="p-12 text-center">
        <h1 className="text-xl font-bold text-red-600">Access Denied</h1>
        <p className="text-[#6B4A28] mt-2">
          Only Super Admins can manage users.
        </p>
      </div>
    );
  }

  async function handleRoleChange(userId: string, newRole: UserRole) {
    try {
      await api.patch(`/admin/users/${userId}/role`, { role: newRole });
      mutate();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update role');
    }
  }

  async function handleToggleActive(userId: string, currentlyActive: boolean) {
    const action = currentlyActive ? 'deactivate' : 'activate';
    if (!confirm(`Are you sure you want to ${action} this user?`)) return;
    try {
      await api.patch(`/admin/users/${userId}/status`, {
        isActive: !currentlyActive,
      });
      mutate();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1108]">User Management</h1>
          <p className="text-sm text-[#6B4A28] mt-1">
            Manage editorial team accounts
          </p>
        </div>
      </div>

      {/* Search bar */}
      <div className="mb-5">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search by name or email..."
          className="w-full max-w-md px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001] placeholder:text-[#6B4A28]/40"
        />
      </div>

      {/* Users table */}
      <div className="bg-white rounded-xl border border-[#F5ECE0] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#6B4A28]/60">Loading…</div>
        ) : users.length === 0 ? (
          <div className="p-12 text-center text-[#6B4A28]/60">
            No users found
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[#6B4A28] bg-[#FDFAF6]">
                  <th className="px-5 py-3 font-medium">Name</th>
                  <th className="px-5 py-3 font-medium">Email</th>
                  <th className="px-5 py-3 font-medium">Role</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5ECE0]">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  const roleInfo =
                    ROLE_OPTIONS.find((r) => r.value === u.role) ??
                    ROLE_OPTIONS[0];

                  return (
                    <tr
                      key={u.id}
                      className="hover:bg-[#FDFAF6]/60 transition"
                    >
                      {/* Name */}
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-[#D56001]/10 flex items-center justify-center text-xs font-bold text-[#D56001]">
                            {u.name.charAt(0).toUpperCase()}
                          </div>
                          <span className="font-medium text-[#1A1108]">
                            {u.name}
                            {isSelf && (
                              <span className="ml-2 text-[10px] text-[#6B4A28]/50 uppercase">
                                (you)
                              </span>
                            )}
                          </span>
                        </div>
                      </td>

                      {/* Email */}
                      <td className="px-5 py-3 text-[#6B4A28]">{u.email}</td>

                      {/* Role */}
                      <td className="px-5 py-3">
                        {isSelf ? (
                          <span
                            className={`inline-block px-2.5 py-1 text-xs font-medium rounded-full ${roleInfo.color}`}
                          >
                            {roleInfo.label}
                          </span>
                        ) : (
                          <select
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(
                                u.id,
                                e.target.value as UserRole,
                              )
                            }
                            className="px-2 py-1 text-xs border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] focus:outline-none focus:ring-2 focus:ring-[#D56001]"
                          >
                            {ROLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-5 py-3">
                        <span
                          className={`inline-block px-2.5 py-1 text-xs font-medium rounded-full ${
                            u.isActive
                              ? 'bg-green-100 text-green-700'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {u.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-5 py-3 text-right">
                        {!isSelf && (
                          <button
                            onClick={() =>
                              handleToggleActive(u.id, u.isActive ?? true)
                            }
                            className={`px-3 py-1 text-xs font-medium rounded transition ${
                              u.isActive
                                ? 'text-red-600 bg-red-50 hover:bg-red-600 hover:text-white'
                                : 'text-green-600 bg-green-50 hover:bg-green-600 hover:text-white'
                            }`}
                          >
                            {u.isActive ? 'Deactivate' : 'Activate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-6">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="px-4 py-2 text-sm border border-[#F5ECE0] rounded-lg hover:bg-[#FDFAF6] transition disabled:opacity-30"
          >
            ← Previous
          </button>
          <span className="text-sm text-[#6B4A28]">
            Page {page} of {meta.totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
            disabled={page >= meta.totalPages}
            className="px-4 py-2 text-sm border border-[#F5ECE0] rounded-lg hover:bg-[#FDFAF6] transition disabled:opacity-30"
          >
            Next →
          </button>
        </div>
      )}
    </>
  );
}
