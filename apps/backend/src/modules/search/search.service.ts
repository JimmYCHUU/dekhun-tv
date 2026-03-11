import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MeiliSearch, Index } from 'meilisearch';
import { ArticleStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Shape of an article document in MeiliSearch */
export interface ArticleDocument {
  id: string;
  slug: string;
  titleBn: string;
  titleEn: string | null;
  subHeadline: string | null;
  categoryId: string;
  categorySlug: string;
  categoryNameBn: string;
  authorName: string;
  status: string;
  isBreaking: boolean;
  featuredImageUrl: string | null;
  publishedAt: string | null;
  createdAt: string;
}

const INDEX_NAME = 'articles';

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client: MeiliSearch;
  private index!: Index<ArticleDocument>;

  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const meiliUrl = this.configService.get<string>('MEILI_URL') || 'http://meilisearch:7700';
    const meiliKey = this.configService.get<string>('MEILI_MASTER_KEY') || '';
    this.client = new MeiliSearch({
      host: meiliUrl,
      apiKey: meiliKey || undefined,
    });
  }

  async onModuleInit() {
    try {
      // Create or get the articles index
      await this.client.createIndex(INDEX_NAME, { primaryKey: 'id' });
      this.index = this.client.index<ArticleDocument>(INDEX_NAME);

      // Configure index settings for bilingual search
      await this.index.updateSettings({
        searchableAttributes: [
          'titleBn',
          'titleEn',
          'subHeadline',
          'categoryNameBn',
          'authorName',
        ],
        filterableAttributes: [
          'categoryId',
          'categorySlug',
          'status',
          'isBreaking',
          'publishedAt',
        ],
        sortableAttributes: ['publishedAt', 'createdAt'],
        displayedAttributes: [
          'id',
          'slug',
          'titleBn',
          'titleEn',
          'subHeadline',
          'categorySlug',
          'categoryNameBn',
          'authorName',
          'featuredImageUrl',
          'isBreaking',
          'publishedAt',
        ],
        // Enable typo tolerance (great for Bengali transliteration)
        typoTolerance: {
          enabled: true,
          minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
        },
      });

      this.logger.log('MeiliSearch articles index configured ✓');

      // Seed index on startup if empty
      await this.seedIfEmpty();
    } catch (error) {
      this.logger.warn(
        'MeiliSearch not available — search will be degraded. Error: ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  // ─── INDEX OPERATIONS ───────────────────────────────

  /**
   * Add or update an article in the search index.
   * Called after article publish / update.
   */
  async indexArticle(article: {
    id: string;
    slug: string;
    titleBn: string;
    titleEn: string | null;
    subHeadline: string | null;
    categoryId: string;
    category?: { slug: string; nameBn: string } | null;
    author?: { name: string } | null;
    status: string;
    isBreaking: boolean;
    featuredImageUrl: string | null;
    publishedAt: Date | string | null;
    createdAt: Date | string;
  }) {
    try {
      const doc: ArticleDocument = {
        id: article.id,
        slug: article.slug,
        titleBn: article.titleBn,
        titleEn: article.titleEn,
        subHeadline: article.subHeadline,
        categoryId: article.categoryId,
        categorySlug: article.category?.slug ?? '',
        categoryNameBn: article.category?.nameBn ?? '',
        authorName: article.author?.name ?? '',
        status: article.status,
        isBreaking: article.isBreaking,
        featuredImageUrl: article.featuredImageUrl,
        publishedAt: article.publishedAt
          ? new Date(article.publishedAt).toISOString()
          : null,
        createdAt: new Date(article.createdAt).toISOString(),
      };

      await this.index.addDocuments([doc]);
      this.logger.debug(`Indexed article: ${article.slug}`);
    } catch (error) {
      this.logger.error(`Failed to index article ${article.id}`, error);
    }
  }

  /**
   * Remove an article from the search index.
   */
  async deleteArticle(id: string) {
    try {
      await this.index.deleteDocument(id);
      this.logger.debug(`Removed article from index: ${id}`);
    } catch (error) {
      this.logger.error(`Failed to delete article from index: ${id}`, error);
    }
  }

  // ─── SEARCH ─────────────────────────────────────────

  /**
   * Full-text search with optional filters.
   */
  async search(params: {
    q: string;
    category?: string;
    lang?: 'bn' | 'en';
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;

    // Build MeiliSearch filter array
    const filters: string[] = ['status = PUBLISHED'];

    if (params.category) {
      filters.push(`categorySlug = "${params.category}"`);
    }

    if (params.from) {
      filters.push(`publishedAt >= "${new Date(params.from).toISOString()}"`);
    }
    if (params.to) {
      filters.push(`publishedAt <= "${new Date(params.to).toISOString()}"`);
    }

    try {
      const results = await this.index.search(params.q, {
        filter: filters.join(' AND '),
        sort: ['publishedAt:desc'],
        offset: (page - 1) * limit,
        limit,
        attributesToHighlight: ['titleBn', 'titleEn', 'subHeadline'],
        highlightPreTag: '<mark>',
        highlightPostTag: '</mark>',
      });

      return {
        hits: results.hits,
        meta: {
          total: results.estimatedTotalHits ?? 0,
          page,
          limit,
          totalPages: Math.ceil((results.estimatedTotalHits ?? 0) / limit),
          processingTimeMs: results.processingTimeMs,
          query: results.query,
        },
      };
    } catch (error) {
      this.logger.error('MeiliSearch query failed', error);
      return {
        hits: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
          processingTimeMs: 0,
          query: params.q,
        },
      };
    }
  }

  // ─── SEED ───────────────────────────────────────────

  /**
   * Bulk-index all published articles from PostgreSQL.
   * Called on startup if the index is empty.
   */
  async seedIfEmpty() {
    try {
      const stats = await this.index.getStats();
      if (stats.numberOfDocuments > 0) {
        this.logger.log(
          `MeiliSearch index has ${stats.numberOfDocuments} documents — skipping seed`,
        );
        return;
      }

      this.logger.log('Seeding MeiliSearch index from PostgreSQL...');

      const articles = await this.prisma.article.findMany({
        where: { status: ArticleStatus.PUBLISHED },
        include: {
          category: { select: { slug: true, nameBn: true } },
          author: { select: { name: true } },
        },
      });

      if (articles.length === 0) {
        this.logger.log('No published articles to seed');
        return;
      }

      const docs: ArticleDocument[] = articles.map((a) => ({
        id: a.id,
        slug: a.slug,
        titleBn: a.titleBn,
        titleEn: a.titleEn,
        subHeadline: a.subHeadline,
        categoryId: a.categoryId,
        categorySlug: a.category?.slug ?? '',
        categoryNameBn: a.category?.nameBn ?? '',
        authorName: a.author?.name ?? '',
        status: a.status,
        isBreaking: a.isBreaking,
        featuredImageUrl: a.featuredImageUrl,
        publishedAt: a.publishedAt?.toISOString() ?? null,
        createdAt: a.createdAt.toISOString(),
      }));

      // Batch add (MeiliSearch handles batching internally)
      await this.index.addDocuments(docs);
      this.logger.log(`Seeded ${docs.length} articles into MeiliSearch ✓`);
    } catch (error) {
      this.logger.warn('Failed to seed MeiliSearch index', error);
    }
  }
}
