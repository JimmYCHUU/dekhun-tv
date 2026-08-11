import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { Role } from '@prisma/client';
import { IsStrongPassword } from '../../auth/dto/index.js';

/** POST /admin/users — onboard a newsroom account (SUPER_ADMIN only) */
export class CreateUserDto {
  @IsString()
  @IsNotEmpty()
  // Mirrors users.name VarChar(255); a longer value would fail at the database
  // with a P2000 instead of a field-level validation message.
  @MaxLength(255)
  name!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsEnum(Role, { message: 'role must be REPORTER, EDITOR, or SUPER_ADMIN' })
  role!: Role;

  @IsStrongPassword()
  password!: string;
}
