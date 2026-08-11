import { applyDecorators } from '@nestjs/common';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Minimum length for any password this API accepts (SRS §8.2). */
export const MIN_PASSWORD_LENGTH = 12;

/**
 * bcrypt hashes at most the first 72 bytes of input and silently ignores the
 * rest, so a longer password is not actually stronger — and rejecting it here
 * is clearer than accepting a value we only partly honour.
 */
const MAX_PASSWORD_LENGTH = 72;

/**
 * Composed password policy, shared by every endpoint that sets a password so
 * the rules cannot drift apart between the admin-create, self-change and
 * reset flows.
 */
export function IsStrongPassword(): PropertyDecorator {
  return applyDecorators(
    IsString(),
    MinLength(MIN_PASSWORD_LENGTH, {
      message: `password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    }),
    MaxLength(MAX_PASSWORD_LENGTH, {
      message: `password must not exceed ${MAX_PASSWORD_LENGTH} characters`,
    }),
    Matches(/[a-z]/, {
      message: 'password must contain a lowercase letter',
    }),
    Matches(/[A-Z]/, {
      message: 'password must contain an uppercase letter',
    }),
    Matches(/\d/, { message: 'password must contain a digit' }),
    Matches(/[^A-Za-z0-9]/, {
      message: 'password must contain a symbol',
    }),
  );
}
