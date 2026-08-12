import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  LiveAirState,
  LiveProvider,
  ProgrammeRecurrence,
  YoutubeIdKind,
} from '@prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

/**
 * An HLS manifest. Checked by shape rather than by fetching it: the CMS must
 * stay usable while the origin is down, which is exactly when an editor is
 * most likely to be editing this field.
 */
const HLS_URL = /^https?:\/\/[^\s]+\.m3u8(\?[^\s]*)?$/i;
const YT_VIDEO = /^[A-Za-z0-9_-]{11}$/;
const YT_CHANNEL = /^UC[A-Za-z0-9_-]{22}$/;
const YT_ANY = new RegExp(`(${YT_VIDEO.source})|(${YT_CHANNEL.source})`);

/** An absolute http(s) URL or a site-relative /uploads path. */
const IMAGE_REF = /^(https?:\/\/|\/(?!\/))/;

/**
 * Every field the admin form renders must exist here.
 *
 * The global ValidationPipe runs with `forbidNonWhitelisted: true`, so a field
 * present in the form and absent from this DTO does not get quietly ignored —
 * it 400s the entire save. The categories DTO carries the same warning for the
 * same reason.
 *
 * The nullable fields are nullable on purpose: switching provider has to be
 * able to *clear* the other provider's settings, and `@ValidateIf` skips the
 * pattern check for an explicit null so that clearing is expressible.
 */
export class UpdateLiveChannelDto {
  @IsString()
  @IsOptional()
  @MaxLength(255)
  titleBn?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  titleEn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  descriptionBn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  descriptionEn?: string | null;

  @IsEnum(LiveProvider)
  @IsOptional()
  provider?: LiveProvider;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @MaxLength(2048)
  @Matches(HLS_URL, {
    message: 'hlsUrl must be an http(s) URL ending in .m3u8',
  })
  hlsUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Matches(YT_ANY, {
    message:
      'youtubeId must be an 11-character video id or a 24-character UC… channel id',
  })
  youtubeId?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsEnum(YoutubeIdKind)
  youtubeIdKind?: YoutubeIdKind | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  captionsUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(16)
  captionsLang?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @MaxLength(2048)
  @Matches(IMAGE_REF, {
    message: 'posterUrl must be an http(s) URL or an /uploads path',
  })
  posterUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  posterAltBn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  posterAltEn?: string | null;

  @IsBoolean()
  @IsOptional()
  isEnabled?: boolean;

  @IsEnum(LiveAirState)
  @IsOptional()
  airState?: LiveAirState;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  offAirNoticeBn?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  offAirNoticeEn?: string | null;
}

/**
 * Separate from the settings update because it is a different act: taking the
 * channel on or off air is one decision made under time pressure, and it
 * should not require submitting — or be able to accidentally overwrite — the
 * whole configuration form.
 */
export class UpdateAirStateDto {
  @IsEnum(LiveAirState)
  airState!: LiveAirState;
}

export class CreateProgrammeDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  titleBn!: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  titleEn?: string;

  @IsString()
  @IsOptional()
  descriptionBn?: string;

  @IsString()
  @IsOptional()
  descriptionEn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  hostBn?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  hostEn?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @MaxLength(2048)
  @Matches(IMAGE_REF, {
    message: 'thumbnailUrl must be an http(s) URL or an /uploads path',
  })
  thumbnailUrl?: string | null;

  /**
   * Absolute instants. The admin sends these built from a date and a time with
   * an explicit +06:00, never from a `datetime-local` value — that input is
   * interpreted in the *browser's* zone, so a sub-editor working from London
   * would shift the entire schedule by six hours with no error anywhere.
   */
  @IsISO8601()
  startsAt!: string;

  @IsISO8601()
  endsAt!: string;

  @IsEnum(ProgrammeRecurrence)
  @IsOptional()
  recurrence?: ProgrammeRecurrence;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsISO8601()
  recurrenceUntil?: string | null;

  @IsBoolean()
  @IsOptional()
  isRepeat?: boolean;

  @IsBoolean()
  @IsOptional()
  isPublished?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  categoryId?: string | null;
}

/**
 * Hand-written rather than `PartialType(CreateProgrammeDto)`: the mapped-types
 * helper drops `@ValidateIf` guards in some class-validator/@nestjs/mapped-types
 * pairings, and silently losing the null-clearing behaviour is a worse failure
 * than the duplication.
 */
export class UpdateProgrammeDto extends CreateProgrammeDto {
  @IsString()
  @IsOptional()
  @MaxLength(255)
  declare titleBn: string;

  @IsISO8601()
  @IsOptional()
  declare startsAt: string;

  @IsISO8601()
  @IsOptional()
  declare endsAt: string;
}

export class FindProgrammesQueryDto extends PaginationQueryDto {
  @IsISO8601()
  @IsOptional()
  from?: string;

  @IsISO8601()
  @IsOptional()
  to?: string;

  /**
   * The CMS grid needs to see unpublished slots; the public schedule must never
   * receive them. Defaults to false so the safe behaviour is the one you get by
   * forgetting the parameter.
   */
  @Type(() => Boolean)
  @IsBoolean()
  @IsOptional()
  includeUnpublished?: boolean;
}

export class ScheduleQueryDto {
  /** A Dhaka calendar day. Defaults to today in Asia/Dhaka. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be formatted YYYY-MM-DD',
  })
  @IsOptional()
  date?: string;

  /** How many days from `date` to return. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  days?: number;
}
