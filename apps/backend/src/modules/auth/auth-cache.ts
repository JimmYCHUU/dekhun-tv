/**
 * Redis-backed cache of the authorisation-relevant fields of a user.
 *
 * JwtStrategy re-reads these on every authenticated request so that a demotion
 * or deactivation applies immediately instead of when the 8-hour access token
 * expires. Postgres cannot absorb that read per request, hence the cache; the
 * TTL is deliberately short so a stale privilege lasts seconds, not hours.
 */
export const AUTH_USER_CACHE_TTL = 30;

/** Redis key holding the cached snapshot for one user. */
export function authUserCacheKey(userId: string): string {
  return `auth-user:${userId}`;
}

/** The fields JwtStrategy needs to authorise a request. */
export interface AuthUserSnapshot {
  email: string;
  role: string;
  isActive: boolean;
}
