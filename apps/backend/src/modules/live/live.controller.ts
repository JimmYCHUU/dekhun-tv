import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import { LiveService } from './live.service.js';
import { CacheService } from '../cache/cache.service.js';
import {
  CreateProgrammeDto,
  FindProgrammesQueryDto,
  ScheduleQueryDto,
  UpdateAirStateDto,
  UpdateLiveChannelDto,
  UpdateProgrammeDto,
} from './dto/index.js';
import { JwtAuthGuard, RolesGuard } from '../auth/guards/index.js';
import { CurrentUser, Roles } from '../auth/decorators/index.js';
import type { JwtPayload } from '../auth/interfaces/index.js';
import { DAY_MS, dhakaDateKey, dhakaDayStartUtcMs } from './dhaka-time.util.js';
import type { LiveState, LiveStateCached } from './live.types.js';

const CACHE_KEY_LIVE = 'live:state';
const CACHE_PREFIX_SCHEDULE = 'live:schedule:';
/** Floor, so a burst near a handover still collapses onto one query. */
const TTL_MIN = 5;
/** Ceiling mid-programme, when nothing can change for an hour. */
const TTL_MAX = 30;
const TTL_SCHEDULE = 300;
/** Days a single schedule request may span. */
const MAX_SCHEDULE_DAYS = 7;

/**
 * TTL derived from the payload rather than fixed.
 *
 * A flat 30s TTL is wrong in the one moment that matters: the second a
 * programme ends. Clamping to the time remaining means a cached body can never
 * outlive the handover it describes — mid-programme it caches for the full 30
 * seconds, and in the last few seconds before a change it shrinks on its own.
 */
function ttlFor(state: LiveStateCached, nowMs: number): number {
  if (!state.nextTransitionAt) return TTL_MAX;
  const remaining = Math.floor(
    (Date.parse(state.nextTransitionAt) - nowMs) / 1000,
  );
  return Math.min(TTL_MAX, Math.max(TTL_MIN, remaining));
}

// ─── PUBLIC ────────────────────────────────────────────

/**
 * Exempt from the global throttler, for a different reason than the article
 * endpoints.
 *
 * Those are server-rendered, so all their traffic arrives from one origin (the
 * frontend container). This one is polled directly by browsers. It is still
 * exempt because carrier-grade NAT puts very large numbers of Bangladeshi
 * readers behind a single address, and a 300/min per-IP bucket would 429 a
 * shared exit node long before it stopped anything worth stopping. The cost
 * ceiling is one Redis GET, collapsed per process by the in-flight map in
 * `CacheService`.
 */
@SkipThrottle()
@Controller('live')
export class LivePublicController {
  constructor(
    private readonly liveService: LiveService,
    private readonly cache: CacheService,
  ) {}

  /** GET /api/live */
  @Get()
  async getLive() {
    const now = new Date();
    const nowMs = now.getTime();

    // Read-then-set rather than `getOrSet`, because the TTL is a function of
    // the value and `getOrSet` needs it up front.
    let state = await this.cache.get<LiveStateCached>(CACHE_KEY_LIVE);
    if (state === null) {
      state = await this.liveService.getLiveState(now);
      await this.cache.set(CACHE_KEY_LIVE, state, ttlFor(state, nowMs));
    }

    const payload: LiveState = { ...state, serverTime: now.toISOString() };
    return { data: payload, error: null, meta: null };
  }

  /** GET /api/live/schedule?date=YYYY-MM-DD&days=1 */
  @Get('schedule')
  async getSchedule(@Query() query: ScheduleQueryDto) {
    const dateKey = query.date ?? dhakaDateKey(Date.now());
    const days = Math.min(query.days ?? 1, MAX_SCHEDULE_DAYS);

    const startMs = dhakaDayStartUtcMs(dateKey);
    const endMs = startMs + days * DAY_MS;

    const key = `${CACHE_PREFIX_SCHEDULE}${dateKey}:${days}`;
    const occurrences = await this.cache.getOrSet(key, TTL_SCHEDULE, () =>
      this.liveService.getSchedule(startMs, endMs),
    );

    return {
      data: occurrences,
      error: null,
      meta: { date: dateKey, days },
    };
  }
}

// ─── ADMIN ─────────────────────────────────────────────

@Controller('admin/live')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('EDITOR' as Role, 'SUPER_ADMIN' as Role)
export class LiveAdminController {
  constructor(
    private readonly liveService: LiveService,
    private readonly cache: CacheService,
  ) {}

  /**
   * Every mutation calls this. `setAirState` is the latency-critical one — an
   * editor forcing the channel on air during breaking news should not wait out
   * a stale cache entry.
   */
  private async bustLiveCaches(): Promise<void> {
    await Promise.all([
      this.cache.del(CACHE_KEY_LIVE),
      this.cache.delByPrefix(CACHE_PREFIX_SCHEDULE),
    ]);
  }

  @Get('channel')
  async getChannel() {
    const channel = await this.liveService.getPrimaryChannelOrThrow();
    return { data: channel, error: null, meta: null };
  }

  @Get('channels')
  async listChannels() {
    const channels = await this.liveService.findChannels();
    return { data: channels, error: null, meta: null };
  }

  @Put('channel/:id')
  async updateChannel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLiveChannelDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const channel = await this.liveService.updateChannel(id, dto, user.sub);
    await this.bustLiveCaches();
    return { data: channel, error: null, meta: null };
  }

  @Patch('channel/:id/air')
  async setAirState(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAirStateDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const channel = await this.liveService.setAirState(id, dto, user.sub);
    await this.bustLiveCaches();
    return { data: channel, error: null, meta: null };
  }

  @Patch('channel/:id/primary')
  @Roles('SUPER_ADMIN' as Role)
  async setPrimary(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const channel = await this.liveService.setPrimary(id, user.sub);
    await this.bustLiveCaches();
    return { data: channel, error: null, meta: null };
  }

  @Get('programmes')
  async findProgrammes(@Query() query: FindProgrammesQueryDto) {
    const { items, meta } = await this.liveService.findProgrammes(query);
    return { data: items, error: null, meta };
  }

  @Post('programmes')
  async createProgramme(
    @Body() dto: CreateProgrammeDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const programme = await this.liveService.createProgramme(dto, user.sub);
    await this.bustLiveCaches();
    return { data: programme, error: null, meta: null };
  }

  @Put('programmes/:id')
  async updateProgramme(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProgrammeDto,
    @CurrentUser() user: JwtPayload,
  ) {
    const programme = await this.liveService.updateProgramme(id, dto, user.sub);
    await this.bustLiveCaches();
    return { data: programme, error: null, meta: null };
  }

  @Delete('programmes/:id')
  async removeProgramme(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    const result = await this.liveService.removeProgramme(id, user.sub);
    await this.bustLiveCaches();
    return { data: result, error: null, meta: null };
  }
}
