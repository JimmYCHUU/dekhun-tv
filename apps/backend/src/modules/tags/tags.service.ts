import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { slugify, ensureUniqueSlug } from '../../common/slug.util.js';
import type { CreateTagDto, UpdateTagDto } from './dto/index.js';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  /** True when some *other* tag already owns this slug. */
  private async slugTaken(slug: string, exceptId?: string): Promise<boolean> {
    const found = await this.prisma.tag.findUnique({
      where: { slug },
      select: { id: true },
    });
    return Boolean(found && found.id !== exceptId);
  }

  async create(dto: CreateTagDto) {
    const base = dto.slug
      ? slugify(dto.slug, 'tag')
      : slugify(dto.nameEn || dto.nameBn, 'tag');
    const slug = await ensureUniqueSlug(base, (s) => this.slugTaken(s));

    return this.prisma.tag.create({
      data: { nameBn: dto.nameBn, nameEn: dto.nameEn, slug },
    });
  }

  async findAll() {
    return this.prisma.tag.findMany({
      include: { _count: { select: { articleTags: true } } },
      orderBy: { nameBn: 'asc' },
    });
  }

  /** Find tags that have published articles in a given category */
  async findByCategory(categorySlug: string) {
    return this.prisma.tag.findMany({
      where: {
        articleTags: {
          some: {
            article: {
              status: 'PUBLISHED',
              category: { slug: categorySlug },
            },
          },
        },
      },
      include: {
        _count: {
          select: {
            articleTags: {
              where: {
                article: {
                  status: 'PUBLISHED',
                  category: { slug: categorySlug },
                },
              },
            },
          },
        },
      },
      orderBy: { nameBn: 'asc' },
    });
  }

  /** Find tag by slug */
  async findBySlug(slug: string) {
    const tag = await this.prisma.tag.findUnique({ where: { slug } });
    if (!tag) throw new NotFoundException('Tag not found');
    return tag;
  }

  async findById(id: string) {
    const tag = await this.prisma.tag.findUnique({ where: { id } });
    if (!tag) throw new NotFoundException('Tag not found');
    return tag;
  }

  async update(id: string, dto: UpdateTagDto) {
    const existing = await this.findById(id);
    const data: Record<string, unknown> = {};
    if (dto.nameBn !== undefined) data['nameBn'] = dto.nameBn;
    if (dto.nameEn !== undefined) data['nameEn'] = dto.nameEn;

    // Only when explicitly supplied — renaming a tag must not change its URL.
    if (dto.slug) {
      const base = slugify(dto.slug, 'tag');
      data['slug'] = await ensureUniqueSlug(
        base,
        (s) => this.slugTaken(s, id),
        existing.slug,
      );
    }

    return this.prisma.tag.update({ where: { id }, data });
  }

  async remove(id: string) {
    await this.findById(id);
    await this.prisma.tag.delete({ where: { id } });
    return { message: 'Tag deleted successfully' };
  }

  /** Bulk delete unused tags (SRS §5.5) */
  async removeUnused() {
    const result = await this.prisma.tag.deleteMany({
      where: { articleTags: { none: {} } },
    });
    return { message: `Deleted ${result.count} unused tags` };
  }
}
