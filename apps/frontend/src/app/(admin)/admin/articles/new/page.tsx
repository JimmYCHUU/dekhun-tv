import type { Metadata } from 'next';
import ArticleForm from '@/components/admin/ArticleForm';

/**
 * Compose a new article.
 *
 * A **server component**. The whole screen used to be `'use client'` for no
 * reason beyond living next to the form; the interactive part is now the one
 * thing that ships as client JavaScript.
 */

export const metadata: Metadata = {
  title: 'New article',
};

export default function NewArticlePage() {
  return <ArticleForm mode="create" />;
}
