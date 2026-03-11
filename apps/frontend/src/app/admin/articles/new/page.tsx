'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import ImageUpload from '@/components/admin/ImageUpload';
import type { Category, Tag } from '@/lib/types';
import type { JSONContent } from '@tiptap/react';

// Dynamic import — TipTap must be client-only
const RichTextEditor = dynamic(
  () => import('@/components/admin/RichTextEditor'),
  { ssr: false, loading: () => <div className="h-80 bg-[#FDFAF6] rounded-xl animate-pulse" /> },
);

export default function NewArticlePage() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Form state
  const [titleBn, setTitleBn] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [subHeadline, setSubHeadline] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [bodyBn, setBodyBn] = useState<JSONContent | null>(null);
  const [bodyEn, setBodyEn] = useState<JSONContent | null>(null);
  const [featuredImageUrl, setFeaturedImageUrl] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [isBreaking, setIsBreaking] = useState(false);
  const [activeBodyTab, setActiveBodyTab] = useState<'bn' | 'en'>('bn');

  // Options from server
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    api
      .get<Category[]>('/categories')
      .then((res) => setCategories(res.data))
      .catch(() => {});
    api
      .get<Tag[]>('/admin/tags')
      .then((res) => setTags(res.data))
      .catch(() => {});
  }, []);

  function toggleTag(id: string) {
    setTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id],
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);

    try {
      const payload = {
        titleBn,
        titleEn: titleEn || undefined,
        subHeadline: subHeadline || undefined,
        categoryId,
        tagIds,
        bodyBn: bodyBn ?? undefined,
        bodyEn: bodyEn ?? undefined,
        featuredImageUrl: featuredImageUrl || undefined,
        seoTitle: seoTitle || undefined,
        seoDescription: seoDescription || undefined,
      };

      await api.post('/admin/articles', payload);
      router.push('/admin/articles');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save article');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-[#1A1108]">New Article</h1>
        <p className="text-sm text-[#6B4A28] mt-1">
          Create a new article for Dekhun TV
        </p>
      </div>

      {error && (
        <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <form className="space-y-6">
        {/* ── Title section ──────────────────────────── */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5 space-y-4">
          <h2 className="font-semibold text-[#1A1108]">Headlines</h2>

          <div>
            <label className="block text-sm font-medium text-[#3D2A10] mb-1">
              Title (Bengali) <span className="text-red-500">*</span>
            </label>
            <input
              required
              value={titleBn}
              onChange={(e) => setTitleBn(e.target.value)}
              className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent text-lg"
              placeholder="বাংলা শিরোনাম"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3D2A10] mb-1">
              Title (English)
            </label>
            <input
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent"
              placeholder="English headline"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#3D2A10] mb-1">
              Sub-headline
            </label>
            <input
              value={subHeadline}
              onChange={(e) => setSubHeadline(e.target.value)}
              className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent"
              placeholder="Optional sub-headline"
            />
          </div>
        </div>

        {/* ── Rich text body ─────────────────────────── */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-[#1A1108]">Article Body</h2>
            <div className="flex gap-1 bg-[#FDFAF6] border border-[#F5ECE0] rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setActiveBodyTab('bn')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition ${
                  activeBodyTab === 'bn'
                    ? 'bg-[#D56001] text-white'
                    : 'text-[#6B4A28]'
                }`}
              >
                বাংলা
              </button>
              <button
                type="button"
                onClick={() => setActiveBodyTab('en')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition ${
                  activeBodyTab === 'en'
                    ? 'bg-[#D56001] text-white'
                    : 'text-[#6B4A28]'
                }`}
              >
                English
              </button>
            </div>
          </div>

          {activeBodyTab === 'bn' && (
            <RichTextEditor
              content={bodyBn ?? undefined}
              onChange={setBodyBn}
              placeholder="বাংলায় লিখুন…"
            />
          )}
          {activeBodyTab === 'en' && (
            <RichTextEditor
              content={bodyEn ?? undefined}
              onChange={setBodyEn}
              placeholder="Write in English…"
            />
          )}
        </div>

        {/* ── Sidebar options ────────────────────────── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Category */}
          <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
            <h2 className="font-semibold text-[#1A1108] mb-3">Category</h2>
            <select
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001]"
            >
              <option value="">Select category</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.nameBn} {cat.nameEn ? `(${cat.nameEn})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Featured image */}
          <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
            <h2 className="font-semibold text-[#1A1108] mb-3">
              Featured Image
            </h2>
            <ImageUpload
              value={featuredImageUrl}
              onChange={setFeaturedImageUrl}
            />
          </div>

          {/* Options */}
          <div className="bg-white rounded-xl border border-[#F5ECE0] p-5 space-y-4">
            <h2 className="font-semibold text-[#1A1108]">Options</h2>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={isBreaking}
                onChange={(e) => setIsBreaking(e.target.checked)}
                className="w-4 h-4 accent-[#D56001]"
              />
              <span className="text-sm text-[#3D2A10]">
                🔴 Breaking News
              </span>
            </label>
          </div>
        </div>

        {/* Tags */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
          <h2 className="font-semibold text-[#1A1108] mb-3">Tags</h2>
          <div className="flex flex-wrap gap-2">
            {tags.length === 0 && (
              <p className="text-sm text-[#6B4A28]/60">No tags available</p>
            )}
            {tags.map((tag) => {
              const selected = tagIds.includes(tag.id);
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => toggleTag(tag.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
                    selected
                      ? 'bg-[#D56001] text-white border-[#D56001]'
                      : 'bg-white text-[#6B4A28] border-[#F5ECE0] hover:border-[#D56001]'
                  }`}
                >
                  {tag.nameBn}
                </button>
              );
            })}
          </div>
        </div>

        {/* SEO */}
        <div className="bg-white rounded-xl border border-[#F5ECE0] p-5 space-y-4">
          <h2 className="font-semibold text-[#1A1108]">SEO</h2>
          <input
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
            className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001]"
            placeholder="SEO Title (auto-generated from headline if empty)"
          />
          <textarea
            value={seoDescription}
            onChange={(e) => setSeoDescription(e.target.value)}
            rows={3}
            className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] resize-none"
            placeholder="SEO Description (max 160 chars)"
          />
        </div>

        {/* Submit buttons */}
        <div className="flex items-center gap-3 sticky bottom-0 bg-[#FDFAF6] py-4 border-t border-[#F5ECE0] -mx-6 px-6 lg:-mx-8 lg:px-8">
          <button
            type="button"
            disabled={saving || !titleBn || !categoryId}
            onClick={(e) =>
              handleSubmit(e as unknown as FormEvent)
            }
            className="px-6 py-2.5 bg-white border border-[#F5ECE0] text-[#1A1108] text-sm font-medium rounded-lg hover:border-[#D56001] transition disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save Draft'}
          </button>
          <button
            type="button"
            disabled={saving || !titleBn || !categoryId}
            onClick={(e) =>
              handleSubmit(e as unknown as FormEvent)
            }
            className="px-6 py-2.5 bg-[#D56001] hover:bg-[#A84A01] text-white text-sm font-semibold rounded-lg transition disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Submit for Review'}
          </button>
          <button
            type="button"
            onClick={() => router.back()}
            className="px-6 py-2.5 text-sm text-[#6B4A28] hover:text-[#1A1108] transition"
          >
            Cancel
          </button>
        </div>
      </form>
    </>
  );
}
