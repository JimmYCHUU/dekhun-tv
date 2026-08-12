/**
 * Wire shapes for the live endpoints.
 *
 * Both languages travel in every payload and the client picks. Splitting the
 * cache by locale would double the key-space for a ~2KB body whose underlying
 * query is locale-agnostic, and the on-air state is the one thing on the site
 * that must not be served stale because a reader switched language.
 */

export type LiveProviderName = 'HLS' | 'YOUTUBE';
export type YoutubeIdKindName = 'VIDEO' | 'CHANNEL';
export type LiveAirStateName = 'AUTO' | 'FORCE_ON' | 'FORCE_OFF';

/**
 * One projected airing of a programme.
 *
 * Distinct from the `Programme` row: a daily slot is a single row that yields
 * one of these per day. `occurrenceId` is stable for a given airing so a client
 * can key a list on it across polls.
 */
export interface ProgrammeOccurrence {
  occurrenceId: string;
  programmeId: string;
  titleBn: string;
  titleEn: string | null;
  descriptionBn: string | null;
  descriptionEn: string | null;
  hostBn: string | null;
  hostEn: string | null;
  thumbnailUrl: string | null;
  /** ISO 8601, UTC. */
  startsAt: string;
  endsAt: string;
  isRepeat: boolean;
  categorySlug: string | null;
}

export interface LiveStreamView {
  slug: string;
  titleBn: string;
  titleEn: string | null;
  descriptionBn: string | null;
  descriptionEn: string | null;
  provider: LiveProviderName;
  /** Null unless `provider === 'HLS'`. */
  hlsUrl: string | null;
  /** Null unless `provider === 'YOUTUBE'`. */
  youtubeId: string | null;
  youtubeIdKind: YoutubeIdKindName | null;
  captionsUrl: string | null;
  captionsLang: string | null;
  posterUrl: string | null;
  posterAltBn: string | null;
  posterAltEn: string | null;
  offAirNoticeBn: string | null;
  offAirNoticeEn: string | null;
}

/** The cacheable half: everything derived from data, nothing from "now". */
export interface LiveStateCached {
  stream: LiveStreamView | null;
  isOnAir: boolean;
  airState: LiveAirStateName;
  nowPlaying: ProgrammeOccurrence | null;
  upNext: ProgrammeOccurrence[];
  /**
   * The next instant this payload can change — the end of the current
   * programme, or the start of the next one, whichever comes first. Null when
   * nothing is scheduled.
   *
   * Used twice: the server clamps the cache TTL to it so a cached body can
   * never outlive the handover it describes, and the client derives its poll
   * interval from it so polling is dense only when something is about to
   * happen.
   */
  nextTransitionAt: string | null;
}

/** What the controller returns. */
export interface LiveState extends LiveStateCached {
  /**
   * Stamped per response and never cached. The client draws a progress bar for
   * the current programme from it; a `serverTime` that had been sitting in
   * Redis for 30 seconds would make that bar visibly wrong, and it costs
   * nothing to stamp fresh.
   */
  serverTime: string;
}
