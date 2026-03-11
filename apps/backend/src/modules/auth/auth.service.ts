import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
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
} from './dto/index.js';

/** Bcrypt cost factor per SRS §8.2 */
const BCRYPT_ROUNDS = 12;

/** Refresh token TTL: 30 days in seconds */
const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60;

/** OTP TTL: 10 minutes in seconds (SRS §5.1) */
const OTP_TTL = 10 * 60;

/** Access token expiry: 8 hours (SRS §8.2) */
const ACCESS_TOKEN_EXPIRY = '8h';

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

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordValid) {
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

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const redisKey = `otp:${user.email}`;
    await this.redisService.set(redisKey, otp, OTP_TTL);

    // TODO: Integrate actual email service (e.g. Nodemailer / SendGrid)
    // For now, log the OTP in development
    this.logger.warn(
      `[DEV] OTP for ${user.email}: ${otp} (valid for 10 minutes)`,
    );

    return { message: 'If the email exists, an OTP has been sent.' };
  }

  // ─── RESET PASSWORD ──────────────────────────────────

  /**
   * POST /auth/reset-password
   * Verifies the OTP from Redis and updates the user's password.
   */
  async resetPassword(dto: ResetPasswordDto): Promise<{ message: string }> {
    const redisKey = `otp:${dto.email}`;
    const storedOtp = await this.redisService.get(redisKey);

    if (!storedOtp || storedOtp !== dto.otp) {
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

    // Invalidate the OTP
    await this.redisService.del(redisKey);

    this.logger.log(`Password reset successful for ${user.email}`);

    return { message: 'Password reset successful. You can now log in.' };
  }

  // ─── HELPERS ──────────────────────────────────────────

  /**
   * Utility: hash a plaintext password.
   * Used by seed scripts and user-invite flows.
   */
  async hashPassword(plaintext: string): Promise<string> {
    return bcrypt.hash(plaintext, BCRYPT_ROUNDS);
  }
}
