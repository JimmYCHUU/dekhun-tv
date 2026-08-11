import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from './redis.service.js';
import * as bcrypt from 'bcrypt';
import { ActivityLogService } from './../activity-log/activity-log.service';

/* ── Mock factories ──────────────────────────────────── */
const TEST_PASSWORD = 'Str0ngP@ssw0rd!';
let hashedPassword: string;

const mockUser = (overrides = {}) => ({
  id: 'user-uuid-1',
  name: 'Test Editor',
  email: 'editor@dekhun.tv',
  passwordHash: hashedPassword,
  role: 'EDITOR',
  isActive: true,
  avatarUrl: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const mockPrisma = () => ({
  user: {
    findUnique: jest.fn(),
    update: jest.fn(),
  },
});

const mockRedis = () => ({
  set: jest.fn().mockResolvedValue(undefined),
  get: jest.fn().mockResolvedValue(null),
  del: jest.fn().mockResolvedValue(undefined),
  delByPattern: jest.fn().mockResolvedValue(0),
});

/**
 * Stub the OTP key and its attempt counter independently.
 *
 * A blanket `get.mockResolvedValue(otp)` also answers the `otp-attempts:` key,
 * so the service reads the OTP digits as an attempt count and trips the
 * per-account lockout. Real Redis keys differ, so the mock must too.
 */
function stubOtp(
  redis: ReturnType<typeof mockRedis>,
  otp: string | null,
  attempts = 0,
) {
  redis.get.mockImplementation((key: string) =>
    Promise.resolve(
      key.startsWith('otp-attempts:') ? String(attempts) : otp,
    ),
  );
}

const mockConfig = () => ({
  get: jest.fn().mockReturnValue('test-jwt-secret'),
  getOrThrow: jest.fn().mockReturnValue('test-jwt-secret'),
});

describe('AuthService', () => {
  let service: AuthService;
  let prisma: ReturnType<typeof mockPrisma>;
  let redis: ReturnType<typeof mockRedis>;
  let jwtService: JwtService;

  beforeAll(async () => {
    hashedPassword = await bcrypt.hash(TEST_PASSWORD, 4); // low cost for speed
  });

  beforeEach(async () => {
    prisma = mockPrisma();
    redis = mockRedis();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: redis },
        {
          provide: ActivityLogService,
          useValue: { log: jest.fn().mockResolvedValue(undefined) },
        },
        { provide: ConfigService, useValue: mockConfig() },
        {
          provide: JwtService,
          useValue: new JwtService({ secret: 'test-jwt-secret' }),
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jwtService = module.get<JwtService>(JwtService);
  });

  afterEach(() => jest.clearAllMocks());

  /* ── LOGIN ───────────────────────────────────────── */

  describe('login()', () => {
    it('should return accessToken, refreshToken, and user on valid credentials', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      const result = await service.login({
        email: 'editor@dekhun.tv',
        password: TEST_PASSWORD,
      });

      expect(result.accessToken).toBeTruthy();
      expect(result.refreshToken).toBeTruthy();
      expect(result.user.email).toBe('editor@dekhun.tv');
      expect(result.user.role).toBe('EDITOR');

      // Verify JWT is valid
      const payload = jwtService.verify(result.accessToken);
      expect(payload.sub).toBe('user-uuid-1');
      expect(payload.role).toBe('EDITOR');
    });

    it('should store refresh token in Redis with 30-day TTL', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      await service.login({
        email: 'editor@dekhun.tv',
        password: TEST_PASSWORD,
      });

      expect(redis.set).toHaveBeenCalledWith(
        expect.stringContaining('refresh:user-uuid-1:'),
        'user-uuid-1',
        30 * 24 * 60 * 60, // 30 days in seconds
      );
    });

    it('should throw UnauthorizedException for wrong password', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      await expect(
        service.login({
          email: 'editor@dekhun.tv',
          password: 'WrongPassword123!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for non-existent email', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({
          email: 'ghost@dekhun.tv',
          password: TEST_PASSWORD,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for inactive user', async () => {
      prisma.user.findUnique.mockResolvedValue(
        mockUser({ isActive: false }),
      );

      await expect(
        service.login({
          email: 'editor@dekhun.tv',
          password: TEST_PASSWORD,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  /* ── REFRESH TOKEN ───────────────────────────────── */

  describe('refresh()', () => {
    it('should return new tokens on valid refresh', async () => {
      redis.get.mockResolvedValue('user-uuid-1');
      prisma.user.findUnique.mockResolvedValue(mockUser());

      const result = await service.refresh({
        refreshToken: 'user-uuid-1:valid-token-id',
      });

      expect(result.accessToken).toBeTruthy();
      expect(result.refreshToken).toBeTruthy();
      // Old token should be deleted (token rotation)
      expect(redis.del).toHaveBeenCalledWith('refresh:user-uuid-1:valid-token-id');
      // New token should be stored
      expect(redis.set).toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for expired refresh token', async () => {
      redis.get.mockResolvedValue(null); // Token expired/missing

      await expect(
        service.refresh({ refreshToken: 'user-uuid-1:expired-token' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('should throw UnauthorizedException for invalid format', async () => {
      await expect(
        service.refresh({ refreshToken: 'invalid-no-colon' }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  /* ── LOGOUT ──────────────────────────────────────── */

  describe('logout()', () => {
    it('should revoke every refresh token when no device token is given', async () => {
      redis.delByPattern.mockResolvedValue(3);

      const result = await service.logout('user-uuid-1');

      expect(redis.delByPattern).toHaveBeenCalledWith('refresh:user-uuid-1:*');
      expect(result.revoked).toBe(3);
    });

    it('should revoke only the supplied device token', async () => {
      const result = await service.logout(
        'user-uuid-1',
        'user-uuid-1:device-token-id',
      );

      expect(redis.del).toHaveBeenCalledWith(
        'refresh:user-uuid-1:device-token-id',
      );
      expect(redis.delByPattern).not.toHaveBeenCalled();
      expect(result.revoked).toBe(1);
    });

    it('should refuse a refresh token belonging to another user', async () => {
      // Otherwise any signed-in user could sign everyone else out.
      await expect(
        service.logout('user-uuid-1', 'user-uuid-2:device-token-id'),
      ).rejects.toThrow(BadRequestException);

      expect(redis.del).not.toHaveBeenCalled();
      expect(redis.delByPattern).not.toHaveBeenCalled();
    });

    it('should reject a malformed refresh token', async () => {
      await expect(
        service.logout('user-uuid-1', 'invalid-no-colon'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  /* ── CHANGE PASSWORD ─────────────────────────────── */

  describe('changePassword()', () => {
    const NEW_PASSWORD = 'An0ther$trongPass!';

    it('should store a hash of the new password and revoke every session', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());
      prisma.user.update.mockResolvedValue(mockUser());

      const result = await service.changePassword('user-uuid-1', {
        currentPassword: TEST_PASSWORD,
        newPassword: NEW_PASSWORD,
      });

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-uuid-1' },
          data: { passwordHash: expect.any(String) },
        }),
      );

      const stored = prisma.user.update.mock.calls[0][0].data.passwordHash;
      expect(stored).not.toBe(NEW_PASSWORD);
      await expect(bcrypt.compare(NEW_PASSWORD, stored)).resolves.toBe(true);

      // Any session an attacker still holds must not survive the change.
      expect(redis.delByPattern).toHaveBeenCalledWith('refresh:user-uuid-1:*');
      expect(result.message).toContain('Password changed');
    });

    it('should throw UnauthorizedException when the current password is wrong', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      await expect(
        service.changePassword('user-uuid-1', {
          currentPassword: 'WrongPassword123!',
          newPassword: NEW_PASSWORD,
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(prisma.user.update).not.toHaveBeenCalled();
      expect(redis.delByPattern).not.toHaveBeenCalled();
    });

    it('should reject reusing the current password', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      await expect(
        service.changePassword('user-uuid-1', {
          currentPassword: TEST_PASSWORD,
          newPassword: TEST_PASSWORD,
        }),
      ).rejects.toThrow(BadRequestException);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException for an inactive account', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser({ isActive: false }));

      await expect(
        service.changePassword('user-uuid-1', {
          currentPassword: TEST_PASSWORD,
          newPassword: NEW_PASSWORD,
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  /* ── FORGOT PASSWORD ─────────────────────────────── */

  describe('forgotPassword()', () => {
    it('should store OTP in Redis with 10-minute TTL for valid email', async () => {
      prisma.user.findUnique.mockResolvedValue(mockUser());

      const result = await service.forgotPassword({
        email: 'editor@dekhun.tv',
      });

      expect(redis.set).toHaveBeenCalledWith(
        'otp:editor@dekhun.tv',
        expect.stringMatching(/^\d{6}$/), // 6-digit OTP
        10 * 60, // 10 minutes
      );
      expect(result.message).toContain('OTP');
    });

    it('should return generic message for non-existent email (no info leak)', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      const result = await service.forgotPassword({
        email: 'ghost@dekhun.tv',
      });

      expect(result.message).toContain('OTP');
      expect(redis.set).not.toHaveBeenCalled();
    });
  });

  /* ── RESET PASSWORD ──────────────────────────────── */

  describe('resetPassword()', () => {
    it('should update password on valid OTP', async () => {
      stubOtp(redis, '123456');
      prisma.user.findUnique.mockResolvedValue(mockUser());
      prisma.user.update.mockResolvedValue(mockUser());

      const result = await service.resetPassword({
        email: 'editor@dekhun.tv',
        otp: '123456',
        newPassword: 'NewStr0ng@Pass!',
      });

      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'user-uuid-1' },
          data: { passwordHash: expect.any(String) },
        }),
      );
      // OTP should be deleted after use
      expect(redis.del).toHaveBeenCalledWith('otp:editor@dekhun.tv');
      expect(result.message).toContain('successful');
    });

    it('should throw BadRequestException for wrong OTP', async () => {
      stubOtp(redis, '123456');

      await expect(
        service.resetPassword({
          email: 'editor@dekhun.tv',
          otp: '999999',
          newPassword: 'NewStr0ng@Pass!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should lock out after too many wrong OTP attempts', async () => {
      stubOtp(redis, '123456', 5);

      await expect(
        service.resetPassword({
          email: 'editor@dekhun.tv',
          otp: '123456',
          newPassword: 'NewStr0ng@Pass!',
        }),
      ).rejects.toThrow(BadRequestException);

      // The code is burned so it cannot be brute-forced for the rest of its TTL.
      expect(redis.del).toHaveBeenCalledWith('otp:editor@dekhun.tv');
    });

    it('should revoke existing refresh tokens after a password reset', async () => {
      stubOtp(redis, '123456');
      prisma.user.findUnique.mockResolvedValue(mockUser());
      prisma.user.update.mockResolvedValue(mockUser());

      await service.resetPassword({
        email: 'editor@dekhun.tv',
        otp: '123456',
        newPassword: 'NewStr0ng@Pass!',
      });

      // Otherwise an attacker who already compromised the account keeps their
      // session after the victim resets the password.
      expect(redis.delByPattern).toHaveBeenCalledWith('refresh:user-uuid-1:*');
    });

    it('should throw BadRequestException for expired OTP', async () => {
      stubOtp(redis, null); // Expired

      await expect(
        service.resetPassword({
          email: 'editor@dekhun.tv',
          otp: '123456',
          newPassword: 'NewStr0ng@Pass!',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
