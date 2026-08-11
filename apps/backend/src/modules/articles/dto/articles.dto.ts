import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsArray,
  IsUUID,
  MaxLength,
  IsDateString,
  IsUrl,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { ArticleStatus } from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

/** POST /admin/articles — create a new article */
export class CreateArticleDto {
  @IsString()
  @IsNotEmpty()
  titleBn!: string;

  @IsString()
  @IsOptional()
  titleEn?: string;

  @IsString()
  @IsOptional()
  subHeadline?: string;

  @IsOptional()
  bodyBn?: Record<string, unknown>; // TipTap JSON

  @IsOptional()
  bodyEn?: Record<string, unknown>; // TipTap JSON

  @IsString()
  @IsOptional()
  featuredImageUrl?: string;

  @IsUUID()
  @IsNotEmpty()
  categoryId!: string;

  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  tagIds?: string[];

  @IsString()
  @IsOptional()
  @MaxLength(160)
  seoTitle?: string;

  @IsString()
  @IsOptional()
  @MaxLength(320)
  seoDescription?: string;

  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  /* ── Bilingual and media fields ───────────────────────────────────────
     These exist on the model and are rendered by the public site. They were
     absent here, so the CMS could not send them: with
     `forbidNonWhitelisted: true` an undeclared property is a 400, which meant
     every save from an editor that included them failed outright. */

  @IsString()
  @IsOptional()
  subHeadlineEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(160)
  seoTitleEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(320)
  seoDescriptionEn?: string;

  /** Alt text is an accessibility requirement, not decoration — the lead
      image on every article was previously unlabelled end to end. */
  @IsString()
  @IsOptional()
  featuredImageAltBn?: string;

  @IsString()
  @IsOptional()
  featuredImageAltEn?: string;

  @IsString()
  @IsOptional()
  featuredImageCaptionBn?: string;

  @IsString()
  @IsOptional()
  featuredImageCaptionEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  featuredImageCredit?: string;

  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @IsOptional()
  videoUrl?: string;

  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @IsOptional()
  videoThumbnailUrl?: string;

  @IsInt()
  @Min(0)
  @Max(86_400)
  @IsOptional()
  videoDurationSec?: number;
}

/** PUT /admin/articles/:id — update an existing article */
export class UpdateArticleDto {
  @IsString()
  @IsOptional()
  titleBn?: string;

  @IsString()
  @IsOptional()
  titleEn?: string;

  @IsString()
  @IsOptional()
  subHeadline?: string;

  @IsOptional()
  bodyBn?: Record<string, unknown>;

  @IsOptional()
  bodyEn?: Record<string, unknown>;

  @IsString()
  @IsOptional()
  featuredImageUrl?: string;

  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @IsArray()
  @IsUUID('4', { each: true })
  @IsOptional()
  tagIds?: string[];

  @IsString()
  @IsOptional()
  @MaxLength(160)
  seoTitle?: string;

  @IsString()
  @IsOptional()
  @MaxLength(320)
  seoDescription?: string;

  @IsDateString()
  @IsOptional()
  scheduledAt?: string;

  /* ── Bilingual and media fields ───────────────────────────────────────
     These exist on the model and are rendered by the public site. They were
     absent here, so the CMS could not send them: with
     `forbidNonWhitelisted: true` an undeclared property is a 400, which meant
     every save from an editor that included them failed outright. */

  @IsString()
  @IsOptional()
  subHeadlineEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(160)
  seoTitleEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(320)
  seoDescriptionEn?: string;

  /** Alt text is an accessibility requirement, not decoration — the lead
      image on every article was previously unlabelled end to end. */
  @IsString()
  @IsOptional()
  featuredImageAltBn?: string;

  @IsString()
  @IsOptional()
  featuredImageAltEn?: string;

  @IsString()
  @IsOptional()
  featuredImageCaptionBn?: string;

  @IsString()
  @IsOptional()
  featuredImageCaptionEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  featuredImageCredit?: string;

  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @IsOptional()
  videoUrl?: string;

  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @IsOptional()
  videoThumbnailUrl?: string;

  @IsInt()
  @Min(0)
  @Max(86_400)
  @IsOptional()
  videoDurationSec?: number;

}

/** PATCH /admin/articles/:id/status — change article status */
export class UpdateStatusDto {
  @IsEnum(ArticleStatus)
  @IsNotEmpty()
  status!: ArticleStatus;
}

/** PATCH /admin/articles/:id/breaking — toggle breaking news */
export class ToggleBreakingDto {
  @IsBoolean()
  isBreaking!: boolean;
}

/**
 * GET /articles — public list query.
 *
 * `status`, `sort` and `order` are declared but unused. The global
 * ValidationPipe runs with `forbidNonWhitelisted`, so an undeclared parameter is
 * a 400 — and these three appear on links already in the wild. `status` in
 * particular is validated and then deliberately ignored: the public list is
 * hard-filtered to PUBLISHED in the service, and letting a raw string through to
 * Prisma turned `?status=nonsense` into a 500.
 */
export class FindPublishedQueryDto extends PaginationQueryDto {
  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  @IsOptional()
  tag?: string;

  @IsString()
  @IsOptional()
  lang?: string;

  @IsEnum(ArticleStatus)
  @IsOptional()
  status?: ArticleStatus;

  @IsString()
  @IsOptional()
  sort?: string;

  @IsString()
  @IsOptional()
  order?: string;
}

/**
 * GET /admin/articles — admin list query with filters.
 *
 * `sort` and `order` are declared for the same reason as on the public DTO: the
 * admin list and the dashboard both send `sort=createdAt&order=desc`, and under
 * `forbidNonWhitelisted` an undeclared query parameter is a 400 — which would
 * take out both screens entirely. The service always orders by `createdAt desc`,
 * so they are accepted and ignored.
 */
export class FindArticlesQueryDto extends PaginationQueryDto {
  @IsEnum(ArticleStatus)
  @IsOptional()
  status?: ArticleStatus;

  // Reaches Prisma as `where.categoryId`, where a non-UUID is a 500 rather than
  // an empty result.
  @IsUUID()
  @IsOptional()
  categoryId?: string;

  @IsString()
  @IsOptional()
  search?: string;

  @IsString()
  @IsOptional()
  sort?: string;

  @IsString()
  @IsOptional()
  order?: string;
}
