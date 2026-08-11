import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import {
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  LogoutDto,
  ChangePasswordDto,
} from './dto/index.js';
import { JwtAuthGuard } from './guards/index.js';
import { CurrentUser } from './decorators/index.js';
import type { JwtPayload } from './interfaces/index.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /api/auth/login
   * Authenticate with email + password.
   * Returns JWT access token + refresh token.
   * Rate limited: 30 attempts per 15 minutes per IP (development)
   */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 30 } })
  async login(@Body() dto: LoginDto) {
    const result = await this.authService.login(dto);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }

  /**
   * POST /api/auth/refresh
   * Exchange a valid refresh token for a new access token + refresh token.
   * Implements token rotation — the old refresh token is invalidated.
   */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshTokenDto) {
    const result = await this.authService.refresh(dto);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }

  /**
   * POST /api/auth/logout
   * Revokes the caller's refresh tokens — all of them by default, or just the
   * one supplied in the body to sign out of a single device.
   */
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentUser() user: JwtPayload, @Body() dto: LogoutDto) {
    const result = await this.authService.logout(user.sub, dto.refreshToken);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }

  /**
   * PATCH /api/auth/change-password
   * Change your own password. Requires the current password and revokes all
   * refresh tokens on success.
   */
  @Patch('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { ttl: 900_000, limit: 5 } })
  async changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    const result = await this.authService.changePassword(user.sub, dto);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }

  /**
   * POST /api/auth/forgot-password
   * Request a 6-digit OTP sent to the user's email.
   * Always returns 200 to prevent email enumeration.
   */
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 3 } })
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    const result = await this.authService.forgotPassword(dto);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }

  /**
   * POST /api/auth/reset-password
   * Verify OTP and set a new password.
   */
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 900_000, limit: 5 } })
  async resetPassword(@Body() dto: ResetPasswordDto) {
    const result = await this.authService.resetPassword(dto);
    return {
      data: result,
      error: null,
      meta: null,
    };
  }
}
