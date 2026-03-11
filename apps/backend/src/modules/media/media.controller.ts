import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import { MediaService } from './media.service.js';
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
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
    }),
  )
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: JwtPayload,
  ) {
    const media = await this.mediaService.upload(file, user.sub);
    return { data: media, error: null, meta: null };
  }

  /** GET /api/admin/media — list media library */
  @Get()
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.mediaService.findAll({
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });
    return { data: result.media, error: null, meta: result.meta };
  }

  /** DELETE /api/admin/media/:id — delete media */
  @Delete(':id')
  @Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    const result = await this.mediaService.remove(id);
    return { data: result, error: null, meta: null };
  }
}
