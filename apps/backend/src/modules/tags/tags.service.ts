import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { CreateTagDto, UpdateTagDto } from './dto/index.js';

@Injectable()
export class TagsService {
  constructor(private readonly prisma: PrismaService) {}

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .trim()
      .replace(/[\u0980-\u09FF]+/g, (match) =>
        match
          .replace(/অ/g, 'a').replace(/আ/g, 'aa').replace(/ই/g, 'i')
          .replace(/উ/g, 'u').replace(/এ/g, 'e').replace(/ও/g, 'o')
          .replace(/ক/g, 'k').replace(/খ/g, 'kh').replace(/গ/g, 'g')
          .replace(/চ/g, 'ch').replace(/জ/g, 'j').replace(/ন/g, 'n')
          .replace(/প/g, 'p').replace(/ব/g, 'b').replace(/ম/g, 'm')
          .replace(/র/g, 'r').replace(/ল/g, 'l').replace(/স/g, 's')
          .replace(/হ/g, 'h').replace(/[\u09BE-\u09CC\u09CD\u09D7]/g, ''),
      )
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      + '-' + Date.now().toString(36);
  }

  async create(dto: CreateTagDto) {
    const slug = this.generateSlug(dto.nameEn || dto.nameBn);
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
    await this.findById(id);
    const data: Record<string, unknown> = {};
    if (dto.nameBn !== undefined) data['nameBn'] = dto.nameBn;
    if (dto.nameEn !== undefined) data['nameEn'] = dto.nameEn;
    if (dto.nameBn || dto.nameEn) {
      data['slug'] = this.generateSlug((dto.nameEn || dto.nameBn) as string);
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
