'use client';

import { useState, type FormEvent } from 'react';
import useSWR from 'swr';
import { api } from '@/lib/api';
import type { Tag, ApiResponse } from '@/lib/types';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

export default function TagsAdminPage() {
  const { data, isLoading, mutate } = useSWR<ApiResponse<Tag[]>>(
    '/admin/tags',
    fetcher,
  );
  const tags = data?.data ?? [];

  const [editing, setEditing] = useState<Tag | null>(null);
  const [nameBn, setNameBn] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [saving, setSaving] = useState(false);

  function resetForm() {
    setEditing(null);
    setNameBn('');
    setNameEn('');
    setSlug('');
  }

  function startEdit(tag: Tag) {
    setEditing(tag);
    setNameBn(tag.nameBn);
    setNameEn(tag.nameEn || '');
    setSlug(tag.slug);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        nameBn,
        nameEn: nameEn || undefined,
        slug: slug || undefined,
      };
      if (editing) {
        await api.put(`/admin/tags/${editing.id}`, payload);
      } else {
        await api.post('/admin/tags', payload);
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
    if (!confirm('Delete this tag?')) return;
    try {
      await api.delete(`/admin/tags/${id}`);
      mutate();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete');
    }
  }

  async function handleCleanup() {
    if (!confirm('Remove all unused tags (not assigned to any article)?'))
      return;
    try {
      await api.delete('/admin/tags/unused');
      mutate();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to clean up');
    }
  }

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1108]">Tags</h1>
          <p className="text-sm text-[#6B4A28] mt-1">
            {tags.length} tags total
          </p>
        </div>
        <button
          onClick={handleCleanup}
          className="px-4 py-2 text-xs font-medium border border-[#F5ECE0] text-[#6B4A28] rounded-lg hover:border-red-300 hover:text-red-600 transition"
        >
          🧹 Remove Unused Tags
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
          <h2 className="font-semibold text-[#1A1108] mb-4">
            {editing ? 'Edit Tag' : 'Add Tag'}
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
          ) : tags.length === 0 ? (
            <div className="p-12 text-center text-[#6B4A28]/60">
              No tags yet
            </div>
          ) : (
            <div className="p-5">
              <div className="flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <div
                    key={tag.id}
                    className="group inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FDFAF6] border border-[#F5ECE0] rounded-full text-sm hover:border-[#D56001] transition"
                  >
                    <span className="text-[#1A1108] font-medium">
                      {tag.nameBn}
                    </span>
                    {tag.nameEn && (
                      <span className="text-[#6B4A28]/60 text-xs">
                        ({tag.nameEn})
                      </span>
                    )}
                    <button
                      onClick={() => startEdit(tag)}
                      className="opacity-0 group-hover:opacity-100 text-[#D56001] text-xs transition"
                    >
                      ✎
                    </button>
                    <button
                      onClick={() => handleDelete(tag.id)}
                      className="opacity-0 group-hover:opacity-100 text-red-400 text-xs transition"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
