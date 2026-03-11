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
} from 'class-validator';
import { ArticleStatus } from '@prisma/client';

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
