import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UpdateMemberDto } from './dto/update-member.dto';
import { resolveAllowances } from './payroll';
import { dateCol, isValidDay, resolveWeeklyOff } from './schedule';
import { parseSiteIds } from './geo-fence';

/** True when the dto changes salary, overtime rate, allowances or the absence cut. */
export function touchesPay(dto: UpdateMemberDto): boolean {
  return (
    dto.salaryAmount !== undefined ||
    dto.overtimeRate !== undefined ||
    dto.allowances !== undefined ||
    dto.cutAbsence !== undefined
  );
}

/**
 * The ONE mapping from a per-member attendance/pay dto to `users` columns.
 * Used by `AttendanceService.updateMember` (edit) and `TeamService.create`
 * (add a member with their schedule + pay in the same write). Validates and
 * throws 400; never touches the DB.
 */
export function memberSettingsData(dto: UpdateMemberDto): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  if (dto.workStartTime !== undefined) data.attendance_work_start = dto.workStartTime || null;
  if (dto.workEndTime !== undefined) data.attendance_work_end = dto.workEndTime || null;
  if (dto.graceMinutes !== undefined) data.attendance_grace_minutes = dto.graceMinutes ?? null;
  if (dto.requireOfficeIp !== undefined) data.attendance_require_office_ip = dto.requireOfficeIp;
  if (dto.requireLocation !== undefined) data.attendance_require_location = dto.requireLocation;
  if (dto.siteIds !== undefined) {
    const ids = parseSiteIds(dto.siteIds ?? []);
    data.attendance_site_ids = ids.length ? ids : Prisma.DbNull;
  }
  if (dto.exemptLate === true && dto.neverLate === true) {
    throw new BadRequestException('Pick one timing mode: Relaxed or Flexible hours.');
  }
  if (dto.exemptLate !== undefined) data.attendance_exempt_late = dto.exemptLate;
  if (dto.neverLate !== undefined) data.attendance_never_late = dto.neverLate;
  // One timing mode at a time: Flexible and Relaxed are exclusive.
  if (dto.exemptLate === true && dto.neverLate === undefined) data.attendance_never_late = false;
  if (dto.neverLate === true && dto.exemptLate === undefined) data.attendance_exempt_late = false;
  if (dto.cutAbsence !== undefined) data.attendance_cut_absence = dto.cutAbsence;
  if (dto.lockAfterShift !== undefined) data.attendance_lock_after_shift = dto.lockAfterShift;
  if (dto.autoCheckout !== undefined) data.attendance_auto_checkout = dto.autoCheckout;
  if (dto.requiredMinutes !== undefined) data.attendance_required_minutes = dto.requiredMinutes ?? null;
  if (dto.weeklyOff !== undefined)
    data.attendance_weekly_off = dto.weeklyOff == null ? Prisma.DbNull : resolveWeeklyOff(dto.weeklyOff, []);
  if (dto.joinedOn !== undefined) {
    if (dto.joinedOn && !isValidDay(dto.joinedOn)) throw new BadRequestException('joinedOn must be YYYY-MM-DD');
    data.joined_on = dto.joinedOn ? dateCol(dto.joinedOn) : null;
  }
  if (dto.leftOn !== undefined) {
    if (dto.leftOn && !isValidDay(dto.leftOn)) throw new BadRequestException('leftOn must be YYYY-MM-DD');
    data.left_on = dto.leftOn ? dateCol(dto.leftOn) : null;
  }
  if (dto.annualPaidLeave !== undefined) data.annual_paid_leave = dto.annualPaidLeave ?? null;
  if (dto.salaryAmount !== undefined) data.salary_amount = dto.salaryAmount ?? null;
  if (dto.overtimeRate !== undefined) data.salary_overtime_rate = dto.overtimeRate ?? null;
  if (dto.allowances !== undefined) data.salary_allowances = resolveAllowances(dto.allowances);
  return data;
}
