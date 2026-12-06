import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Response } from 'express';
import { TenantGuard } from '../../common/guards/tenant.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { ModuleGuard } from '../../common/guards/module.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { RequireModule } from '../../common/decorators/require-module.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PRIVILEGED } from '../../common/auth/roles';
import { PnlQuery, PnlService } from './pnl.service';
import { ExpensesService } from './expenses.service';

type JwtUser = { userId: number; companyId: number; role: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

class ExpenseDto {
  @IsInt() categoryId!: number;
  @IsNumber() @Min(0.01) @Max(1e11) amount!: number;
  @Matches(DAY) incurredOn!: string;
  @IsOptional() @IsString() paidOn?: string | null;
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  @IsOptional() @IsInt() storeId?: number | null;
  @IsOptional() @IsString() @MaxLength(500) receiptUrl?: string | null;
}

class UpdateExpenseDto {
  @IsOptional() @IsInt() categoryId?: number;
  @IsOptional() @IsNumber() @Min(0.01) @Max(1e11) amount?: number;
  @IsOptional() @Matches(DAY) incurredOn?: string;
  @IsOptional() @IsString() paidOn?: string | null;
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  @IsOptional() @IsInt() storeId?: number | null;
  @IsOptional() @IsString() @MaxLength(500) receiptUrl?: string | null;
}

class DeleteExpensesDto {
  @IsArray() @ArrayMaxSize(500) @IsInt({ each: true }) ids!: number[];
}

class RecurringDto {
  @IsInt() categoryId!: number;
  @IsNumber() @Min(0.01) @Max(1e11) amount!: number;
  @IsOptional() @IsInt() @Min(1) @Max(31) dayOfMonth?: number;
  @Matches(DAY) startsOn!: string;
  @IsOptional() @IsString() endsOn?: string | null;
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  @IsOptional() @IsInt() storeId?: number | null;
  @IsOptional() @IsBoolean() autoPaid?: boolean;
}

class UpdateRecurringDto {
  @IsOptional() @IsInt() categoryId?: number;
  @IsOptional() @IsNumber() @Min(0.01) @Max(1e11) amount?: number;
  @IsOptional() @IsInt() @Min(1) @Max(31) dayOfMonth?: number;
  @IsOptional() @Matches(DAY) startsOn?: string;
  @IsOptional() @IsString() endsOn?: string | null;
  @IsOptional() @IsString() @MaxLength(120) vendor?: string | null;
  @IsOptional() @IsString() @MaxLength(500) note?: string | null;
  @IsOptional() @IsBoolean() autoPaid?: boolean;
  @IsOptional() @IsBoolean() active?: boolean;
}

class CategoryDto {
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsIn(['marketing', 'fulfillment', 'payroll', 'operating', 'other']) group?: string;
}

class UpdateCategoryDto {
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsOptional() @IsIn(['marketing', 'fulfillment', 'payroll', 'operating', 'other']) group?: string;
  @IsOptional() @IsBoolean() archived?: boolean;
}

class AdTaxDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsObject() rates?: Record<string, number>;
}

class PerOrderRateDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) from!: string;
  @IsNumber() @Min(0) @Max(1e7) rate!: number;
}

class PerOrderCostDto {
  @IsInt() categoryId!: number;
  @IsArray() @ArrayMaxSize(24) @ValidateNested({ each: true }) @Type(() => PerOrderRateDto) rates!: PerOrderRateDto[];
}

class SettingsDto {
  @IsOptional() @ValidateNested() @Type(() => AdTaxDto) adTax?: AdTaxDto;
  /** Full list (replaces the saved one). Empty = every category counted by its bills. */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PerOrderCostDto) perOrderCosts?: PerOrderCostDto[];
}

function query(q: Record<string, string | undefined>): PnlQuery {
  const store = q.storeId ? Number(q.storeId) : null;
  return {
    month: q.month || undefined,
    from: q.from || undefined,
    to: q.to || undefined,
    storeId: store && Number.isInteger(store) && store > 0 ? store : null,
    compare: q.compare === 'none' ? 'none' : 'prev',
    mode: q.mode === 'with_unfulfilled' ? 'with_unfulfilled' : 'shipped',
  };
}

/**
 * Profit & loss + expenses. Owner/admin only, super-admin module grant `pnl`.
 * Static routes are declared before the `:id` ones.
 */
@Controller('pnl')
@UseGuards(AuthGuard('jwt'), TenantGuard, RolesGuard, ModuleGuard)
@Roles(...PRIVILEGED)
@RequireModule('pnl')
export class PnlController {
  constructor(
    private readonly pnl: PnlService,
    private readonly expenses: ExpensesService,
  ) {}

  // ── report ───────────────────────────────────────────────────────────────
  @Get('report')
  report(@CurrentUser() u: JwtUser, @Query() q: Record<string, string>) {
    return q.basis === 'cash' ? this.pnl.cash(u.companyId, query(q)) : this.pnl.report(u.companyId, query(q));
  }

  @Get('report/months')
  months(@CurrentUser() u: JwtUser, @Query('count') count?: string, @Query('storeId') storeId?: string) {
    const s = storeId ? Number(storeId) : null;
    return this.pnl.months(u.companyId, Number(count) || 6, s && s > 0 ? s : null);
  }

  @Get('report/export')
  async export(@CurrentUser() u: JwtUser, @Query() q: Record<string, string>, @Res() res: Response) {
    const csv = await this.pnl.exportCsv(u.companyId, query(q));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="profit-and-loss-${(q.month || q.from || 'period').replace(/[^\d-]/g, '')}.csv"`);
    res.send(csv);
  }

  @Get('report/line/:key')
  line(@CurrentUser() u: JwtUser, @Param('key') key: string, @Query() q: Record<string, string>) {
    return this.pnl.line(u.companyId, key, query(q));
  }

  @Get('costs-to-check')
  costs(@CurrentUser() u: JwtUser) {
    return this.pnl.costsToCheck(u.companyId);
  }

  // ── settings ─────────────────────────────────────────────────────────────
  @Get('settings')
  settings(@CurrentUser() u: JwtUser) {
    return this.pnl.getSettings(u.companyId);
  }

  @Patch('settings')
  setSettings(@CurrentUser() u: JwtUser, @Body() dto: SettingsDto) {
    return this.pnl.setSettings(u.companyId, u.userId, dto);
  }

  // ── categories ───────────────────────────────────────────────────────────
  @Get('categories')
  categories(@CurrentUser() u: JwtUser, @Query('all') all?: string) {
    return this.expenses.categories(u.companyId, all === '1');
  }

  @Post('categories')
  createCategory(@CurrentUser() u: JwtUser, @Body() dto: CategoryDto) {
    return this.expenses.createCategory(u.companyId, u.userId, dto.name, dto.group);
  }

  @Patch('categories/:id')
  updateCategory(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCategoryDto) {
    return this.expenses.updateCategory(u.companyId, u.userId, id, dto);
  }

  // ── recurring ────────────────────────────────────────────────────────────
  @Get('recurring')
  recurring(@CurrentUser() u: JwtUser) {
    return this.expenses.recurring(u.companyId);
  }

  @Post('recurring')
  createRecurring(@CurrentUser() u: JwtUser, @Body() dto: RecurringDto) {
    return this.expenses.createRecurring(u.companyId, u.userId, dto);
  }

  @Patch('recurring/:id')
  updateRecurring(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateRecurringDto) {
    return this.expenses.updateRecurring(u.companyId, u.userId, id, dto);
  }

  // ── expenses ─────────────────────────────────────────────────────────────
  @Get('expenses')
  list(@CurrentUser() u: JwtUser, @Query() q: Record<string, string>) {
    return this.expenses.list(u.companyId, {
      from: q.from, to: q.to, search: q.search,
      categoryId: q.categoryId ? Number(q.categoryId) : undefined,
      page: Number(q.page) || 1, limit: Number(q.limit) || 50,
    });
  }

  @Post('expenses/receipt')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }))
  receipt(@CurrentUser() u: JwtUser, @UploadedFile() file?: { buffer: Buffer; mimetype: string; originalname?: string; size: number }) {
    if (!file) throw new BadRequestException('Attach a receipt');
    return this.expenses.saveReceipt(u.companyId, file);
  }

  @Post('expenses/import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))
  import(@CurrentUser() u: JwtUser, @UploadedFile() file?: { buffer: Buffer }) {
    if (!file) throw new BadRequestException('Attach a CSV file');
    return this.expenses.importCsv(u.companyId, u.userId, file.buffer);
  }

  @Post('expenses/delete')
  remove(@CurrentUser() u: JwtUser, @Body() dto: DeleteExpensesDto) {
    return this.expenses.remove(u.companyId, u.userId, dto.ids);
  }

  @Post('expenses')
  create(@CurrentUser() u: JwtUser, @Body() dto: ExpenseDto) {
    return this.expenses.create(u.companyId, u.userId, dto);
  }

  @Patch('expenses/:id')
  update(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateExpenseDto) {
    return this.expenses.update(u.companyId, u.userId, id, dto);
  }

  @Delete('expenses/:id')
  removeOne(@CurrentUser() u: JwtUser, @Param('id', ParseIntPipe) id: number) {
    return this.expenses.remove(u.companyId, u.userId, [id]);
  }
}
