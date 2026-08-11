import {
  Injectable,
  Logger,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ActivityLogService } from '../activity-log/activity-log.service.js';
import { AuthService } from '../auth/auth.service.js';
import { RedisService } from '../auth/redis.service.js';
import { authUserCacheKey } from '../auth/auth-cache.js';
import type { CreateUserDto } from './dto/index.js';

/**
 * The only shape a user is ever returned in. Kept in one place so no query can
 * quietly start leaking `passwordHash` into an API response.
 */
const USER_PUBLIC_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  avatarUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly activityLogService: ActivityLogService,
    private readonly authService: AuthService,
    private readonly redisService: RedisService,
  ) {}

  /** List all users with pagination */
  async findAll(params: { page: number; limit: number; search?: string }) {
    const { page, limit } = params;
    const skip = (page - 1) * limit;

    const where = params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: 'insensitive' as const } },
            { email: { contains: params.search, mode: 'insensitive' as const } },
          ],
        }
      : {};

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: USER_PUBLIC_SELECT,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Create a user account (SUPER_ADMIN only) */
  async create(dto: CreateUserDto, actorId: string) {
    const passwordHash = await this.authService.hashPassword(dto.password);

    // A duplicate email raises Prisma P2002, which the global exception filter
    // already turns into a 409 — no need to pre-check and race with it.
    const created = await this.prisma.user.create({
      data: {
        name: dto.name,
        email: dto.email,
        role: dto.role,
        passwordHash,
      },
      select: USER_PUBLIC_SELECT,
    });

    this.activityLogService
      .log({
        userId: actorId,
        action: 'USER_CREATED',
        targetType: 'User',
        targetId: created.id,
        metadata: { email: created.email, role: created.role },
      })
      .catch(() => {});

    return created;
  }

  /** Change a user's role (SUPER_ADMIN only) */
  async updateRole(
    targetUserId: string,
    newRole: Role,
    actorId: string,
  ) {
    // Prevent self-demotion
    if (targetUserId === actorId) {
      throw new ForbiddenException('Cannot change your own role');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, role: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { role: newRole },
      select: USER_PUBLIC_SELECT,
    });

    // The old role is baked into their access token and into any refresh token
    // they could trade for a new one, so the demotion only bites once both are
    // gone.
    await this.revokeSessions(targetUserId);

    // Fire-and-forget: the role change has already committed, and failing the
    // request over a failed audit insert tells the client the opposite of what
    // actually happened.
    this.activityLogService
      .log({
        userId: actorId,
        action: 'USER_ROLE_CHANGED',
        targetType: 'User',
        targetId: targetUserId,
        metadata: { oldRole: user.role, newRole },
      })
      .catch(() => {});

    return updated;
  }

  /** Toggle a user's active status (SUPER_ADMIN only) */
  async updateStatus(
    targetUserId: string,
    isActive: boolean,
    actorId: string,
  ) {
    // Prevent self-deactivation
    if (targetUserId === actorId) {
      throw new ForbiddenException('Cannot deactivate your own account');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, role: true },
    });
    if (!user) throw new NotFoundException('User not found');

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: { isActive },
      select: USER_PUBLIC_SELECT,
    });

    // Also drops the refresh keys a deactivated account leaves behind, which
    // would otherwise sit in Redis for the rest of their 30-day TTL.
    await this.revokeSessions(targetUserId);

    this.activityLogService
      .log({
        userId: actorId,
        action: isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        targetType: 'User',
        targetId: targetUserId,
        metadata: { userName: user.name },
      })
      .catch(() => {});

    return updated;
  }

  /**
   * Drop the user's cached auth snapshot and every refresh token they hold, so
   * a privilege or status change applies on their next request.
   *
   * Redis being unreachable must not fail an update that has already
   * committed: the refresh tokens live in that same Redis and are therefore
   * unusable too, and JwtStrategy falls back to reading the (already updated)
   * database row.
   */
  private async revokeSessions(userId: string): Promise<void> {
    try {
      await this.redisService.del(authUserCacheKey(userId));
      await this.redisService.delByPattern(`refresh:${userId}:*`);
    } catch (error) {
      this.logger.error(
        `Could not revoke sessions for user ${userId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
