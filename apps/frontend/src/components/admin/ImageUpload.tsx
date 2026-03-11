'use client';

import { useState, useRef, type DragEvent, type ChangeEvent } from 'react';
import Image from 'next/image';
import { api } from '@/lib/api';

interface ImageUploadProps {
  value: string;
  onChange: (url: string) => void;
}

/** Resolves upload paths to full backend URL (handles both relative and absolute) */
function resolveImageUrl(url: string): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  // Relative URL like /uploads/media/2025-07/abc.webp → backend URL
  const base = typeof window !== 'undefined'
    ? (process.env.NEXT_PUBLIC_API_URL?.replace('/api', '') || 'http://localhost:4000')
    : 'http://localhost:4000';
  return `${base}${url}`;
}

export { resolveImageUrl };

export default function ImageUpload({ value, onChange }: ImageUploadProps) {
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function uploadFile(file: File) {
    setError('');

    // Validate client-side
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setError('Only JPEG, PNG, WebP, and GIF files are allowed');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('File too large. Maximum size: 10MB');
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await api.post<{ url: string }>('/admin/media/upload', formData);
      const mediaUrl = res.data?.url || '';
      onChange(mediaUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
    // Reset input so the same file can be re-selected
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
  }

  function handleRemove() {
    onChange('');
  }

  const displayUrl = resolveImageUrl(value);

  return (
    <div className="space-y-3">
      {/* Current image preview */}
      {value && displayUrl && (
        <div className="relative group">
          <div className="relative aspect-video rounded-lg overflow-hidden bg-[#F5ECE0] border border-[#F5ECE0]">
            <Image
              src={displayUrl}
              alt="Featured"
              fill
              className="object-cover"
              unoptimized
            />
          </div>
          <button
            type="button"
            onClick={handleRemove}
            className="absolute top-2 right-2 w-7 h-7 bg-red-600 hover:bg-red-700 text-white rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-opacity"
            title="Remove image"
          >
            ✕
          </button>
        </div>
      )}

      {/* Upload area */}
      {!value && (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition ${
            dragOver
              ? 'border-[#D56001] bg-[#FDE8D0]/30'
              : 'border-[#F5ECE0] hover:border-[#D56001]/50 bg-[#FDFAF6]'
          }`}
        >
          {uploading ? (
            <div className="flex flex-col items-center gap-2">
              <div className="w-8 h-8 border-3 border-[#D56001] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm text-[#6B4A28]">Uploading...</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <svg className="w-8 h-8 text-[#D56001]/60" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.338-2.32 3 3 0 013.438 3.42A3.75 3.75 0 0118 19.5H6.75z" />
              </svg>
              <p className="text-sm text-[#6B4A28]">
                <span className="text-[#D56001] font-medium">Click to upload</span> or drag & drop
              </p>
              <p className="text-xs text-[#6B4A28]/50">JPEG, PNG, WebP, GIF — Max 10MB</p>
            </div>
          )}
        </div>
      )}

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* OR paste URL */}
      <div className="flex items-center gap-2">
        <div className="flex-1 h-px bg-[#F5ECE0]" />
        <span className="text-xs text-[#6B4A28]/50 uppercase">or paste URL</span>
        <div className="flex-1 h-px bg-[#F5ECE0]" />
      </div>

      <input
        type="url"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 border border-[#F5ECE0] rounded-lg bg-[#FDFAF6] text-sm text-[#1A1108] focus:outline-none focus:ring-2 focus:ring-[#D56001] focus:border-transparent"
        placeholder="https://example.com/image.jpg"
      />

      {/* Upload button when image exists (to replace) */}
      {value && (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="w-full py-2 text-sm font-medium text-[#D56001] border border-[#D56001]/30 rounded-lg hover:bg-[#FDE8D0]/30 transition disabled:opacity-50"
        >
          {uploading ? 'Uploading...' : 'Replace Image'}
        </button>
      )}

      {/* Error message */}
      {error && (
        <p className="text-xs text-red-600">{error}</p>
      )}
    </div>
  );
}
