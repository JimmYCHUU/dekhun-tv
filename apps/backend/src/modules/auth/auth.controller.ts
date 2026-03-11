import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service.js';
import {
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/index.js';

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
