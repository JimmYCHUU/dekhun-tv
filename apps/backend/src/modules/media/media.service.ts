import {
  Injectable,
  BadRequestException,
  PayloadTooLargeException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { join } from 'path';
import { mkdir, writeFile, unlink } from 'fs/promises';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Allowed MIME types (SRS §5.4) */
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

/** Max file size: 10MB (SRS §5.4) */
const MAX_FILE_SIZE = 10 * 1024 * 1024;

/** Max image width after resize (SRS §5.4) */
const MAX_WIDTH = 1920;

/** Base directory for uploads (mapped via Docker volume) */
const UPLOAD_ROOT = join(process.cwd(), 'uploads');

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name);
  private readonly baseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    // Build the public base URL for uploaded files
    const port = this.configService.get<string>('PORT', '4000');
    this.baseUrl = this.configService.get<string>(
      'BACKEND_PUBLIC_URL',
      `http://localhost:${port}`,
    );
  }

  /**
   * Upload a media file to local filesystem.
   * 1. Validate MIME type
   * 2. Resize to max 1920px wide
   * 3. Convert to WebP
   * 4. Write to /app/uploads/media/YYYY-MM/
   * 5. Save Media record to DB
   */
  async upload(
    file: Express.Multer.File,
    uploadedBy: string,
  ) {
    // Validate MIME type
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file type: ${file.mimetype}. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      throw new PayloadTooLargeException(
        `File too large. Maximum size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      );
    }

    // Process image: resize + convert to WebP
    const processedBuffer = await sharp(file.buffer)
      .resize({ width: MAX_WIDTH, withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    // Generate unique filename
    const fileId = uuidv4();
    const filename = `${fileId}.webp`;
    const monthDir = new Date().toISOString().slice(0, 7); // YYYY-MM
    const relativeDir = `media/${monthDir}`;
    const absoluteDir = join(UPLOAD_ROOT, relativeDir);

    // Ensure directory exists
    await mkdir(absoluteDir, { recursive: true });

    // Write file to disk
    const filePath = join(absoluteDir, filename);
    await writeFile(filePath, processedBuffer);

    // Build full URL (served by NestJS static middleware)
    const url = `${this.baseUrl}/uploads/${relativeDir}/${filename}`;

    // Save to database
    const media = await this.prisma.media.create({
      data: {
        filename,
        url,
        type: 'image/webp',
        size: processedBuffer.length,
        uploadedBy,
      },
      include: {
        uploader: {
          select: { id: true, name: true },
        },
      },
    });

    this.logger.log(`Media uploaded: ${filename} by ${uploadedBy}`);
    return media;
  }

  async findAll(params: { page?: number; limit?: number }) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 30;
    const skip = (page - 1) * limit;

    const [media, total] = await Promise.all([
      this.prisma.media.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          uploader: { select: { id: true, name: true } },
        },
      }),
      this.prisma.media.count(),
    ]);

    return {
      media,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async remove(id: string) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) {
      throw new BadRequestException('Media not found');
    }

    // Delete file from disk — extract path from URL
    // URL like http://localhost:4000/uploads/media/2025-07/abc.webp
    const uploadsIdx = media.url.indexOf('/uploads/');
    if (uploadsIdx !== -1) {
      const relativePath = media.url.substring(uploadsIdx + '/uploads/'.length);
      const filePath = join(UPLOAD_ROOT, relativePath);
      try {
        await unlink(filePath);
      } catch (error) {
        this.logger.warn(`Failed to delete file: ${filePath}`);
      }
    }

    await this.prisma.media.delete({ where: { id } });
    this.logger.log(`Media deleted: ${id}`);
    return { message: 'Media deleted successfully' };
  }
}
