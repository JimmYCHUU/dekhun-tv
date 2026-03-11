import { IsEnum } from 'class-validator';
import { Role } from '@prisma/client';

export class UpdateUserRoleDto {
  @IsEnum(Role, { message: 'role must be REPORTER, EDITOR, or SUPER_ADMIN' })
  role: Role;
}
