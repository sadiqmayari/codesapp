import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { hidesProfit, stripProfit } from '../auth/profit';

/** Growth answers without cost and profit for people whose role doesn't include them. */
@Injectable()
export class HideProfitInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!hidesProfit(ctx.switchToHttp().getRequest().user)) return next.handle();
    return next.handle().pipe(map((v) => stripProfit(v)));
  }
}
