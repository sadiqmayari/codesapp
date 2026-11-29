import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { CacheService } from '../services/cache.service';
import { clientIp } from '../utils/ip-match';

/**
 * Per-IP rate limit for public endpoints (signup, login, password reset,
 * resend link, public leads). No new dependency: a fixed-window counter in the
 * in-process cache. HTTP only reaches the ONE web container, so in-process is
 * enough. Use: @UseGuards(RateLimitGuard) @RateLimit('login', 10, 600)
 */
export const RATE_LIMIT_KEY = 'rate_limit';

export interface RateLimitRule {
  name: string;
  limit: number;
  windowSec: number;
}

export const RateLimit = (name: string, limit: number, windowSec: number) =>
  SetMetadata(RATE_LIMIT_KEY, { name, limit, windowSec } as RateLimitRule);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly cache: CacheService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const rule = this.reflector.get<RateLimitRule>(RATE_LIMIT_KEY, context.getHandler());
    if (!rule) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const ip = clientIp(req) || 'unknown';
    const windowId = Math.floor(Date.now() / (rule.windowSec * 1000));
    const key = `rl:${rule.name}:${ip}:${windowId}`;
    const n = (this.cache.get<number>(key) ?? 0) + 1;
    this.cache.set(key, n, rule.windowSec + 5);
    if (n > rule.limit) {
      throw new HttpException(
        {
          message: 'Too many attempts. Please wait a few minutes and try again.',
          code: 'RATE_LIMITED',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
