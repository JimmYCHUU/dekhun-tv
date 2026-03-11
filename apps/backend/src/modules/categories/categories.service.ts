import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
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

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[\u0980-\u09FF]+/g, (match) =>
        match
          .replace(/অ/g, 'a').replace(/আ/g, 'aa').replace(/ই/g, 'i')
          .replace(/উ/g, 'u').replace(/এ/g, 'e').replace(/ও/g, 'o')
          .replace(/ক/g, 'k').replace(/খ/g, 'kh').replace(/গ/g, 'g')
          .replace(/চ/g, 'ch').replace(/জ/g, 'j').replace(/ট/g, 't')
          .replace(/ড/g, 'd').replace(/ন/g, 'n').replace(/প/g, 'p')
          .replace(/ব/g, 'b').replace(/ম/g, 'm').replace(/র/g, 'r')
          .replace(/ল/g, 'l').replace(/শ/g, 'sh').replace(/স/g, 's')
          .replace(/হ/g, 'h').replace(/[\u09BE-\u09CC\u09CD\u09D7]/g, ''),
      )
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  async create(dto: CreateCategoryDto, userId?: string) {
    const slug = this.generateSlug(dto.nameEn || dto.nameBn);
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
    await this.findById(id);
    const data: Record<string, unknown> = {};
    if (dto.nameBn !== undefined) data['nameBn'] = dto.nameBn;
    if (dto.nameEn !== undefined) data['nameEn'] = dto.nameEn;
    if (dto.parentId !== undefined) data['parentId'] = dto.parentId;
    if (dto.nameBn || dto.nameEn) {
      data['slug'] = this.generateSlug((dto.nameEn || dto.nameBn) as string);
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
