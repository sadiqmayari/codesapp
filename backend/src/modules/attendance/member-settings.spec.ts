import { Prisma } from '@prisma/client';
import { memberSettingsData, touchesPay } from './member-settings';

describe('memberSettingsData', () => {
  it('maps only the fields given', () => {
    expect(memberSettingsData({ workStartTime: '10:00' })).toEqual({ attendance_work_start: '10:00' });
    expect(memberSettingsData({})).toEqual({});
  });

  it('empty strings clear shift + dates', () => {
    const d = memberSettingsData({ workStartTime: '', workEndTime: '', joinedOn: '', leftOn: '' });
    expect(d).toEqual({ attendance_work_start: null, attendance_work_end: null, joined_on: null, left_on: null });
  });

  it('keeps one timing mode', () => {
    expect(memberSettingsData({ exemptLate: true })).toEqual({ attendance_exempt_late: true, attendance_never_late: false });
    expect(memberSettingsData({ neverLate: true })).toEqual({ attendance_never_late: true, attendance_exempt_late: false });
    expect(() => memberSettingsData({ exemptLate: true, neverLate: true })).toThrow();
  });

  it('weekly off null = company default', () => {
    expect(memberSettingsData({ weeklyOff: null }).attendance_weekly_off).toBe(Prisma.DbNull);
    expect(memberSettingsData({ weeklyOff: [5, 0] }).attendance_weekly_off).toEqual([0, 5]);
  });

  it('rejects bad dates', () => {
    expect(() => memberSettingsData({ joinedOn: '2026-13-40' })).toThrow();
  });

  it('pay fields + allowance cleanup', () => {
    const d = memberSettingsData({ salaryAmount: 65000, overtimeRate: null, allowances: [{ label: 'Fuel', amount: 3000 }] });
    expect(d.salary_amount).toBe(65000);
    expect(d.salary_overtime_rate).toBeNull();
    expect(d.salary_allowances).toEqual([{ label: 'Fuel', amount: 3000 }]);
    expect(touchesPay({ salaryAmount: 1 })).toBe(true);
    expect(touchesPay({ cutAbsence: false })).toBe(true);
    expect(memberSettingsData({ cutAbsence: true })).toEqual({ attendance_cut_absence: true });
    expect(touchesPay({ workStartTime: '09:00' })).toBe(false);
  });
});
