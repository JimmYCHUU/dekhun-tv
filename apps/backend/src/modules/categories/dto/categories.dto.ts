import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Editor-supplied slug. Optional — omit it and one is derived from the name.
 *
 * This field must exist on the DTO even though it is optional: the global
 * ValidationPipe runs with `forbidNonWhitelisted: true`, and the admin edit
 * form always sends `slug` (it pre-populates the field from the record).
 * Without it declared here, every category edit is rejected with a 400.
 */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MESSAGE =
  'slug must be lowercase alphanumeric words separated by single hyphens';

export class CreateCategoryDto {
  @IsString()
  @IsNotEmpty()
  nameBn!: string;

  @IsString()
  @IsOptional()
  nameEn?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  slug?: string;
}

export class UpdateCategoryDto {
  @IsString()
  @IsOptional()
  nameBn?: string;

  @IsString()
  @IsOptional()
  nameEn?: string;

  @IsUUID()
  @IsOptional()
  parentId?: string | null;

  @IsString()
  @IsOptional()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: SLUG_MESSAGE })
  slug?: string;
}
