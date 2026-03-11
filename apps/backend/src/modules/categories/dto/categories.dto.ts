import { IsString, IsNotEmpty, IsOptional, IsUUID } from 'class-validator';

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
}
