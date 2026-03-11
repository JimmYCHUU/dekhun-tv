import { Test, TestingModule } from '@nestjs/testing';
import { UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RedisService } from './redis.service.js';
import * as bcrypt from 'bcrypt';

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
});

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
      redis.get.mockResolvedValue('123456');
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
      redis.get.mockResolvedValue('123456');

      await expect(
        service.resetPassword({
          email: 'editor@dekhun.tv',
          otp: '999999',
          newPassword: 'NewStr0ng@Pass!',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException for expired OTP', async () => {
      redis.get.mockResolvedValue(null); // Expired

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
