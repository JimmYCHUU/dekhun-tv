'use client';

import { useMemo, useState, type FormEvent } from 'react';
import useSWR from 'swr';
import Dialog from '@/components/admin/Dialog';
import { useToast } from '@/components/admin/Toast';
import { api } from '@/lib/api';
import type { ApiResponse, Category } from '@/lib/types';

/**
 * Category management.
 *
 * Three defects this screen carried, in descending order of how much damage
 * they did:
 *
 *  1. The parent `<select>` excluded only the category being edited, so any
 *     descendant could be picked as its own ancestor. The backend now rejects
 *     the cycle, but a 400 that reads "Failed to save" teaches nobody anything
 *     — the offending options are removed from the list *and* the server's
 *     reason is surfaced verbatim if one slips through.
 *  2. `GET /categories` returns only roots, with their children nested. The old
 *     flat table rendered that array as a single level and faked hierarchy with
 *     a "└" glyph on rows that could never appear, so sub-categories were
 *     simply invisible in the CMS.
 *  3. The slug was an unlabelled placeholder-only box with no validation, while
 *     being the public URL of an entire section.
 */

/** `^[a-z0-9]+(?:-[a-z0-9]+)*$` — the exact pattern the API's DTO enforces. */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const FIELD =
  'w-full rounded-sm border border-line bg-surface-sunken px-3 py-2 text-body-sm text-content placeholder:text-content-muted transition-colors duration-fast ease-out focus:border-line-accent';

/**
 * The shape `GET /categories` actually returns: roots only, each with its
 * children nested and an article count. `lib/types.ts` models neither.
 */
interface CategoryNode extends Category {
  children?: CategoryNode[];
  _count?: { articles: number };
}

interface Row {
  node: CategoryNode;
  depth: number;
}

async function fetcher<T>(url: string) {
  return api.get<T>(url);
}

/** Depth-first walk, preserving the server's ordering. */
function flatten(nodes: CategoryNode[], depth = 0): Row[] {
  return nodes.flatMap((node) => [
    { node, depth },
    ...flatten(node.children ?? [], depth + 1),
  ]);
}

/** Every id at or below `node` — the set that cannot become its parent. */
function subtreeIds(node: CategoryNode): string[] {
  return [node.id, ...(node.children ?? []).flatMap(subtreeIds)];
}

function message(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function CategoriesAdminPage() {
  const toast = useToast();
  const { data, isLoading, error, mutate } = useSWR<ApiResponse<CategoryNode[]>>(
    '/categories',
    fetcher,
  );

  const tree = useMemo(() => data?.data ?? [], [data]);
  const rows = useMemo(() => flatten(tree), [tree]);

  const [editing, setEditing] = useState<CategoryNode | null>(null);
  const [nameBn, setNameBn] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [parentId, setParentId] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<CategoryNode | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Options exclude the whole subtree, not just the node itself: assigning a
  // child as the parent is the cycle the backend now refuses.
  const parentOptions = useMemo(() => {
    if (!editing) return rows;
    const blocked = new Set(subtreeIds(editing));
    return rows.filter((row) => !blocked.has(row.node.id));
  }, [rows, editing]);

  const slugInvalid = slug.length > 0 && !SLUG_PATTERN.test(slug);
  const slugChanged = Boolean(editing) && slug !== editing?.slug;

  function resetForm() {
    setEditing(null);
    setNameBn('');
    setNameEn('');
    setSlug('');
    setParentId('');
  }

  function startEdit(node: CategoryNode) {
    setEditing(node);
    setNameBn(node.nameBn);
    setNameEn(node.nameEn ?? '');
    setSlug(node.slug);
    setParentId(node.parentId ?? '');
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (slugInvalid) return;
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/admin/categories/${editing.id}`, {
          nameBn,
          // Null for the same reason as parentId below — with `undefined` the
          // key never leaves the browser, so emptying the English name looked
          // like it saved and the old value stayed on the English site.
          nameEn: nameEn.trim() || null,
          slug: slug || undefined,
          // Explicit null, not undefined: JSON.stringify drops undefined keys,
          // so omitting it would leave the old parent in place and there would
          // be no way to promote a sub-category back to the top level.
          parentId: parentId || null,
        });
        toast.success(`“${nameBn}” updated`);
      } else {
        await api.post('/admin/categories', {
          nameBn,
          nameEn: nameEn || undefined,
          slug: slug || undefined,
          parentId: parentId || undefined,
        });
        toast.success(`“${nameBn}” added`);
      }
      await mutate();
      resetForm();
    } catch (err) {
      // The server's message is the useful part here — it distinguishes a
      // duplicate slug from a parent cycle from a validation failure.
      toast.error('Could not save this category', {
        description: message(err, 'The server rejected the change.'),
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.delete(`/admin/categories/${pendingDelete.id}`);
      toast.success(`“${pendingDelete.nameBn}” deleted`);
      if (editing?.id === pendingDelete.id) resetForm();
      setPendingDelete(null);
      await mutate();
    } catch (err) {
      toast.error('Could not delete this category', {
        description: message(err, 'The server refused the deletion.'),
      });
    } finally {
      setDeleting(false);
    }
  }

  // `_count` is present on roots only — `GET /categories` does not include it on
  // nested children — so an unknown count must not be reported as "no articles".
  const articleCount = pendingDelete?._count?.articles;
  const childCount = pendingDelete?.children?.length ?? 0;

  function deleteDescription(): string {
    if (articleCount && articleCount > 0) {
      return `${articleCount} ${articleCount === 1 ? 'article is' : 'articles are'} filed under this category. The server will refuse the deletion until they are moved elsewhere.`;
    }
    if (childCount > 0) {
      return `Its ${childCount} sub-${childCount === 1 ? 'category' : 'categories'} will be promoted to the top level. This cannot be undone.`;
    }
    const url = `/${pendingDelete?.slug ?? ''} will stop resolving on the public site.`;
    return articleCount === undefined
      ? `The server will refuse this if any article is still filed here. Otherwise it cannot be undone, and ${url}`
      : `This cannot be undone, and ${url}`;
  }

  return (
    <>
      <header className="mb-6">
        <h1 className="text-head-md font-bold text-content">Categories</h1>
        <p className="mt-1 text-body-sm text-content-secondary">
          Sections of the site. A category&rsquo;s slug is its public URL.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* ── Form ──────────────────────────────────────────────────────── */}
        <section
          aria-labelledby="category-form-heading"
          className="rounded-lg border border-line bg-surface-raised p-5 lg:sticky lg:top-6 lg:self-start"
        >
          <h2
            id="category-form-heading"
            className="mb-4 text-head-xs font-semibold text-content"
          >
            {editing ? `Edit “${editing.nameBn}”` : 'Add a category'}
          </h2>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="category-name-bn"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Name (Bengali)
              </label>
              <input
                id="category-name-bn"
                required
                value={nameBn}
                onChange={(event) => setNameBn(event.target.value)}
                // The only field on this screen carrying Bengali content, so
                // the only one that gets the Bengali stack.
                className={`${FIELD} font-bn-sans`}
                lang="bn"
              />
            </div>

            <div>
              <label
                htmlFor="category-name-en"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Name (English)
              </label>
              <input
                id="category-name-en"
                value={nameEn}
                onChange={(event) => setNameEn(event.target.value)}
                className={FIELD}
              />
              <p className="mt-1 text-meta text-content-muted">
                Shown on the English site. Optional.
              </p>
            </div>

            <div>
              <label
                htmlFor="category-slug"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Slug
              </label>
              <input
                id="category-slug"
                value={slug}
                onChange={(event) =>
                  setSlug(event.target.value.trim().toLowerCase())
                }
                placeholder={editing ? undefined : 'Generated from the name'}
                className={`${FIELD} font-mono ${
                  slugInvalid ? 'border-live' : ''
                }`}
                aria-invalid={slugInvalid}
                aria-describedby="category-slug-help"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <p id="category-slug-help" className="mt-1 text-meta">
                {slugInvalid ? (
                  <span className="text-live">
                    Lowercase letters, numbers and single hyphens only — e.g.
                    <code className="ml-1 font-mono">local-politics</code>
                  </span>
                ) : slugChanged ? (
                  // The one warning that matters: this is a live URL change.
                  <span className="text-warn">
                    Changing the slug changes the public URL. Existing links to
                    /{editing?.slug} will stop working.
                  </span>
                ) : (
                  <span className="text-content-muted">
                    Appears in the URL: dekhun.tv/{slug || 'slug'}
                  </span>
                )}
              </p>
            </div>

            <div>
              <label
                htmlFor="category-parent"
                className="mb-1.5 block text-label-sm font-semibold uppercase text-content-secondary"
              >
                Parent category
              </label>
              <select
                id="category-parent"
                value={parentId}
                onChange={(event) => setParentId(event.target.value)}
                className={FIELD}
              >
                <option value="">None — top level</option>
                {parentOptions.map(({ node, depth }) => (
                  <option key={node.id} value={node.id}>
                    {'  '.repeat(depth)}
                    {depth > 0 ? '└ ' : ''}
                    {node.nameBn}
                  </option>
                ))}
              </select>
              {editing && (
                <p className="mt-1 text-meta text-content-muted">
                  Sub-categories of this one are omitted — a category cannot sit
                  under its own descendant.
                </p>
              )}
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="submit"
                disabled={saving || slugInvalid}
                className="pressable h-10 flex-1 rounded-sm bg-accent text-body-sm font-semibold text-accent-contrast transition-colors duration-fast ease-out hover:bg-accent-hover disabled:opacity-50"
              >
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Add category'}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={resetForm}
                  disabled={saving}
                  className="pressable h-10 rounded-sm border border-line px-4 text-body-sm font-medium text-content transition-colors duration-fast ease-out hover:bg-surface-sunken disabled:opacity-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* ── Tree ──────────────────────────────────────────────────────── */}
        <section
          aria-labelledby="category-tree-heading"
          className="overflow-hidden rounded-lg border border-line bg-surface-raised lg:col-span-2"
        >
          <h2 id="category-tree-heading" className="sr-only">
            All categories
          </h2>

          {isLoading ? (
            <p className="p-12 text-center text-body-sm text-content-muted">
              Loading categories…
            </p>
          ) : error ? (
            <div className="p-12 text-center">
              <p className="text-body-sm text-content">
                Could not load categories.
              </p>
              <button
                type="button"
                onClick={() => mutate()}
                className="pressable mt-3 text-body-sm font-semibold text-content-accent underline underline-offset-2"
              >
                Try again
              </button>
            </div>
          ) : rows.length === 0 ? (
            <p className="p-12 text-center text-body-sm text-content-muted">
              No categories yet. Add the first one on the left.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map(({ node, depth }) => (
                <li
                  key={node.id}
                  className="flex flex-col gap-2 p-4 transition-colors duration-fast ease-out hover:bg-surface-sunken sm:flex-row sm:items-center sm:gap-4"
                  // Real indentation rather than a glyph, capped so a deep
                  // branch cannot squeeze the name to nothing at 375px.
                  style={{ paddingInlineStart: `${1 + Math.min(depth, 4) * 1.25}rem` }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                      <span
                        lang="bn"
                        className="font-bn-sans text-body-sm font-semibold text-content"
                      >
                        {node.nameBn}
                      </span>
                      {node.nameEn && (
                        <span className="text-meta text-content-secondary">
                          {node.nameEn}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-meta text-content-muted">
                      <code className="rounded-xs bg-surface-sunken px-1.5 py-0.5 font-mono">
                        /{node.slug}
                      </code>
                      {node._count && (
                        <span data-numeric>
                          {node._count.articles}{' '}
                          {node._count.articles === 1 ? 'article' : 'articles'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => startEdit(node)}
                      className="pressable h-8 rounded-sm border border-line px-3 text-meta font-semibold text-content transition-colors duration-fast ease-out hover:border-line-strong hover:bg-surface"
                    >
                      Edit
                      <span className="sr-only"> {node.nameBn}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(node)}
                      className="pressable h-8 rounded-sm border border-line px-3 text-meta font-semibold text-live transition-colors duration-fast ease-out hover:border-live hover:bg-live hover:text-live-contrast"
                    >
                      Delete
                      <span className="sr-only"> {node.nameBn}</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Deleting a category is not recoverable from the UI, so it is one of the
          few actions that earns a modal rather than an Undo toast. */}
      <Dialog
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={`Delete “${pendingDelete?.nameBn ?? ''}”?`}
        description={deleteDescription()}
        confirmLabel="Delete category"
        destructive
        busy={deleting}
        onConfirm={handleDelete}
      />
    </>
  );
}
