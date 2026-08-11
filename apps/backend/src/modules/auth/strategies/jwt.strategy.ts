import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { RedisService } from '../redis.service.js';
import {
  AUTH_USER_CACHE_TTL,
  authUserCacheKey,
  type AuthUserSnapshot,
} from '../auth-cache.js';
import type { JwtPayload } from '../interfaces/index.js';

/**
 * Passport JWT strategy — validates RS256-signed access tokens.
 * Extracts the Bearer token from the Authorization header and
 * verifies it against the JWT_SECRET.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  private readonly logger = new Logger(JwtStrategy.name);

  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {
    const secret = configService.getOrThrow<string>('JWT_SECRET');

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  /**
   * Called after token verification succeeds.
   * The returned object is attached to request.user.
   *
   * A valid signature only proves the token was ours when it was issued. The
   * role and the account status are baked into it for 8 hours, so trusting the
   * payload alone meant a demoted SUPER_ADMIN kept full rights and a
   * deactivated account kept working for the rest of that window. Re-read the
   * user instead and reject anything that no longer matches.
   */
  async validate(payload: JwtPayload): Promise<JwtPayload> {
    const user = await this.loadUser(payload.sub);

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or no longer exists');
    }

    if (user.role !== payload.role) {
      throw new UnauthorizedException(
        'Your permissions have changed — please sign in again',
      );
    }

    return {
      sub: payload.sub,
      email: user.email,
      role: user.role,
    };
  }

  /**
   * Read the user's authorisation snapshot, cached for a few seconds.
   *
   * Redis is an optimisation here and never a gate: if it is unreachable we
   * fall through to Postgres, because an authentication path that fails closed
   * on a cache outage locks the whole newsroom out.
   */
  private async loadUser(userId: string): Promise<AuthUserSnapshot | null> {
    const cacheKey = authUserCacheKey(userId);

    try {
      const cached = await this.redis.get(cacheKey);
      if (cached !== null) {
        return JSON.parse(cached) as AuthUserSnapshot | null;
      }
    } catch (error) {
      this.logger.warn(
        `Auth cache read failed, falling back to the database: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, role: true, isActive: true },
    });

    const snapshot: AuthUserSnapshot | null = user
      ? { email: user.email, role: user.role, isActive: user.isActive }
      : null;

    // Misses are cached too — otherwise a token bearing a deleted user's id
    // hits Postgres on every single request.
    try {
      await this.redis.set(
        cacheKey,
        JSON.stringify(snapshot),
        AUTH_USER_CACHE_TTL,
      );
    } catch {
      // Best-effort: a failed cache write must not fail the request.
    }

    return snapshot;
  }
}
