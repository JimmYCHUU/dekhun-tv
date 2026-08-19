/** Standard API response shape matching backend { data, error, meta } */
export interface ApiResponse<T> {
  data: T;
  error: string | null;
  meta: PaginationMeta | null;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Article status enum matching Prisma ArticleStatus */
export type ArticleStatus = 'DRAFT' | 'PENDING' | 'PUBLISHED' | 'SCHEDULED' | 'ARCHIVED';

/** User role enum matching Prisma Role */
export type UserRole = 'REPORTER' | 'EDITOR' | 'SUPER_ADMIN';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive?: boolean;
  avatarUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Category {
  id: string;
  nameBn: string;
  nameEn?: string;
  slug: string;
  parentId?: string;
  parent?: Category;
  children?: Category[];
}

export interface Tag {
  id: string;
  nameBn: string;
  nameEn?: string;
  slug: string;
  /** Only present on the list endpoint, which aggregates it. */
  _count?: { articleTags: number };
}

export interface Article {
  id: string;
  slug: string;
  titleBn: string;
  titleEn?: string;
  subHeadline?: string;
  /** English standfirst — previously subHeadline was single-language, so the
      English site showed a Bengali deck under an English headline. */
  subHeadlineEn?: string;
  bodyBn?: Record<string, unknown>;
  bodyEn?: Record<string, unknown>;
  featuredImageUrl?: string;
  featuredImageAltBn?: string;
  featuredImageAltEn?: string;
  featuredImageCaptionBn?: string;
  featuredImageCaptionEn?: string;
  featuredImageCredit?: string;
  /** Video, for the broadcast side of the product. */
  videoUrl?: string;
  videoThumbnailUrl?: string;
  videoDurationSec?: number;
  categoryId: string;
  authorId: string;
  status: ArticleStatus;
  isBreaking: boolean;
  viewsCount: number;
  seoTitle?: string;
  seoDescription?: string;
  seoTitleEn?: string;
  seoDescriptionEn?: string;
  publishedAt?: string;
  scheduledAt?: string;
  createdAt: string;
  updatedAt: string;
  category: Category;
  author: Pick<User, 'id' | 'name' | 'avatarUrl'>;
  articleTags?: { tag: Tag; tagId: string }[];
}

export interface Media {
  id: string;
  filename: string;
  url: string;
  type: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
  uploader: Pick<User, 'id' | 'name'>;
}

export interface Notification {
  id: string;
  title: string;
  body?: string;
  articleId?: string;
  sentBy: string;
  recipientCount: number;
  sentAt: string;
  article?: Pick<Article, 'id' | 'slug' | 'titleBn'>;
  sender: Pick<User, 'id' | 'name'>;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: User;
}

// ─── Live TV ────────────────────────────────────────────────────────────────

export type LiveProvider = 'HLS' | 'YOUTUBE';
export type YoutubeIdKind = 'VIDEO' | 'CHANNEL';
export type LiveAirState = 'AUTO' | 'FORCE_ON' | 'FORCE_OFF';
export type ProgrammeRecurrence = 'NONE' | 'DAILY' | 'WEEKLY';

/**
 * One projected airing.
 *
 * Deliberately distinct from `Programme` below. A daily slot is a single row
 * that yields one occurrence per day; conflating the two is how a schedule UI
 * ends up letting an editor "edit tomorrow's 19:00 bulletin" and silently
 * changing every future airing.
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
  startsAt: string;
  endsAt: string;
  isRepeat: boolean;
  categorySlug: string | null;
}

/** The editable schedule row, as the CMS sees it. */
export interface Programme {
  id: string;
  channelId: string;
  titleBn: string;
  titleEn: string | null;
  descriptionBn: string | null;
  descriptionEn: string | null;
  hostBn: string | null;
  hostEn: string | null;
  thumbnailUrl: string | null;
  startsAt: string;
  endsAt: string;
  recurrence: ProgrammeRecurrence;
  recurrenceUntil: string | null;
  isRepeat: boolean;
  isPublished: boolean;
  categoryId: string | null;
  category?: { id: string; slug: string; nameBn: string } | null;
}

export interface LiveStream {
  slug: string;
  titleBn: string;
  titleEn: string | null;
  descriptionBn: string | null;
  descriptionEn: string | null;
  provider: LiveProvider;
  hlsUrl: string | null;
  youtubeId: string | null;
  youtubeIdKind: YoutubeIdKind | null;
  captionsUrl: string | null;
  captionsLang: string | null;
  posterUrl: string | null;
  posterAltBn: string | null;
  posterAltEn: string | null;
  offAirNoticeBn: string | null;
  offAirNoticeEn: string | null;
}

export interface LiveState {
  stream: LiveStream | null;
  isOnAir: boolean;
  airState: LiveAirState;
  nowPlaying: ProgrammeOccurrence | null;
  upNext: ProgrammeOccurrence[];
  nextTransitionAt: string | null;
  serverTime: string;
}

/** The admin channel row, which carries fields the public view strips. */
export interface LiveChannel extends LiveStream {
  id: string;
  isEnabled: boolean;
  airState: LiveAirState;
  isPrimary: boolean;
}
