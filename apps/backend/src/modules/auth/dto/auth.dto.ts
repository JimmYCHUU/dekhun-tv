import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { IsStrongPassword } from './password.decorator.js';

/** POST /auth/login — email + password credentials */
export class LoginDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  password!: string;
}

/** POST /auth/refresh — refresh token rotation */
export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

/** POST /auth/forgot-password — request OTP via email */
export class ForgotPasswordDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;
}

/** POST /auth/reset-password — verify OTP and set new password */
export class ResetPasswordDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  otp!: string;

  // Held to the same policy as the other password-setting routes; a weaker
  // rule here would let anyone bypass it simply by going through a reset.
  @IsStrongPassword()
  newPassword!: string;
}

/**
 * POST /auth/logout — revoke refresh tokens.
 * Omit `refreshToken` to sign out of every device; pass one to sign out of
 * just that device.
 */
export class LogoutDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  refreshToken?: string;
}

/** PATCH /auth/change-password — a signed-in user changes their own password */
export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @IsStrongPassword()
  newPassword!: string;
}
