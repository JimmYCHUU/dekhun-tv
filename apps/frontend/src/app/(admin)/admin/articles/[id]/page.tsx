import type { Metadata } from 'next';
import ArticleForm from '@/components/admin/ArticleForm';

/**
 * Edit an existing article.
 *
 * Shares one implementation with /admin/articles/new. The two screens had
 * drifted into separate copies of the same form, which is how the edit page
 * ended up able to mark a story as breaking news but never to un-mark it.
 */

export const metadata: Metadata = {
  title: 'Edit article',
};

export default function EditArticlePage({
  params,
}: {
  params: { id: string };
}) {
  return <ArticleForm mode="edit" articleId={params.id} />;
}
