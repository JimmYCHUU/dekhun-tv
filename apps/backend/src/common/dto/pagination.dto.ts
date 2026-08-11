import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/**
 * Shared pagination query parameters.
 *
 * Every list endpoint previously parsed these by hand:
 *
 *   const pageNum = page ? parseInt(page, 10) : 1;
 *
 * which produced three separate failure modes — `?page=abc` yielded `NaN`
 * (and `NaN ?? 1` does not fall back, because NaN is not nullish) so Prisma
 * received `skip: NaN` and threw a 500; `?page=0` produced a negative skip and
 * threw; and `?limit=1000000` fetched the entire table, including every
 * article body, then cached the result.
 *
 * Binding a DTO to `@Query()` also means the global ValidationPipe's
 * `whitelist`/`forbidNonWhitelisted` finally applies to query strings, which
 * it could not do while the params were loose `@Query('page')` strings.
 */
export class PaginationQueryDto {
  @Type(() => Number)
  @IsInt({ message: 'page must be an integer' })
  @Min(1, { message: 'page must be 1 or greater' })
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt({ message: 'limit must be an integer' })
  @Min(1, { message: 'limit must be 1 or greater' })
  @Max(100, { message: 'limit must not exceed 100' })
  @IsOptional()
  limit?: number;

  /** Page number with the default applied. */
  get pageNumber(): number {
    return this.page ?? 1;
  }

  /** Page size with the default applied. */
  get pageSize(): number {
    return this.limit ?? 20;
  }
}
