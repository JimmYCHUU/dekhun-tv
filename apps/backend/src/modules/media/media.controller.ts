import {
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { MediaService, MAX_FILE_SIZE } from './media.service.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { JwtAuthGuard } from '../auth/guards/index.js';
import { RolesGuard } from '../auth/guards/index.js';
import { Roles } from '../auth/decorators/index.js';
import { CurrentUser } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';

@Controller('admin/media')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('REPORTER' as Role, 'EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  /** POST /api/admin/media/upload — upload image (multipart/form-data) */
  @Post('upload')
  @UseInterceptors(
    // Shares MAX_FILE_SIZE with the service so the documented limit and the
    // enforced one cannot drift apart.
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_SIZE, files: 1 },
    }),
  )
  async upload(
    // Not `Express.Multer.File` outright: Multer supplies `undefined` when the
    // request has no file, and typing it as always-present is what let the
    // service dereference it unchecked.
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: JwtPayload,
  ) {
    const media = await this.mediaService.upload(file, user.sub);
    return { data: media, error: null, meta: null };
  }

  /** GET /api/admin/media — list media library */
  @Get()
  async findAll(@Query() query: PaginationQueryDto) {
    const result = await this.mediaService.findAll({
      page: query.pageNumber,
      limit: query.pageSize,
    });
    return { data: result.media, error: null, meta: result.meta };
  }

  /**
   * DELETE /api/admin/media/:id — delete media.
   * `?force=true` deletes even when articles still reference the image.
   */
  @Delete(':id')
  @Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('force', new ParseBoolPipe({ optional: true })) force?: boolean,
  ) {
    const result = await this.mediaService.remove(id, force ?? false);
    return { data: result, error: null, meta: null };
  }
}
