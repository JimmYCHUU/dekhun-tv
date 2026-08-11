import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

/**
 * Single exception filter for the whole API.
 *
 * Two problems it solves at once:
 *
 * 1. **Prisma errors were surfacing as 500s.** A duplicate slug, a bad foreign
 *    key, or an update against a missing row are all client errors, but with no
 *    filter registered they reached the client as opaque 500s — around ten
 *    distinct cases across the modules.
 *
 * 2. **Error responses ignored the response contract.** CLAUDE.md specifies
 *    `{ data, error, meta }` for every response. Success paths built that shape
 *    by hand in ~25 places; every error path emitted Nest's default
 *    `{ statusCode, message, error }` instead.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const { status, message } = this.resolve(exception);

    // 5xx means we did something wrong — keep the stack. 4xx is the client's
    // problem and would only be log noise at scale.
    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} → ${status}: ${message}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    response.status(status).json({
      data: null,
      error: message,
      meta: null,
    });
  }

  private resolve(exception: unknown): { status: number; message: string } {
    if (exception instanceof HttpException) {
      const res = exception.getResponse();
      // class-validator returns `message` as an array of failures; join it so
      // the contract's `error` field stays a string.
      const message =
        typeof res === 'string'
          ? res
          : Array.isArray((res as { message?: unknown }).message)
            ? ((res as { message: string[] }).message).join('; ')
            : ((res as { message?: string }).message ?? exception.message);

      return { status: exception.getStatus(), message };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      return this.resolvePrisma(exception);
    }

    if (exception instanceof Prisma.PrismaClientValidationError) {
      return { status: HttpStatus.BAD_REQUEST, message: 'Invalid query parameters' };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      // Never echo an unknown error's message to the client — it can carry
      // connection strings, file paths or SQL.
      message: 'Internal server error',
    };
  }

  private resolvePrisma(
    exception: Prisma.PrismaClientKnownRequestError,
  ): { status: number; message: string } {
    const target = this.describeTarget(exception);

    switch (exception.code) {
      case 'P2002': // unique constraint violation
        return {
          status: HttpStatus.CONFLICT,
          message: target
            ? `A record with this ${target} already exists`
            : 'A record with these values already exists',
        };

      case 'P2003': // foreign key constraint failed
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Referenced record does not exist',
        };

      case 'P2025': // record required but not found
        return {
          status: HttpStatus.NOT_FOUND,
          message: 'Record not found',
        };

      case 'P2014': // required relation violation
        return {
          status: HttpStatus.CONFLICT,
          message: 'Cannot complete: other records depend on this one',
        };

      case 'P2000': // value too long for column
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'A supplied value is too long',
        };

      default:
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Database error',
        };
    }
  }

  /** Extract the offending field name from a Prisma constraint error. */
  private describeTarget(
    exception: Prisma.PrismaClientKnownRequestError,
  ): string | null {
    const target = (exception.meta as { target?: unknown } | undefined)?.target;
    if (Array.isArray(target)) return target.join(', ');
    if (typeof target === 'string') return target;
    return null;
  }
}
