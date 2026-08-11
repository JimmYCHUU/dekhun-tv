import { Controller, Get, Query } from '@nestjs/common';
import { SearchService } from './search.service.js';
import { SearchQueryDto } from './dto/index.js';

// Deliberately *not* @SkipThrottle(): search is the most expensive public read
// and it is called straight from the browser, so the per-IP bucket applies.
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /**
   * GET /api/search?q=&category=&lang=&from=&to=&sort=&page=&limit=
   * Public full-text search across all published articles.
   */
  @Get()
  async search(@Query() query: SearchQueryDto) {
    const result = await this.searchService.search({
      q: query.q ?? '',
      category: query.category,
      lang: query.lang,
      from: query.from,
      to: query.to,
      sort: query.sort,
      page: query.pageNumber,
      limit: query.pageSize,
    });

    return {
      data: result.hits,
      error: null,
      meta: result.meta,
    };
  }
}
