import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LiveAirState,
  LiveProvider,
  ProgrammeRecurrence,
  YoutubeIdKind,
  type LiveChannel,
  type Prisma,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import {
  DAY_MS,
  dhakaDayIndex,
  dhakaTimeOfDayMs,
  dhakaWeekday,
  fromDhakaMs,
} from './dhaka-time.util.js';
import type {
  LiveStateCached,
  LiveStreamView,
  ProgrammeOccurrence,
} from './live.types.js';
import type {
  CreateProgrammeDto,
  FindProgrammesQueryDto,
  UpdateAirStateDto,
  UpdateLiveChannelDto,
  UpdateProgrammeDto,
} from './dto/index.js';

/** How far back the projection looks. Covers a slot that began yesterday. */
const WINDOW_BACK_MS = 12 * 60 * 60 * 1000;
/** How far forward. Three days is enough for "up next" and a schedule rail. */
const WINDOW_FORWARD_MS = 72 * 60 * 60 * 1000;
/** Cap on base rows expanded in one request, so a runaway schedule cannot
 *  turn a single GET into an unbounded projection. */
const MAX_BASE_ROWS = 500;
/** Slots to return in `upNext`. */
const UP_NEXT_COUNT = 4;
/** A slot longer than this is a data-entry mistake, not a programme. */
const MAX_DURATION_MS = 12 * 60 * 60 * 1000;

/** The row shape the projection needs. Kept narrow so it is trivially testable. */
export interface ProgrammeRow {
  id: string;
  titleBn: string;
  titleEn: string | null;
  descriptionBn: string | null;
  descriptionEn: string | null;
  hostBn: string | null;
  hostEn: string | null;
  thumbnailUrl: string | null;
  startsAt: Date;
  endsAt: Date;
  recurrence: ProgrammeRecurrence;
  recurrenceUntil: Date | null;
  isRepeat: boolean;
  category: { slug: string } | null;
}

const PROGRAMME_SELECT = {
  id: true,
  titleBn: true,
  titleEn: true,
  descriptionBn: true,
  descriptionEn: true,
  hostBn: true,
  hostEn: true,
  thumbnailUrl: true,
  startsAt: true,
  endsAt: true,
  recurrence: true,
  recurrenceUntil: true,
  isRepeat: true,
  category: { select: { slug: true } },
} satisfies Prisma.ProgrammeSelect;

@Injectable()
export class LiveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  // ── Projection ──────────────────────────────────────────────────────────

  /**
   * Expand recurring schedule rows into concrete airings inside a window.
   *
   * Static and pure so the spec drives it directly without a Nest test module.
   * This is where the feature is right or wrong.
   *
   * Recurrence is projected from the row's Dhaka *wall-clock* time rather than
   * by adding 24h to an instant. They are the same here because Bangladesh has
   * no DST, but expressing it in local terms is what makes the rule "the 19:00
   * bulletin airs at 19:00" rather than "the bulletin airs 86,400,000ms after
   * the last one".
   */
  static expand(
    rows: ProgrammeRow[],
    windowStartMs: number,
    windowEndMs: number,
  ): ProgrammeOccurrence[] {
    const out: ProgrammeOccurrence[] = [];

    // One day back, because a slot that begins at 23:00 belongs to the previous
    // Dhaka day and must still be found at 23:30. Without this the late
    // bulletin is invisible for its entire run — the single most likely hour
    // for someone to be checking whether the channel is on.
    const firstDay = dhakaDayIndex(windowStartMs) - 1;
    const lastDay = dhakaDayIndex(windowEndMs);

    for (const row of rows) {
      const startMs = row.startsAt.getTime();
      const endMs = row.endsAt.getTime();
      const durationMs = endMs - startMs;

      // Guarded by a CHECK constraint in the database, but a zero or negative
      // duration reaching this loop would emit occurrences forever.
      if (!(durationMs > 0)) continue;

      const untilMs =
        row.recurrenceUntil?.getTime() ?? Number.POSITIVE_INFINITY;

      const emit = (occurrenceStartMs: number) => {
        const occurrenceEndMs = occurrenceStartMs + durationMs;
        // Half-open [start, end): a programme ending exactly at 20:00 is not
        // still on air at 20:00, and the one starting then is.
        if (occurrenceEndMs <= windowStartMs) return;
        if (occurrenceStartMs >= windowEndMs) return;
        if (occurrenceStartMs > untilMs) return;
        if (occurrenceStartMs < startMs) return;

        out.push(toOccurrence(row, occurrenceStartMs, occurrenceEndMs));
      };

      if (row.recurrence === ProgrammeRecurrence.NONE) {
        emit(startMs);
        continue;
      }

      const baseDay = dhakaDayIndex(startMs);
      const timeOfDay = dhakaTimeOfDayMs(startMs);
      const baseWeekday = dhakaWeekday(startMs);

      for (let day = Math.max(firstDay, baseDay); day <= lastDay; day += 1) {
        if (row.recurrence === ProgrammeRecurrence.WEEKLY) {
          // (((x % 7) + 7) % 7) so a negative difference still lands in 0..6.
          const weekday = (((day + 4) % 7) + 7) % 7;
          if (weekday !== baseWeekday) continue;
        }
        emit(fromDhakaMs(day * DAY_MS + timeOfDay));
      }
    }

    return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  }

  // ── Public read ─────────────────────────────────────────────────────────

  /** The enabled primary channel, or null when the feature is not configured. */
  private async primaryChannel(): Promise<LiveChannel | null> {
    return this.prisma.liveChannel.findFirst({
      where: { isPrimary: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getLiveState(now = new Date()): Promise<LiveStateCached> {
    const channel = await this.primaryChannel();

    if (!channel || !channel.isEnabled) {
      return {
        stream: null,
        isOnAir: false,
        airState: channel?.airState ?? LiveAirState.AUTO,
        nowPlaying: null,
        upNext: [],
        nextTransitionAt: null,
      };
    }

    const nowMs = now.getTime();
    const windowStartMs = nowMs - WINDOW_BACK_MS;
    const windowEndMs = nowMs + WINDOW_FORWARD_MS;

    const occurrences = await this.projectFor(
      channel.id,
      windowStartMs,
      windowEndMs,
    );

    // Latest start wins where slots overlap. A special bulletin dropped inside
    // a rolling-headlines block is the more specific editorial intent, and
    // rejecting overlaps at write time would forbid exactly the case an editor
    // needs at twenty minutes' notice.
    const playing = occurrences
      .filter(
        (o) => Date.parse(o.startsAt) <= nowMs && Date.parse(o.endsAt) > nowMs,
      )
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const nowPlaying = playing[0] ?? null;

    const upNext = occurrences
      .filter((o) => Date.parse(o.startsAt) > nowMs)
      .slice(0, UP_NEXT_COUNT);

    const isOnAir =
      channel.airState === LiveAirState.FORCE_OFF
        ? false
        : channel.airState === LiveAirState.FORCE_ON
          ? true
          : nowPlaying !== null;

    // Reported even under an override, because the *metadata* still changes at
    // that instant even when the on-air flag does not.
    const candidates = [
      nowPlaying ? Date.parse(nowPlaying.endsAt) : null,
      upNext[0] ? Date.parse(upNext[0].startsAt) : null,
    ].filter((value): value is number => value !== null && value > nowMs);

    return {
      stream: toStreamView(channel),
      isOnAir,
      airState: channel.airState,
      nowPlaying,
      upNext,
      nextTransitionAt: candidates.length
        ? new Date(Math.min(...candidates)).toISOString()
        : null,
    };
  }

  /** Every airing that intersects a window, for the primary channel. */
  async getSchedule(
    windowStartMs: number,
    windowEndMs: number,
  ): Promise<ProgrammeOccurrence[]> {
    const channel = await this.primaryChannel();
    if (!channel) return [];
    return this.projectFor(channel.id, windowStartMs, windowEndMs);
  }

  private async projectFor(
    channelId: string,
    windowStartMs: number,
    windowEndMs: number,
  ): Promise<ProgrammeOccurrence[]> {
    const rows = await this.prisma.programme.findMany({
      where: {
        channelId,
        isPublished: true,
        // A non-recurring slot outside the window can be excluded in SQL;
        // recurring ones have to be expanded, so they are always fetched.
        OR: [
          { recurrence: { not: ProgrammeRecurrence.NONE } },
          {
            AND: [
              { startsAt: { lt: new Date(windowEndMs) } },
              { endsAt: { gt: new Date(windowStartMs) } },
            ],
          },
        ],
      },
      select: PROGRAMME_SELECT,
      orderBy: { startsAt: 'asc' },
      take: MAX_BASE_ROWS,
    });

    return LiveService.expand(rows, windowStartMs, windowEndMs);
  }

  // ── Admin ───────────────────────────────────────────────────────────────

  async findChannels(): Promise<LiveChannel[]> {
    return this.prisma.liveChannel.findMany({
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async getPrimaryChannelOrThrow(): Promise<LiveChannel> {
    const channel = await this.primaryChannel();
    if (!channel) {
      throw new NotFoundException(
        'No live channel is configured. Run the database seed to create one.',
      );
    }
    return channel;
  }

  async updateChannel(
    id: string,
    dto: UpdateLiveChannelDto,
    userId: string,
  ): Promise<LiveChannel> {
    const existing = await this.prisma.liveChannel.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Live channel not found');

    const merged = { ...existing, ...dto };

    // Cross-field rules live here rather than on the DTO: a partial update
    // cannot see the fields it is not sending, so a decorator on `hlsUrl`
    // cannot know whether the row already has one.
    if (merged.isEnabled) {
      if (merged.provider === LiveProvider.HLS && !merged.hlsUrl) {
        throw new BadRequestException(
          'An HLS channel needs a manifest URL before it can be enabled',
        );
      }
      if (merged.provider === LiveProvider.YOUTUBE && !merged.youtubeId) {
        throw new BadRequestException(
          'A YouTube channel needs a video or channel id before it can be enabled',
        );
      }
    }

    if (merged.provider === LiveProvider.YOUTUBE && merged.youtubeId) {
      if (!merged.youtubeIdKind) {
        throw new BadRequestException(
          'Specify whether the YouTube id names a video or a channel',
        );
      }
      const looksLikeChannel = /^UC[A-Za-z0-9_-]{22}$/.test(merged.youtubeId);
      const declaredChannel = merged.youtubeIdKind === YoutubeIdKind.CHANNEL;
      if (looksLikeChannel !== declaredChannel) {
        throw new BadRequestException(
          declaredChannel
            ? 'A channel id starts with UC and is 24 characters long'
            : 'A video id is 11 characters long',
        );
      }
    }

    const channel = await this.prisma.liveChannel.update({
      where: { id },
      data: dto,
    });

    void this.activityLogService
      .log({
        userId,
        action: 'LIVE_CHANNEL_UPDATED',
        targetType: 'LiveChannel',
        targetId: id,
      })
      .catch(() => {});

    return channel;
  }

  async setAirState(
    id: string,
    dto: UpdateAirStateDto,
    userId: string,
  ): Promise<LiveChannel> {
    const existing = await this.prisma.liveChannel.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException('Live channel not found');

    const channel = await this.prisma.liveChannel.update({
      where: { id },
      data: { airState: dto.airState },
    });

    // Logged with both ends of the transition: "who took us off air, and what
    // were we on before" is the first question asked after an incident.
    void this.activityLogService
      .log({
        userId,
        action: 'LIVE_AIR_STATE_CHANGED',
        targetType: 'LiveChannel',
        targetId: id,
        metadata: { from: existing.airState, to: dto.airState },
      })
      .catch(() => {});

    return channel;
  }

  /**
   * Promote a channel to primary.
   *
   * In a transaction because the invariant is "exactly one primary", and the
   * demote-then-promote pair has a window in between where there is none. A
   * concurrent `GET /api/live` landing in that window would report the whole
   * feature unconfigured.
   */
  async setPrimary(id: string, userId: string): Promise<LiveChannel> {
    const channel = await this.prisma.$transaction(async (tx) => {
      const target = await tx.liveChannel.findUnique({ where: { id } });
      if (!target) throw new NotFoundException('Live channel not found');

      await tx.liveChannel.updateMany({
        where: { isPrimary: true, id: { not: id } },
        data: { isPrimary: false },
      });
      return tx.liveChannel.update({
        where: { id },
        data: { isPrimary: true },
      });
    });

    void this.activityLogService
      .log({
        userId,
        action: 'LIVE_CHANNEL_PROMOTED',
        targetType: 'LiveChannel',
        targetId: id,
      })
      .catch(() => {});

    return channel;
  }

  async findProgrammes(query: FindProgrammesQueryDto) {
    const channel = await this.getPrimaryChannelOrThrow();
    const page = query.pageNumber;
    const limit = query.pageSize;

    const where: Prisma.ProgrammeWhereInput = {
      channelId: channel.id,
      ...(query.includeUnpublished ? {} : { isPublished: true }),
      ...(query.from || query.to
        ? {
            startsAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.programme.findMany({
        where,
        orderBy: { startsAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          category: { select: { id: true, slug: true, nameBn: true } },
        },
      }),
      this.prisma.programme.count({ where }),
    ]);

    return {
      items,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Shared validation for create and update. */
  private assertTimes(startsAt: Date, endsAt: Date, until?: Date | null) {
    if (!(endsAt.getTime() > startsAt.getTime())) {
      throw new BadRequestException('A programme must end after it starts');
    }
    if (endsAt.getTime() - startsAt.getTime() > MAX_DURATION_MS) {
      throw new BadRequestException(
        'A programme cannot run longer than 12 hours',
      );
    }
    if (until && until.getTime() < startsAt.getTime()) {
      throw new BadRequestException(
        'The repeat-until date is before the first airing',
      );
    }
  }

  async createProgramme(dto: CreateProgrammeDto, userId: string) {
    const channel = await this.getPrimaryChannelOrThrow();

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    const until = dto.recurrenceUntil ? new Date(dto.recurrenceUntil) : null;
    this.assertTimes(startsAt, endsAt, until);

    const programme = await this.prisma.programme.create({
      data: {
        channelId: channel.id,
        titleBn: dto.titleBn,
        titleEn: dto.titleEn ?? null,
        descriptionBn: dto.descriptionBn ?? null,
        descriptionEn: dto.descriptionEn ?? null,
        hostBn: dto.hostBn ?? null,
        hostEn: dto.hostEn ?? null,
        thumbnailUrl: dto.thumbnailUrl ?? null,
        startsAt,
        endsAt,
        recurrence: dto.recurrence ?? ProgrammeRecurrence.NONE,
        recurrenceUntil: until,
        isRepeat: dto.isRepeat ?? false,
        isPublished: dto.isPublished ?? true,
        categoryId: dto.categoryId ?? null,
      },
    });

    void this.activityLogService
      .log({
        userId,
        action: 'PROGRAMME_CREATED',
        targetType: 'Programme',
        targetId: programme.id,
      })
      .catch(() => {});

    return programme;
  }

  async updateProgramme(id: string, dto: UpdateProgrammeDto, userId: string) {
    const existing = await this.prisma.programme.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Programme not found');

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : existing.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : existing.endsAt;
    const until =
      dto.recurrenceUntil === undefined
        ? existing.recurrenceUntil
        : dto.recurrenceUntil === null
          ? null
          : new Date(dto.recurrenceUntil);
    this.assertTimes(startsAt, endsAt, until);

    const programme = await this.prisma.programme.update({
      where: { id },
      data: {
        ...(dto.titleBn !== undefined ? { titleBn: dto.titleBn } : {}),
        ...(dto.titleEn !== undefined ? { titleEn: dto.titleEn } : {}),
        ...(dto.descriptionBn !== undefined
          ? { descriptionBn: dto.descriptionBn }
          : {}),
        ...(dto.descriptionEn !== undefined
          ? { descriptionEn: dto.descriptionEn }
          : {}),
        ...(dto.hostBn !== undefined ? { hostBn: dto.hostBn } : {}),
        ...(dto.hostEn !== undefined ? { hostEn: dto.hostEn } : {}),
        ...(dto.thumbnailUrl !== undefined
          ? { thumbnailUrl: dto.thumbnailUrl }
          : {}),
        startsAt,
        endsAt,
        ...(dto.recurrence !== undefined ? { recurrence: dto.recurrence } : {}),
        recurrenceUntil: until,
        ...(dto.isRepeat !== undefined ? { isRepeat: dto.isRepeat } : {}),
        ...(dto.isPublished !== undefined
          ? { isPublished: dto.isPublished }
          : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId } : {}),
      },
    });

    void this.activityLogService
      .log({
        userId,
        action: 'PROGRAMME_UPDATED',
        targetType: 'Programme',
        targetId: id,
      })
      .catch(() => {});

    return programme;
  }

  async removeProgramme(id: string, userId: string) {
    const existing = await this.prisma.programme.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Programme not found');

    await this.prisma.programme.delete({ where: { id } });

    void this.activityLogService
      .log({
        userId,
        action: 'PROGRAMME_DELETED',
        targetType: 'Programme',
        targetId: id,
        metadata: { titleBn: existing.titleBn },
      })
      .catch(() => {});

    return { id, deleted: true };
  }
}

// ── Mappers ───────────────────────────────────────────────────────────────

function toOccurrence(
  row: ProgrammeRow,
  startMs: number,
  endMs: number,
): ProgrammeOccurrence {
  const startsAt = new Date(startMs).toISOString();
  return {
    // Stable for a given airing, so a client list keyed on it does not
    // remount every poll.
    occurrenceId: `${row.id}:${startsAt}`,
    programmeId: row.id,
    titleBn: row.titleBn,
    titleEn: row.titleEn,
    descriptionBn: row.descriptionBn,
    descriptionEn: row.descriptionEn,
    hostBn: row.hostBn,
    hostEn: row.hostEn,
    thumbnailUrl: row.thumbnailUrl,
    startsAt,
    endsAt: new Date(endMs).toISOString(),
    isRepeat: row.isRepeat,
    categorySlug: row.category?.slug ?? null,
  };
}

/**
 * The other provider's settings are nulled out on the way to the browser.
 *
 * An editor who switches from YouTube to HLS leaves a stale `youtubeId` in the
 * row; shipping it would let a client pick the wrong source, and the failure
 * would look like "the player sometimes shows last month's stream".
 */
function toStreamView(channel: LiveChannel): LiveStreamView {
  const isHls = channel.provider === LiveProvider.HLS;
  return {
    slug: channel.slug,
    titleBn: channel.titleBn,
    titleEn: channel.titleEn,
    descriptionBn: channel.descriptionBn,
    descriptionEn: channel.descriptionEn,
    provider: channel.provider,
    hlsUrl: isHls ? channel.hlsUrl : null,
    youtubeId: isHls ? null : channel.youtubeId,
    youtubeIdKind: isHls ? null : channel.youtubeIdKind,
    captionsUrl: channel.captionsUrl,
    captionsLang: channel.captionsLang,
    posterUrl: channel.posterUrl,
    posterAltBn: channel.posterAltBn,
    posterAltEn: channel.posterAltEn,
    offAirNoticeBn: channel.offAirNoticeBn,
    offAirNoticeEn: channel.offAirNoticeEn,
  };
}
