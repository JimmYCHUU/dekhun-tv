import { IsString, IsNotEmpty, IsOptional } from 'class-validator';

export class CreateTagDto {
  @IsString()
  @IsNotEmpty()
  nameBn!: string;

  @IsString()
  @IsOptional()
  nameEn?: string;
}

export class UpdateTagDto {
  @IsString()
  @IsOptional()
  nameBn?: string;

  @IsString()
  @IsOptional()
  nameEn?: string;
}
