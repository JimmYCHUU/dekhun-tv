'use client';

import { useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { api } from '@/lib/api';
import type { Category, ApiResponse } from '@/lib/types';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

export default function CategoriesAdminPage() {
  const { data, isLoading, mutate } = useSWR<ApiResponse<Category[]>>(
    '/categories',
    fetcher,
  );
  const categories = data?.data ?? [];

  const [editing, setEditing] = useState<Category | null>(null);
  const [nameBn, setNameBn] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [parentId, setParentId] = useState('');
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setEditing(null);
    setNameBn('');
    setNameEn('');
    setSlug('');
    setParentId('');
  }

  function startEdit(cat: Category) {
    setEditing(cat);
    setNameBn(cat.nameBn);
    setNameEn(cat.nameEn || '');
    setSlug(cat.slug);
    setParentId(cat.parentId || '');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        nameBn,
        nameEn: nameEn || undefined,
        slug: slug || undefined,
        parentId: parentId || undefined,
      };
      if (editing) {
        await api.put(`/admin/categories/${editing.id}`, payload);
      } else {
        await api.post('/admin/categories', payload);
      }
      mutate();
      resetForm();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this category?')) return;
    try {
      await api.delete(`/admin/categories/${id}`);
      mutate();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#1A1108]">Categories</h1>
        <p className="text-sm text-[#6B4A28] mt-1">
          Manage article categories
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
          <h2 className="font-semibold text-[#1A1108] mb-4">
            {editing ? 'Edit Category' : 'Add Category'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              required
              value={nameBn}
              onChange={(e) => setNameBn(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001]"
              placeholder="Name (Bengali)"
            />
            <input
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001]"
              placeholder="Name (English)"
            />
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001]"
              placeholder="Slug (auto-generated)"
            />
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001]"
            >
              <option value="">No parent (top-level)</option>
              {categories
                .filter((c) => c.id !== editing?.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameBn}
                  </option>
                ))}
            </select>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 bg-[#D56001] hover:bg-[#A84A01] text-white text-sm font-medium rounded-lg transition disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Update' : 'Add'}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2.5 border border-[#F5ECE0] text-sm text-[#6B4A28] rounded-lg hover:border-[#D56001] transition"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </div>

        {/* List */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-[#F5ECE0] overflow-hidden">
          {isLoading ? (
            <div className="p-12 text-center text-[#6B4A28]/60">
              Loading…
            </div>
          ) : categories.length === 0 ? (
            <div className="p-12 text-center text-[#6B4A28]/60">
              No categories yet
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[#6B4A28] bg-[#FDFAF6]">
                  <th className="px-5 py-3 font-medium">Name (BN)</th>
                  <th className="px-5 py-3 font-medium">Name (EN)</th>
                  <th className="px-5 py-3 font-medium">Slug</th>
                  <th className="px-5 py-3 font-medium text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5ECE0]">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[#FDFAF6]/60 transition">
                    <td className="px-5 py-3 font-medium text-[#1A1108]">
                      {cat.parentId && (
                        <span className="text-[#6B4A28]/40 mr-1">└</span>
                      )}
                      {cat.nameBn}
                    </td>
                    <td className="px-5 py-3 text-[#6B4A28]">
                      {cat.nameEn || '—'}
                    </td>
                    <td className="px-5 py-3">
                      <code className="text-xs bg-[#F5ECE0] px-2 py-0.5 rounded">
                        {cat.slug}
                      </code>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => startEdit(cat)}
                          className="px-3 py-1 text-xs font-medium text-[#D56001] bg-[#FDE8D0] rounded hover:bg-[#D56001] hover:text-white transition"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDelete(cat.id)}
                          className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-600 hover:text-white transition"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
