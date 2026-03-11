'use client';

import { useEffect, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import type { Article, ApiResponse } from '@/lib/types';

/* ── SWR fetcher ────────────────────────────────────────── */
async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

/* ── Stat card ──────────────────────────────────────────── */
function StatCard({
  label,
  value,
  accent,
  icon,
}: {
  label: string;
  value: string | number;
  accent: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-[#F5ECE0] p-5 flex items-start gap-4">
      <div
        className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0"
        style={{ backgroundColor: accent + '18', color: accent }}
      >
        {icon}
      </div>
      <div>
        <p className="text-sm text-[#6B4A28]">{label}</p>
        <p className="text-2xl font-bold text-[#1A1108] mt-0.5">{value}</p>
      </div>
    </div>
  );
}

/* ── Status badge ───────────────────────────────────────── */
function StatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    PUBLISHED: 'bg-emerald-50 text-emerald-700',
    DRAFT: 'bg-gray-100 text-gray-600',
    PENDING: 'bg-amber-50 text-amber-700',
    SCHEDULED: 'bg-blue-50 text-blue-700',
    ARCHIVED: 'bg-red-50 text-red-600',
  };
  return (
    <span
      className={`px-2 py-0.5 rounded text-xs font-medium ${map[status] || 'bg-gray-100 text-gray-500'}`}
    >
      {status}
    </span>
  );
}

/* ── Page ────────────────────────────────────────────────── */
export default function DashboardPage() {
  const { user } = useAuth();
  const [counts, setCounts] = useState({
    articles: 0,
    published: 0,
    drafts: 0,
    breaking: 0,
  });

  // Fetch recent articles
  const { data: recentRes } = useSWR<ApiResponse<Article[]>>(
    '/admin/articles?limit=5&sort=createdAt&order=desc',
    fetcher,
  );

  // Fetch quick stats
  useEffect(() => {
    Promise.all([
      api.get<Article[]>('/admin/articles?status=PUBLISHED&limit=1'),
      api.get<Article[]>('/admin/articles?status=DRAFT&limit=1'),
      api.get<Article[]>('/articles/breaking'),
    ])
      .then(([pubRes, draftRes, breakingRes]) => {
        setCounts({
          articles: (pubRes.meta?.total ?? 0) + (draftRes.meta?.total ?? 0),
          published: pubRes.meta?.total ?? 0,
          drafts: draftRes.meta?.total ?? 0,
          breaking: Array.isArray(breakingRes.data)
            ? breakingRes.data.length
            : 0,
        });
      })
      .catch(() => {
        /* silently ignore — no API yet */
      });
  }, []);

  const recentArticles = recentRes?.data ?? [];

  return (
    <>
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-[#1A1108]">
          Dashboard
        </h1>
        <p className="text-sm text-[#6B4A28] mt-1">
          Welcome back, {user?.name ?? 'Editor'}
        </p>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <StatCard
          label="Total Articles"
          value={counts.articles}
          accent="#D56001"
          icon={
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          }
        />
        <StatCard
          label="Published"
          value={counts.published}
          accent="#059669"
          icon={
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          }
        />
        <StatCard
          label="Drafts"
          value={counts.drafts}
          accent="#6B7280"
          icon={
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          }
        />
        <StatCard
          label="Breaking News"
          value={counts.breaking}
          accent="#DC2626"
          icon={
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          }
        />
      </div>

      {/* Recent articles table */}
      <div className="bg-white rounded-xl border border-[#F5ECE0] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#F5ECE0]">
          <h2 className="font-semibold text-[#1A1108]">Recent Articles</h2>
          <Link
            href="/admin/articles"
            className="text-sm text-[#D56001] hover:text-[#A84A01] font-medium transition"
          >
            View All →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[#6B4A28] bg-[#FDFAF6]">
                <th className="px-5 py-3 font-medium">Title</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium">Author</th>
                <th className="px-5 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F5ECE0]">
              {recentArticles.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="px-5 py-8 text-center text-[#6B4A28]/60"
                  >
                    No articles yet. Create your first article!
                  </td>
                </tr>
              )}
              {recentArticles.map((article) => (
                <tr key={article.id} className="hover:bg-[#FDFAF6]/60 transition">
                  <td className="px-5 py-3">
                    <Link
                      href={`/admin/articles/${article.id}`}
                      className="text-[#1A1108] hover:text-[#D56001] font-medium transition"
                    >
                      {article.titleBn}
                    </Link>
                  </td>
                  <td className="px-5 py-3">
                    <StatusBadge status={article.status} />
                  </td>
                  <td className="px-5 py-3 text-[#6B4A28]">
                    {article.author?.name ?? '—'}
                  </td>
                  <td className="px-5 py-3 text-[#6B4A28]">
                    {new Date(article.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mt-6 flex gap-3">
        <Link
          href="/admin/articles/new"
          className="px-5 py-2.5 bg-[#D56001] hover:bg-[#A84A01] text-white text-sm font-medium rounded-lg transition"
        >
          + New Article
        </Link>
        <Link
          href="/admin/media"
          className="px-5 py-2.5 bg-white border border-[#F5ECE0] hover:border-[#D56001] text-[#1A1108] text-sm font-medium rounded-lg transition"
        >
          Upload Media
        </Link>
      </div>
    </>
  );
}
