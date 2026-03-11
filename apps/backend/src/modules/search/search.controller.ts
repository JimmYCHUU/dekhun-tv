import { Controller, Get, Query } from '@nestjs/common';
import { SearchService } from './search.service.js';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /**
   * GET /api/search?q=&category=&lang=&from=&to=&page=&limit=
   * Public full-text search across all published articles.
   */
  @Get()
  async search(
    @Query('q') q: string,
    @Query('category') category?: string,
    @Query('lang') lang?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const result = await this.searchService.search({
      q: q || '',
      category,
      lang: lang === 'bn' || lang === 'en' ? lang : undefined,
      from,
      to,
      page: page ? parseInt(page, 10) : undefined,
      limit: limit ? parseInt(limit, 10) : undefined,
    });

    return {
      data: result.hits,
      error: null,
      meta: result.meta,
    };
  }
}
