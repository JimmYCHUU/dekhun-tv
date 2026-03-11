import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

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

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  newPassword!: string;
}
