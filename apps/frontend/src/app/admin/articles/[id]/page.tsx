'use client';

import { useState, useEffect, type FormEvent } from 'react';
import { useRouter, useParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';
import ImageUpload from '@/components/admin/ImageUpload';
import type { Article, Category, Tag } from '@/lib/types';
import type { JSONContent } from '@tiptap/react';

const RichTextEditor = dynamic(
  () => import('@/components/admin/RichTextEditor'),
  { ssr: false, loading: () => <div className="h-80 bg-[#FDFAF6] rounded-xl animate-pulse" /> },
);

export default function EditArticlePage() {
  const router = useRouter();
  const params = useParams();
  const articleId = params.id as string;

  const [loading, setLoading] = useState(true);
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
  const [status, setStatus] = useState('DRAFT');
  const [activeBodyTab, setActiveBodyTab] = useState<'bn' | 'en'>('bn');

  // Options from server
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);

  useEffect(() => {
    async function loadData() {
      try {
        const [articleRes, catRes, tagRes] = await Promise.all([
          api.get<Article>(`/admin/articles/${articleId}`),
          api.get<Category[]>('/categories'),
          api.get<Tag[]>('/admin/tags'),
        ]);

        const article = articleRes.data;
        setTitleBn(article.titleBn);
        setTitleEn(article.titleEn ?? '');
        setSubHeadline(article.subHeadline ?? '');
        setCategoryId(article.categoryId);
        setTagIds(article.articleTags?.map((at: { tagId: string }) => at.tagId) ?? []);
        setBodyBn(article.bodyBn as JSONContent | null);
        setBodyEn(article.bodyEn as JSONContent | null);
        setFeaturedImageUrl(article.featuredImageUrl ?? '');
        setSeoTitle(article.seoTitle ?? '');
        setSeoDescription(article.seoDescription ?? '');
        setStatus(article.status);

        setCategories(catRes.data);
        setTags(tagRes.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load article');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [articleId]);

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
      await api.put(`/admin/articles/${articleId}`, {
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
      });
      router.push('/admin/articles');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update article');
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(newStatus: string) {
    try {
      await api.patch(`/admin/articles/${articleId}/status`, { status: newStatus });
      setStatus(newStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  }

  async function handleToggleBreaking(isBreaking: boolean) {
    try {
      await api.patch(`/admin/articles/${articleId}/breaking`, { isBreaking });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle breaking');
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 border-4 border-[#D56001] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1108]">Edit Article</h1>
          <p className="text-sm text-[#6B4A28] mt-1">
            Status: <span className="font-semibold">{status}</span>
          </p>
        </div>
        <div className="flex gap-2">
          {status === 'DRAFT' && (
            <button
              onClick={() => handleStatusChange('PENDING')}
              className="px-4 py-2 text-sm font-medium bg-amber-100 text-amber-800 rounded-lg hover:bg-amber-200 transition"
            >
              Submit for Review
            </button>
          )}
          {(status === 'DRAFT' || status === 'PENDING') && (
            <button
              onClick={() => handleStatusChange('PUBLISHED')}
              className="px-4 py-2 text-sm font-medium bg-emerald-100 text-emerald-800 rounded-lg hover:bg-emerald-200 transition"
            >
              Publish Now
            </button>
          )}
          {status === 'PUBLISHED' && (
            <>
              <button
                onClick={() => handleToggleBreaking(true)}
                className="px-4 py-2 text-sm font-medium bg-red-100 text-red-700 rounded-lg hover:bg-red-200 transition"
              >
                🔴 Mark Breaking
              </button>
              <button
                onClick={() => handleStatusChange('ARCHIVED')}
                className="px-4 py-2 text-sm font-medium bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition"
              >
                Archive
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main content — 2/3 */}
          <div className="lg:col-span-2 space-y-6">
            {/* Bengali title */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                শিরোনাম (Bengali Title) *
              </label>
              <input
                type="text"
                required
                value={titleBn}
                onChange={(e) => setTitleBn(e.target.value)}
                className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] font-bn-sans text-lg focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent"
                placeholder="বাংলায় শিরোনাম লিখুন..."
              />
            </div>

            {/* English title */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                Headline (English Title)
              </label>
              <input
                type="text"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent"
                placeholder="English headline (optional)"
              />
            </div>

            {/* Sub-headline */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                Sub-headline
              </label>
              <textarea
                value={subHeadline}
                onChange={(e) => setSubHeadline(e.target.value)}
                rows={2}
                className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent resize-none"
                placeholder="Short summary line..."
              />
            </div>

            {/* Body tabs */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <div className="flex gap-2 mb-4">
                <button
                  type="button"
                  onClick={() => setActiveBodyTab('bn')}
                  className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                    activeBodyTab === 'bn'
                      ? 'bg-[#D56001] text-white'
                      : 'bg-[#F5ECE0] text-[#6B4A28] hover:bg-[#FDE8D0]'
                  }`}
                >
                  বাংলা Body
                </button>
                <button
                  type="button"
                  onClick={() => setActiveBodyTab('en')}
                  className={`px-4 py-2 text-sm font-medium rounded-lg transition ${
                    activeBodyTab === 'en'
                      ? 'bg-[#D56001] text-white'
                      : 'bg-[#F5ECE0] text-[#6B4A28] hover:bg-[#FDE8D0]'
                  }`}
                >
                  English Body
                </button>
              </div>

              <div className={activeBodyTab === 'bn' ? '' : 'hidden'}>
                <RichTextEditor
                  content={bodyBn ?? undefined}
                  onChange={(json: JSONContent) => setBodyBn(json)}
                  placeholder="বাংলায় আর্টিকেল লিখুন..."
                />
              </div>
              <div className={activeBodyTab === 'en' ? '' : 'hidden'}>
                <RichTextEditor
                  content={bodyEn ?? undefined}
                  onChange={(json: JSONContent) => setBodyEn(json)}
                  placeholder="Write article body in English..."
                />
              </div>
            </div>
          </div>

          {/* Sidebar — 1/3 */}
          <div className="space-y-6">
            {/* Category */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                Category *
              </label>
              <select
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-4 py-2.5 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001]"
              >
                <option value="">Select a category</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.nameBn} ({cat.nameEn})
                  </option>
                ))}
              </select>
            </div>

            {/* Tags */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                Tags
              </label>
              <div className="flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={`px-3 py-1 text-xs font-medium rounded-full border transition ${
                      tagIds.includes(tag.id)
                        ? 'bg-[#D56001] text-white border-[#D56001]'
                        : 'bg-white text-[#6B4A28] border-[#F5ECE0] hover:border-[#D56001]'
                    }`}
                  >
                    {tag.nameBn}
                  </button>
                ))}
                {tags.length === 0 && (
                  <p className="text-xs text-[#6B4A28]/60">No tags available</p>
                )}
              </div>
            </div>

            {/* Featured Image */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <label className="block text-sm font-medium text-[#3D2A10] mb-2">
                Featured Image
              </label>
              <ImageUpload
                value={featuredImageUrl}
                onChange={setFeaturedImageUrl}
              />
            </div>

            {/* SEO */}
            <div className="bg-white rounded-xl border border-[#F5ECE0] p-5">
              <h3 className="text-sm font-semibold text-[#3D2A10] mb-3">SEO Settings</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-[#6B4A28] mb-1">Meta Title</label>
                  <input
                    type="text"
                    maxLength={160}
                    value={seoTitle}
                    onChange={(e) => setSeoTitle(e.target.value)}
                    className="w-full px-3 py-2 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001]"
                    placeholder="SEO title"
                  />
                  <span className="text-[10px] text-[#6B4A28]/50">{seoTitle.length}/160</span>
                </div>
                <div>
                  <label className="block text-xs text-[#6B4A28] mb-1">Meta Description</label>
                  <textarea
                    maxLength={320}
                    value={seoDescription}
                    onChange={(e) => setSeoDescription(e.target.value)}
                    rows={3}
                    className="w-full px-3 py-2 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-[#1A1108] text-sm focus:outline-none focus:ring-2 focus:ring-[#D56001] resize-none"
                    placeholder="SEO description"
                  />
                  <span className="text-[10px] text-[#6B4A28]/50">{seoDescription.length}/320</span>
                </div>
              </div>
            </div>

            {/* Save button */}
            <button
              type="submit"
              disabled={saving || !titleBn || !categoryId}
              className="w-full py-3 bg-[#D56001] hover:bg-[#A84A01] text-white font-semibold rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </>
  );
}
