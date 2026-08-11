import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from './redis.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import type { JwtPayload } from './interfaces/index.js';
import type {
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
} from './dto/index.js';

/** Bcrypt cost factor per SRS §8.2 */
const BCRYPT_ROUNDS = 12;

/** Refresh token TTL: 30 days in seconds */
const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60;

/** OTP TTL: 10 minutes in seconds (SRS §5.1) */
const OTP_TTL = 10 * 60;

/** Access token expiry: 8 hours (SRS §8.2) */
const ACCESS_TOKEN_EXPIRY = '8h';

/** Wrong OTP guesses allowed per account before the code is burned. */
const MAX_OTP_ATTEMPTS = 5;

/**
 * A genuine bcrypt hash of an unguessable random value, compared against when
 * the email is unknown so that login costs the same either way.
 *
 * Generated at module load rather than hardcoded: a hand-written hash risks
 * being malformed, and `bcrypt.compare` against a malformed hash would break
 * every login rather than failing closed.
 */
const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  randomBytes(32).toString('hex'),
  BCRYPT_ROUNDS,
);

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly redisService: RedisService,
    private readonly activityLogService: ActivityLogService,
  ) {}

  // ─── LOGIN ───────────────────────────────────────────

  /**
   * POST /auth/login
   * Validates email + password, returns JWT access token + refresh token.
   */
  async login(dto: LoginDto): Promise<{
    accessToken: string;
    refreshToken: string;
    user: { id: string; name: string; email: string; role: string };
  }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // Always run a bcrypt comparison, even for an unknown email. Returning
    // early would make the "no such user" path ~250ms faster than the
    // wrong-password path (bcrypt cost 12), which is trivially measurable and
    // turns the login endpoint into a user-enumeration oracle. The error
    // message is already uniform; the timing needs to be too.
    const passwordValid = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );

    if (!user || !user.isActive || !passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: ACCESS_TOKEN_EXPIRY,
    });

    // Generate an opaque refresh token and store in Redis
    const tokenId = uuidv4();
    const redisKey = `refresh:${user.id}:${tokenId}`;
    await this.redisService.set(redisKey, user.id, REFRESH_TOKEN_TTL);

    // Return as userId:tokenId so refresh() can reconstruct the Redis key
    const refreshToken = `${user.id}:${tokenId}`;

    this.logger.log(`User ${user.email} logged in successfully`);

    this.activityLogService
      .log({
        userId: user.id,
        action: 'USER_LOGIN',
        targetType: 'User',
        targetId: user.id,
        metadata: { email: user.email },
      })
      .catch(() => {});

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  // ─── REFRESH TOKEN ───────────────────────────────────

  /**
   * POST /auth/refresh
   * Validates the refresh token from Redis, issues new access + refresh tokens.
   * Implements token rotation (old refresh token is invalidated).
   */
  async refresh(dto: RefreshTokenDto): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    // We need to find which user this refresh token belongs to.
    // The token format in Redis is `refresh:{userId}:{token}`.
    // We'll iterate a scan — but for efficiency, we embed the userId
    // inside the refresh token as `{userId}:{uuid}`.
    const parts = dto.refreshToken.split(':');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Invalid refresh token format');
    }

    const [userId, tokenId] = parts;
    const redisKey = `refresh:${userId}:${tokenId}`;

    const storedUserId = await this.redisService.get(redisKey);
    if (!storedUserId || storedUserId !== userId) {
      throw new UnauthorizedException('Refresh token expired or invalid');
    }

    // Invalidate the old refresh token (rotation)
    await this.redisService.del(redisKey);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive');
    }

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: ACCESS_TOKEN_EXPIRY,
    });

    // Issue a new refresh token
    const newTokenId = uuidv4();
    const newRedisKey = `refresh:${user.id}:${newTokenId}`;
    await this.redisService.set(newRedisKey, user.id, REFRESH_TOKEN_TTL);

    const newRefreshToken = `${user.id}:${newTokenId}`;

    return { accessToken, refreshToken: newRefreshToken };
  }

  // ─── LOGOUT ──────────────────────────────────────────

  /**
   * POST /auth/logout
   * Revokes refresh tokens server-side.
   *
   * Clearing localStorage in the browser left the refresh token valid in Redis
   * for its full 30 days, so on a shared newsroom machine the next person to
   * sit down could resume the previous session.
   */
  async logout(
    userId: string,
    refreshToken?: string,
  ): Promise<{ message: string; revoked: number }> {
    if (refreshToken) {
      const parts = refreshToken.split(':');

      // A token is `{userId}:{tokenId}`. Requiring the caller's own id means a
      // logged-in user cannot use this endpoint to knock someone else's device
      // off, which an unchecked key would allow.
      if (parts.length !== 2 || parts[0] !== userId) {
        throw new BadRequestException('Invalid refresh token');
      }

      await this.redisService.del(`refresh:${userId}:${parts[1]}`);
      return { message: 'Logged out on this device.', revoked: 1 };
    }

    const revoked = await this.redisService.delByPattern(`refresh:${userId}:*`);
    return { message: 'Logged out on all devices.', revoked };
  }

  // ─── CHANGE PASSWORD ─────────────────────────────────

  /**
   * PATCH /auth/change-password
   * Lets a signed-in user rotate their own password.
   */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or no longer exists');
    }

    const currentValid = await bcrypt.compare(
      dto.currentPassword,
      user.passwordHash,
    );

    // Re-proving the current password is what stops a borrowed, still-valid
    // access token from being turned into permanent ownership of the account.
    if (!currentValid) {
      throw new UnauthorizedException('Current password is incorrect');
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'New password must differ from the current one',
      );
    }

    const passwordHash = await this.hashPassword(dto.newPassword);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    // Every outstanding refresh token predates the change, including any an
    // attacker holds. Access tokens already issued still run out their 8 hours
    // — there is no denylist — but they can no longer be renewed.
    //
    // Best-effort, because the new hash is already committed: letting a Redis
    // outage surface as a 500 makes the caller retry, and the retry compares
    // their *old* password against the *new* hash and answers "current password
    // is incorrect" — the exact opposite of what happened, with the tokens
    // still unrevoked either way. Log it loudly instead.
    try {
      await this.redisService.delByPattern(`refresh:${user.id}:*`);
    } catch (error) {
      this.logger.error(
        `Password changed for ${user.email} but their refresh tokens could not be revoked: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    this.logger.log(`Password changed for ${user.email}`);

    this.activityLogService
      .log({
        userId: user.id,
        action: 'USER_PASSWORD_CHANGED',
        targetType: 'User',
        targetId: user.id,
      })
      .catch(() => {});

    return {
      message: 'Password changed. Please sign in again on your devices.',
    };
  }

  // ─── FORGOT PASSWORD ─────────────────────────────────

  /**
   * POST /auth/forgot-password
   * Generates a 6-digit OTP, stores it in Redis (10 min TTL),
   * and would send it via email (email sending is a stub for now).
   */
  async forgotPassword(
    dto: ForgotPasswordDto,
  ): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // Always return success to prevent email enumeration
    if (!user || !user.isActive) {
      return { message: 'If the email exists, an OTP has been sent.' };
    }

    // Generate a 6-digit OTP with a CSPRNG. `Math.random()` is not
    // cryptographically secure — V8's xorshift128+ state is recoverable from
    // observed outputs, which would make issued OTPs predictable.
    const otp = randomInt(100000, 1000000).toString();
    const redisKey = `otp:${user.email}`;
    await this.redisService.set(redisKey, otp, OTP_TTL);

    // Reset the attempt counter so a fresh code gets a fresh allowance.
    await this.redisService.del(`otp-attempts:${user.email}`);

    // TODO: Integrate actual email service (e.g. Nodemailer / SendGrid).
    // Until then the OTP is logged for local development ONLY. It must never
    // reach production logs: anyone with log access (docker compose logs, a log
    // aggregator, CI output) could pair it with /auth/reset-password and take
    // over any account.
    if (process.env.NODE_ENV !== 'production') {
      this.logger.warn(
        `[DEV] OTP for ${user.email}: ${otp} (valid for 10 minutes)`,
      );
    } else {
      this.logger.warn(
        `Password reset requested for ${user.email}, but no email transport is configured — the OTP could not be delivered.`,
      );
    }

    return { message: 'If the email exists, an OTP has been sent.' };
  }

  // ─── RESET PASSWORD ──────────────────────────────────

  /**
   * POST /auth/reset-password
   * Verifies the OTP from Redis and updates the user's password.
   */
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const redisKey = `otp:${dto.email}`;
    const attemptsKey = `otp-attempts:${dto.email}`;

    // Per-account attempt cap. The IP-based @Throttle on this route is not
    // sufficient on its own: an attacker rotating IPs would otherwise get
    // unlimited guesses at a 6-digit code for its full 10-minute lifetime,
    // because a wrong guess used to leave the stored OTP untouched.
    const attempts = Number((await this.redisService.get(attemptsKey)) ?? 0);
    if (attempts >= MAX_OTP_ATTEMPTS) {
      await this.redisService.del(redisKey);
      throw new BadRequestException(
        'Too many incorrect attempts. Please request a new code.',
      );
    }

    const storedOtp = await this.redisService.get(redisKey);

    if (!storedOtp || !this.otpMatches(storedOtp, dto.otp)) {
      await this.redisService.set(
        attemptsKey,
        String(attempts + 1),
        OTP_TTL,
      );
      throw new BadRequestException('Invalid or expired OTP');
    }

    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!user || !user.isActive) {
      throw new BadRequestException('User not found');
    }

    // Hash the new password with bcrypt cost 12 (SRS §8.2)
    const hashedPassword = await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: hashedPassword },
    });

    // Invalidate the OTP and its attempt counter
    await this.redisService.del(redisKey);
    await this.redisService.del(attemptsKey);

    // Revoke every outstanding refresh token for this user. Without this, an
    // attacker who had already compromised the account keeps their session
    // after the victim resets their password — which defeats the entire point
    // of the reset.
    await this.redisService.delByPattern(`refresh:${user.id}:*`);

    this.logger.log(`Password reset successful for ${user.email}`);

    return { message: 'Password reset successful. You can now log in.' };
  }

  // ─── HELPERS ──────────────────────────────────────────

  /**
   * Constant-time OTP comparison, so response timing does not reveal how many
   * leading digits of a guess were correct.
   */
  private otpMatches(stored: string, supplied: string): boolean {
    const a = Buffer.from(stored, 'utf8');
    const b = Buffer.from(String(supplied ?? ''), 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  /**
   * Utility: hash a plaintext password.
   * Used by seed scripts and user-invite flows.
   */
  async hashPassword(plaintext: string): Promise<string> {
    return bcrypt.hash(plaintext, BCRYPT_ROUNDS);
  }
}
