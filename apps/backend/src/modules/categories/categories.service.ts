import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { slugify, ensureUniqueSlug } from '../../common/slug.util.js';
import type { CreateCategoryDto, UpdateCategoryDto } from './dto/index.js';

/** Default categories that cannot be deleted (SRS §5.5) */
const PROTECTED_SLUGS = [
  'breaking-news',
  'politics',
  'entertainment',
  'sports',
  'business',
  'international',
];

@Injectable()
export class CategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  /** True when some *other* category already owns this slug. */
  private async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const found = await this.prisma.category.findUnique({
      where: { slug },
      select: { id: true },
    });
    return Boolean(found && found.id !== exceptId);
  }

  /**
   * Walk up from `candidateId` to see whether `ancestorId` sits above it.
   * Used to reject parent assignments that would create a cycle.
   */
  private async isDescendantOf(
    candidateId: string,
    ancestorId: string,
  ): Promise<boolean> {
    let cursor: string | null = candidateId;
    // Bounded so an already-corrupt cycle in the data cannot spin forever.
    for (let depth = 0; cursor && depth < 50; depth += 1) {
      if (cursor === ancestorId) return true;
      const parent: { parentId: string | null } | null =
        await this.prisma.category.findUnique({
          where: { id: cursor },
          select: { parentId: true },
        });
      cursor = parent?.parentId ?? null;
    }
    return false;
  }

  async create(dto: CreateCategoryDto, userId?: string) {
    const base = dto.slug
      ? slugify(dto.slug, 'category')
      : slugify(dto.nameEn || dto.nameBn, 'category');
    const slug = await ensureUniqueSlug(base, (s) => this.slugTaken(s));

    const category = await this.prisma.category.create({
      data: {
        nameBn: dto.nameBn,
        nameEn: dto.nameEn,
        slug,
        parentId: dto.parentId,
      },
      include: { parent: true, children: true },
    });

    if (userId) {
      this.activityLogService
        .log({
          userId,
          action: 'CATEGORY_CREATED',
          targetType: 'Category',
          targetId: category.id,
          metadata: { nameBn: category.nameBn, slug: category.slug },
        })
        .catch(() => {});
    }

    return category;
  }

  async findAll() {
    return this.prisma.category.findMany({
      where: { parentId: null },
      include: {
        children: true,
        _count: { select: { articles: true } },
      },
      orderBy: { nameBn: 'asc' },
    });
  }

  async findBySlug(slug: string) {
    const category = await this.prisma.category.findUnique({
      where: { slug },
      include: { children: true, parent: true },
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async findById(id: string) {
    const category = await this.prisma.category.findUnique({
      where: { id },
      include: { children: true, parent: true },
    });
    if (!category) throw new NotFoundException('Category not found');
    return category;
  }

  async update(id: string, dto: UpdateCategoryDto, userId?: string) {
    const existing = await this.findById(id);

    // Guard the self-relation: a category cannot be its own parent, and it
    // cannot adopt one of its own descendants (which would create a cycle that
    // hangs any client-side tree walk).
    if (dto.parentId) {
      if (dto.parentId === id) {
        throw new BadRequestException('A category cannot be its own parent');
      }
      if (await this.isDescendantOf(dto.parentId, id)) {
        throw new BadRequestException(
          'Cannot set a descendant category as the parent',
        );
      }
    }

    const data: Record<string, unknown> = {};
    if (dto.nameBn !== undefined) data['nameBn'] = dto.nameBn;
    if (dto.nameEn !== undefined) data['nameEn'] = dto.nameEn;
    if (dto.parentId !== undefined) data['parentId'] = dto.parentId;

    // Only touch the slug when the editor explicitly supplied one. Renaming a
    // category must not silently change its public URL — that would 404 every
    // indexed and shared link to the section.
    if (dto.slug) {
      const base = slugify(dto.slug, 'category');
      data['slug'] = await ensureUniqueSlug(
        base,
        (s) => this.slugTaken(s, id),
        existing.slug,
      );
    }

    const category = await this.prisma.category.update({
      where: { id },
      data,
      include: { parent: true, children: true },
    });

    if (userId) {
      this.activityLogService
        .log({
          userId,
          action: 'CATEGORY_UPDATED',
          targetType: 'Category',
          targetId: category.id,
          metadata: { nameBn: category.nameBn, slug: category.slug },
        })
        .catch(() => {});
    }

    return category;
  }

  async remove(id: string, userId?: string) {
    const category = await this.findById(id);
    if (PROTECTED_SLUGS.includes(category.slug)) {
      throw new BadRequestException(
        `Cannot delete default category: ${category.slug}`,
      );
    }
    await this.prisma.category.delete({ where: { id } });

    if (userId) {
      this.activityLogService
        .log({
          userId,
          action: 'CATEGORY_DELETED',
          targetType: 'Category',
          targetId: id,
          metadata: { nameBn: category.nameBn, slug: category.slug },
        })
        .catch(() => {});
    }

    return { message: 'Category deleted successfully' };
  }
}
