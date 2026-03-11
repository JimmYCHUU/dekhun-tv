'use client';

import { useState, useRef, useCallback } from 'react';
import Image from 'next/image';
import useSWR from 'swr';
import { api } from '@/lib/api';
import { resolveImageUrl } from '@/components/admin/ImageUpload';
import type { Media, ApiResponse } from '@/lib/types';

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

export default function MediaLibraryPage() {
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<Media | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data, isLoading, mutate } = useSWR<ApiResponse<Media[]>>(
    '/admin/media',
    fetcher,
  );

  const mediaItems = data?.data ?? [];

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);

      try {
        for (const file of Array.from(files)) {
          const form = new FormData();
          form.append('file', file);
          await api.post('/admin/media/upload', form);
        }
        mutate();
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Upload failed');
      } finally {
        setUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    },
    [mutate],
  );

  async function handleDelete(id: string) {
    if (!confirm('Delete this media file?')) return;
    try {
      await api.delete(`/admin/media/${id}`);
      if (selected?.id === id) setSelected(null);
      mutate();
    } catch {
      alert('Failed to delete media');
    }
  }

  function copyUrl(url: string) {
    navigator.clipboard.writeText(url);
    alert('URL copied to clipboard!');
  }

  function formatSize(bytes: number) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-[#1A1108]">Media Library</h1>
          <p className="text-sm text-[#6B4A28] mt-1">
            {mediaItems.length} files uploaded
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="px-5 py-2.5 bg-[#D56001] hover:bg-[#A84A01] text-white text-sm font-semibold rounded-lg transition disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : '+ Upload Images'}
          </button>
        </div>
      </div>

      {/* Drop zone hint */}
      <div
        className="mb-6 border-2 border-dashed border-[#F5ECE0] rounded-xl p-8 text-center hover:border-[#D56001] transition cursor-pointer"
        onClick={() => fileInputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.currentTarget.classList.add('border-[#D56001]', 'bg-[#FDE8D0]/20');
        }}
        onDragLeave={(e) => {
          e.currentTarget.classList.remove(
            'border-[#D56001]',
            'bg-[#FDE8D0]/20',
          );
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.currentTarget.classList.remove(
            'border-[#D56001]',
            'bg-[#FDE8D0]/20',
          );
          handleUpload(e.dataTransfer.files);
        }}
      >
        <svg
          className="w-10 h-10 mx-auto text-[#D56001]/40 mb-3"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
        <p className="text-sm text-[#6B4A28]">
          Drag & drop images here, or{' '}
          <span className="text-[#D56001] font-medium">click to browse</span>
        </p>
        <p className="text-xs text-[#6B4A28]/50 mt-1">
          JPEG, PNG, WebP, GIF — Max 10 MB
        </p>
      </div>

      <div className="flex gap-6">
        {/* Grid */}
        <div className="flex-1">
          {isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="aspect-square bg-[#F5ECE0] rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : mediaItems.length === 0 ? (
            <div className="text-center py-16 text-[#6B4A28]/60">
              <p>No media files yet. Upload your first image!</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4">
              {mediaItems.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelected(item)}
                  className={`group relative aspect-square rounded-xl overflow-hidden cursor-pointer border-2 transition ${
                    selected?.id === item.id
                      ? 'border-[#D56001] shadow-lg'
                      : 'border-transparent hover:border-[#F5ECE0]'
                  }`}
                >
                  <Image
                    src={resolveImageUrl(item.url)}
                    alt={item.filename}
                    fill
                    className="object-cover"
                    sizes="(max-width: 768px) 50vw, 25vw"
                    unoptimized
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent opacity-0 group-hover:opacity-100 transition">
                    <div className="absolute bottom-0 left-0 right-0 p-3">
                      <p className="text-xs text-white truncate">
                        {item.filename}
                      </p>
                      <p className="text-[10px] text-white/60">
                        {formatSize(item.size)}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Detail panel */}
        {selected && (
          <div className="w-72 shrink-0 bg-white rounded-xl border border-[#F5ECE0] p-5 self-start sticky top-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-[#1A1108] text-sm">Details</h3>
              <button
                onClick={() => setSelected(null)}
                className="text-[#6B4A28]/50 hover:text-[#1A1108] text-lg"
              >
                ×
              </button>
            </div>
            <div className="relative w-full aspect-video rounded-lg overflow-hidden mb-4">
              <Image
                src={resolveImageUrl(selected.url)}
                alt={selected.filename}
                fill
                className="object-cover"
                unoptimized
              />
            </div>
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-[#6B4A28] text-xs">Filename</dt>
                <dd className="text-[#1A1108] font-medium truncate">
                  {selected.filename}
                </dd>
              </div>
              <div>
                <dt className="text-[#6B4A28] text-xs">Size</dt>
                <dd className="text-[#1A1108]">{formatSize(selected.size)}</dd>
              </div>
              <div>
                <dt className="text-[#6B4A28] text-xs">Type</dt>
                <dd className="text-[#1A1108]">{selected.type}</dd>
              </div>
              <div>
                <dt className="text-[#6B4A28] text-xs">Uploaded</dt>
                <dd className="text-[#1A1108]">
                  {new Date(selected.createdAt).toLocaleDateString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </dd>
              </div>
            </dl>
            <div className="mt-4 space-y-2">
              <button
                onClick={() => copyUrl(resolveImageUrl(selected.url))}
                className="w-full px-4 py-2 text-xs font-medium bg-[#FDE8D0] text-[#D56001] rounded-lg hover:bg-[#D56001] hover:text-white transition"
              >
                Copy URL
              </button>
              <button
                onClick={() => handleDelete(selected.id)}
                className="w-full px-4 py-2 text-xs font-medium bg-red-50 text-red-600 rounded-lg hover:bg-red-600 hover:text-white transition"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
