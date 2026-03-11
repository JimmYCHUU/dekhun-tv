'use client';

import { useState } from 'react';
import Link from 'next/link';
import useSWR from 'swr';
import { api } from '@/lib/api';
import type { Article, ArticleStatus, ApiResponse } from '@/lib/types';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

const STATUS_TABS: { label: string; value: ArticleStatus | 'ALL' }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'Published', value: 'PUBLISHED' },
  { label: 'Draft', value: 'DRAFT' },
  { label: 'Pending', value: 'PENDING' },
  { label: 'Scheduled', value: 'SCHEDULED' },
  { label: 'Archived', value: 'ARCHIVED' },
];

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    DRAFT: 'bg-gray-50 text-gray-600 border-gray-200',
    PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
    SCHEDULED: 'bg-blue-50 text-blue-700 border-blue-200',
    ARCHIVED: 'bg-red-50 text-red-600 border-red-200',
  };
  return (
    <span
      className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${map[status] || 'bg-gray-50 text-gray-500 border-gray-200'}`}
    >
      {status}
    </span>
  );
}

export default function ArticlesListPage() {
  const [activeTab, setActiveTab] = useState<ArticleStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const queryParams = new URLSearchParams({
    page: String(page),
    limit: '20',
    sort: 'createdAt',
    order: 'desc',
  });
  if (activeTab !== 'ALL') {
    queryParams.set('status', activeTab);
  }

  const { data, isLoading, mutate } = useSWR<ApiResponse<Article[]>>(
    `/admin/articles?${queryParams}`,
    fetcher,
  );

  const articles = data?.data ?? [];
  const meta = data?.meta;

  const allSelected = articles.length > 0 && articles.every((a) => selected.has(a.id));

  function toggleSelectAll() {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(articles.map((a) => a.id)));
    }
  }

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDelete(id: string) {
    if (!confirm('Are you sure you want to delete this article?')) return;
    try {
      await api.delete(`/admin/articles/${id}`);
      setSelected((prev) => { const next = new Set(prev); next.delete(id); return next; });
      mutate();
    } catch {
      alert('Failed to delete article');
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) return;
    if (!confirm(`Are you sure you want to delete ${selected.size} article(s)? This cannot be undone.`)) return;
    setBulkDeleting(true);
    try {
      await Promise.all(Array.from(selected).map((id) => api.delete(`/admin/articles/${id}`)));
      setSelected(new Set());
      mutate();
    } catch {
      alert('Some articles failed to delete. Please try again.');
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1108]">Articles</h1>
          <p className="text-sm text-[#6B4A28] mt-1">
            {meta?.total ?? 0} total articles
          </p>
        </div>
        <Link
          href="/admin/articles/new"
          className="px-5 py-2.5 bg-[#D56001] hover:bg-[#A84A01] text-white text-sm font-semibold rounded-lg transition"
        >
          + New Article
        </Link>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 mb-6 bg-white border border-[#F5ECE0] rounded-lg p-1 overflow-x-auto">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            onClick={() => {
              setActiveTab(tab.value);
              setPage(1);
            }}
            className={`px-4 py-2 text-sm font-medium rounded-md whitespace-nowrap transition-colors ${
              activeTab === tab.value
                ? 'bg-[#D56001] text-white'
                : 'text-[#6B4A28] hover:text-[#1A1108] hover:bg-[#F5ECE0]/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="flex items-center gap-4 mb-4 px-4 py-3 bg-red-50 border border-red-200 rounded-lg">
          <span className="text-sm font-medium text-red-800">
            {selected.size} article{selected.size > 1 ? 's' : ''} selected
          </span>
          <button
            onClick={handleBulkDelete}
            disabled={bulkDeleting}
            className="px-4 py-1.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg transition"
          >
            {bulkDeleting ? 'Deleting…' : `Delete Selected (${selected.size})`}
          </button>
          <button
            onClick={() => setSelected(new Set())}
            className="px-4 py-1.5 text-sm font-medium text-red-700 hover:text-red-900 transition"
          >
            Clear Selection
          </button>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-[#F5ECE0] overflow-hidden">
        {isLoading ? (
          <div className="p-12 text-center text-[#6B4A28]/60">
            Loading articles…
          </div>
        ) : articles.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-[#6B4A28]/60 mb-4">
              No articles found with the current filter.
            </p>
            <Link
              href="/admin/articles/new"
              className="text-[#D56001] hover:text-[#A84A01] font-medium text-sm transition"
            >
              Create your first article →
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[#6B4A28] bg-[#FDFAF6]">
                  <th className="px-3 py-3 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                      className="w-4 h-4 rounded border-gray-300 text-[#D56001] focus:ring-[#D56001] cursor-pointer"
                    />
                  </th>
                  <th className="px-5 py-3 font-medium">Title</th>
                  <th className="px-5 py-3 font-medium">Category</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Views</th>
                  <th className="px-5 py-3 font-medium">Date</th>
                  <th className="px-5 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F5ECE0]">
                {articles.map((article) => (
                  <tr
                    key={article.id}
                    className={`hover:bg-[#FDFAF6]/60 transition ${selected.has(article.id) ? 'bg-[#FDE8D0]/30' : ''}`}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={selected.has(article.id)}
                        onChange={() => toggleSelect(article.id)}
                        className="w-4 h-4 rounded border-gray-300 text-[#D56001] focus:ring-[#D56001] cursor-pointer"
                      />
                    </td>
                    <td className="px-5 py-3 max-w-xs">
                      <div className="flex items-center gap-2">
                        {article.isBreaking && (
                          <span className="shrink-0 w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                        )}
                        <Link
                          href={`/admin/articles/${article.id}`}
                          className="text-[#1A1108] hover:text-[#D56001] font-medium transition truncate"
                        >
                          {article.titleBn}
                        </Link>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-[#6B4A28]">
                      {article.category?.nameBn ?? '—'}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={article.status} />
                    </td>
                    <td className="px-5 py-3 text-[#6B4A28] tabular-nums">
                      {article.viewsCount.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-[#6B4A28] whitespace-nowrap">
                      {new Date(article.createdAt).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/admin/articles/${article.id}`}
                          className="px-3 py-1 text-xs font-medium text-[#D56001] bg-[#FDE8D0] rounded hover:bg-[#D56001] hover:text-white transition"
                        >
                          Edit
                        </Link>
                        <button
                          onClick={() => handleDelete(article.id)}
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
          </div>
        )}

        {/* Pagination */}
        {meta && meta.totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-4 border-t border-[#F5ECE0]">
            <p className="text-sm text-[#6B4A28]">
              Page {meta.page} of {meta.totalPages}
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-4 py-1.5 text-sm border border-[#F5ECE0] rounded-lg disabled:opacity-40 hover:border-[#D56001] transition"
              >
                Previous
              </button>
              <button
                onClick={() =>
                  setPage((p) => Math.min(meta.totalPages, p + 1))
                }
                disabled={page >= meta.totalPages}
                className="px-4 py-1.5 text-sm border border-[#F5ECE0] rounded-lg disabled:opacity-40 hover:border-[#D56001] transition"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
