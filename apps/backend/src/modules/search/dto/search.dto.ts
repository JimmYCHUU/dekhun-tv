import { IsString, IsOptional, IsIn, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { PaginationQueryDto } from '../../../common/dto/pagination.dto.js';

/** Longest query we will hand to MeiliSearch — beyond this it is not a search. */
const MAX_QUERY_LENGTH = 200;

/**
 * `?lang=` and `?sort=` arrive as empty strings from URL builders that always
 * set the key. @IsOptional() only skips null/undefined, so without this an
 * empty value would fail @IsIn and 400 a perfectly ordinary request.
 */
const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' ? undefined : value;

export class SearchQueryDto extends PaginationQueryDto {
  @IsString()
  @IsOptional()
  @MaxLength(MAX_QUERY_LENGTH)
  q?: string;

  @IsString()
  @IsOptional()
  @MaxLength(128)
  category?: string;

  @IsIn(['bn', 'en'])
  @IsOptional()
  @Transform(emptyToUndefined)
  lang?: 'bn' | 'en';

  // Kept as a loose string rather than @IsISO8601 so the service owns date
  // parsing (and its end-of-day handling for `to`) in one place.
  @IsString()
  @IsOptional()
  @MaxLength(40)
  from?: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  to?: string;

  /** Result ordering. Defaults to relevance — see SearchService.search(). */
  @IsIn(['relevance', 'newest', 'oldest'])
  @IsOptional()
  @Transform(emptyToUndefined)
  sort?: 'relevance' | 'newest' | 'oldest';
}
