import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { PnlController } from './pnl.controller';
import { PnlService } from './pnl.service';
import { ExpensesService } from './expenses.service';
import { RecurringExpenseService } from './recurring-expense.service';

/** Profit & loss + expenses. LEAF module: nothing imports it. */
@Module({
  imports: [AttendanceModule],
  controllers: [PnlController],
  providers: [PnlService, ExpensesService, RecurringExpenseService],
})
export class PnlModule {}
