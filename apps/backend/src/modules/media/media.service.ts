import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import sharp from 'sharp';
import { v4 as uuidv4 } from 'uuid';
import { join } from 'path';
import { mkdir, writeFile, unlink } from 'fs/promises';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Allowed MIME types (SRS §5.4).
 *
 * This is only a cheap first gate: `file.mimetype` is the Content-Type the
 * client typed into the multipart part, not anything derived from the bytes.
 * The authoritative check is ALLOWED_FORMATS below, which comes from Sharp
 * actually decoding the image.
 */
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
];

/** Container formats Sharp must report after sniffing the real bytes. */
const ALLOWED_FORMATS = ['jpeg', 'jpg', 'png', 'webp', 'gif'];

/** Max file size: 10MB (SRS §5.4). Enforced by Multer's `limits.fileSize`. */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;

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
   * 1. Validate the declared MIME type, then the decoded image itself
   * 2. Resize to max 1920px wide
   * 3. Convert to WebP
   * 4. Write to /app/uploads/media/YYYY-MM/
   * 5. Save Media record to DB, removing the file again if that fails
   */
  async upload(file: Express.Multer.File | undefined, uploadedBy: string) {
    // Multer yields `undefined` when the request carries no file at all, or
    // when the multipart field is named anything other than "file". Reading
    // `file.mimetype` in that case threw a TypeError, i.e. a 500 for what is
    // squarely a malformed request.
    if (!file?.buffer?.length) {
      throw new BadRequestException(
        'No file uploaded. Send the image as multipart/form-data field "file".',
      );
    }

    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      throw new BadRequestException(
        `Invalid file type: ${file.mimetype}. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`,
      );
    }

    const { buffer: processedBuffer, width, height } = await this.processImage(
      file.buffer,
    );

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

    const media = await this.prisma.media
      .create({
        data: {
          filename,
          url,
          type: 'image/webp',
          size: processedBuffer.length,
          // Persisted so consumers can set intrinsic width/height on <img>
          // without re-decoding the file.
          width,
          height,
          uploadedBy,
        },
        include: {
          uploader: {
            select: { id: true, name: true },
          },
        },
      })
      // The bytes hit the disk before the row exists, so a failed insert (a
      // deleted uploader, an exhausted connection pool) left a file nothing
      // references and nothing will ever clean up. Undo the write, then let the
      // original error reach the global filter unchanged.
      .catch(async (error: unknown) => {
        await this.removeFileQuietly(filePath);
        throw error;
      });

    this.logger.log(`Media uploaded: ${filename} by ${uploadedBy}`);

    return media;
  }

  /**
   * Decode, validate and re-encode the upload.
   *
   * Sharp throws on anything it cannot parse, and that exception was previously
   * uncaught — a truncated or spoofed file surfaced as a 500. Everything in
   * here is the client's fault, so it all maps to 400.
   */
  private async processImage(
    input: Buffer,
  ): Promise<{ buffer: Buffer; width: number; height: number }> {
    // `failOn: 'error'` rather than Sharp's default 'warning': phone cameras
    // routinely emit JPEGs with harmless marker warnings, and rejecting those
    // would look like an arbitrary upload failure to an editor.
    const image = sharp(input, { failOn: 'error' });

    // Log before collapsing to 400: not every Sharp failure is the client's
    // fault (a missing libvips codec or an exhausted pixel budget looks
    // identical from here), and without this the only trace is the editor
    // being told their file is corrupt.
    const metadata = await image.metadata().catch((error: unknown) => {
      this.logger.warn(
        `Sharp could not read image metadata: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    });
    if (!metadata) {
      throw new BadRequestException(
        'File could not be read as an image. It may be corrupt or truncated.',
      );
    }

    // Trust the decoder, not the Content-Type header. Sharp re-encodes to WebP
    // so a polyglot cannot survive the round trip, but a PDF or SVG declared as
    // image/png would otherwise be accepted here and stored as media.
    if (!metadata.format || !ALLOWED_FORMATS.includes(metadata.format)) {
      throw new BadRequestException(
        `File contents are not a supported image (detected: ${metadata.format ?? 'unknown'}).`,
      );
    }

    // A vector or otherwise dimensionless input has nothing to resize.
    if (!metadata.width || !metadata.height) {
      throw new BadRequestException(
        'Image has no readable dimensions and cannot be processed.',
      );
    }

    try {
      // `resolveWithObject` reports the dimensions Sharp actually encoded.
      // Deriving them arithmetically from the source instead can land a pixel
      // off libvips' own rounding, and an intrinsic size that disagrees with
      // the file reintroduces exactly the layout shift these columns exist to
      // prevent.
      const { data, info } = await image
        // Sharp strips EXIF on output, so a phone photo carrying an
        // orientation tag would be stored as raw sensor pixels — i.e. sideways,
        // with nothing left in the file to tell the browser otherwise. Bake the
        // rotation into the pixels instead.
        .autoOrient()
        .resize({ width: MAX_WIDTH, withoutEnlargement: true })
        .webp({ quality: 85 })
        .toBuffer({ resolveWithObject: true });

      return { buffer: data, width: info.width, height: info.height };
    } catch (error) {
      this.logger.warn(
        `Sharp could not re-encode image: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      throw new BadRequestException(
        'Image could not be processed. It may be corrupt or use an unsupported encoding.',
      );
    }
  }

  async findAll(params: { page: number; limit: number }) {
    const { page, limit } = params;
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

  /**
   * Delete a media item.
   *
   * Nothing in the schema links Article to Media — articles store the image as
   * a bare URL string — so a delete cannot cascade and cannot be blocked by a
   * foreign key. Deleting a file still referenced by a published article left a
   * broken hero image on the live site with no warning at all.
   *
   * The approach here is refuse-then-confirm rather than silent rewrite: count
   * the articles pointing at this URL and, if any do, return 409 naming them so
   * the editor can swap the image first. `force` is the deliberate override for
   * when the breakage is intended. Rewriting the articles automatically was
   * rejected — there is no correct replacement image to choose.
   *
   * Note this only covers `featuredImageUrl` and `videoThumbnailUrl`; images
   * embedded inside TipTap article bodies are not detected, since that would
   * need a JSONB text scan across the whole table.
   */
  async remove(id: string, force = false) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media) {
      throw new NotFoundException('Media not found');
    }

    const usage = await this.findArticlesUsing(media.url);
    if (usage.count > 0 && !force) {
      throw new ConflictException(
        `This image is still used by ${usage.count} article(s): ` +
          `${usage.slugs.join(', ')}${usage.count > usage.slugs.length ? ', …' : ''}. ` +
          'Replace it there first, or retry with ?force=true.',
      );
    }

    // Remove the row first. A row without its file renders as a broken image;
    // a file without its row is invisible and accumulates forever.
    await this.prisma.media.delete({ where: { id } });

    // Delete file from disk — extract path from URL
    // URL like http://localhost:4000/uploads/media/2025-07/abc.webp
    const uploadsIdx = media.url.indexOf('/uploads/');
    if (uploadsIdx !== -1) {
      const relativePath = media.url.substring(uploadsIdx + '/uploads/'.length);
      await this.removeFileQuietly(join(UPLOAD_ROOT, relativePath));
    }

    if (usage.count > 0) {
      this.logger.warn(
        `Force-deleted media ${id} still referenced by ${usage.count} article(s)`,
      );
    }

    this.logger.log(`Media deleted: ${id}`);
    return {
      message: 'Media deleted successfully',
      brokenReferences: usage.slugs,
    };
  }

  /** Articles whose lead image or video poster points at this exact URL. */
  private async findArticlesUsing(url: string) {
    const where = {
      OR: [{ featuredImageUrl: url }, { videoThumbnailUrl: url }],
    };

    const [count, articles] = await Promise.all([
      this.prisma.article.count({ where }),
      // A handful of slugs is enough for the editor to act on; the count is
      // what tells them how much is left.
      this.prisma.article.findMany({
        where,
        select: { slug: true },
        take: 5,
      }),
    ]);

    return { count, slugs: articles.map((a) => a.slug) };
  }

  private async removeFileQuietly(filePath: string): Promise<void> {
    try {
      await unlink(filePath);
    } catch (error) {
      this.logger.warn(
        `Failed to delete file: ${filePath} — ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
