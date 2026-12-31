import { autoCheckoutDecision, memberAutoCheckout, resolveAutoCheckout } from './auto-checkout';
import { computePayslip, PayslipInput, PayslipRecord } from './payroll-math';
import { resolvePolicy } from './payroll';
import {
  isValidDay,
  localTimeToInstant,
  minutesSinceShiftStart,
  resolveWeeklyOff,
  shiftMinutes,
  workDayFor,
} from './schedule';
import { calcAmount, computePlan, resolvePlanConfig, UserUnits } from '../commissions/commission-math';

const TZ = 'Asia/Karachi';
const at = (day: string, hhmm: string) => localTimeToInstant(day, hhmm, TZ);

describe('schedule', () => {
  it('validates real days', () => {
    expect(isValidDay('2026-02-28')).toBe(true);
    expect(isValidDay('2026-02-31')).toBe(false);
    expect(isValidDay('2026-13-01')).toBe(false);
  });
  it('wraps overnight shifts', () => {
    expect(shiftMinutes('22:00', '06:00')).toBe(480);
    expect(shiftMinutes('09:30', '18:30')).toBe(540);
    expect(shiftMinutes('09:30', null)).toBeNull();
  });
  it('counts the whole last grace minute as on time (rounds down)', () => {
    const since = (hms: string) =>
      minutesSinceShiftStart(new Date(`2026-12-16T${hms}+05:00`), '2026-12-16', '09:00', TZ);
    expect(since('09:15:00')).toBe(15);
    expect(since('09:15:59')).toBe(15);
    expect(since('09:16:00')).toBe(16);
    expect(since('08:29:59')).toBe(-31);
  });
  it('assigns small-hours punches of a night shift to the previous day', () => {
    expect(workDayFor(at('2026-11-21', '02:00'), TZ, '22:00', '06:00')).toBe('2026-11-20');
    expect(workDayFor(at('2026-11-21', '21:55'), TZ, '22:00', '06:00')).toBe('2026-11-21');
    expect(workDayFor(at('2026-11-21', '02:00'), TZ, '09:30', '18:30')).toBe('2026-11-21');
  });
  it('normalises weekly off', () => {
    expect(resolveWeeklyOff(null)).toEqual([0]);
    expect(resolveWeeklyOff([6, 0, 0, 9])).toEqual([0, 6]);
    expect(resolveWeeklyOff([])).toEqual([]);
  });
});

describe('auto-checkout', () => {
  const policy = resolveAutoCheckout({ mode: 'shift_end', creditAt: 'shift_end' });
  it('closes a fixed shift 30 min after its end, credited at the end', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:25') };
    const sched = { start: '09:30', end: '18:30', flexible: false, requiredMinutes: null };
    expect(autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '18:50')).close).toBe(false);
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '19:05'));
    expect(d.close).toBe(true);
    if (d.close) expect(d.at.toISOString()).toBe(at('2026-11-20', '18:30').toISOString());
  });
  it('closes a night shift the next morning', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '22:00') };
    const sched = { start: '22:00', end: '06:00', flexible: false, requiredMinutes: null };
    expect(autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-21', '05:00')).close).toBe(false);
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-21', '07:00'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-21', '06:00').toISOString());
  });
  it('closes flexible staff after max hours, credited the required hours', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '11:00') };
    const sched = { start: '09:30', end: null, flexible: true, requiredMinutes: 480 };
    expect(autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '22:00')).close).toBe(false);
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '23:05'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '19:00').toISOString());
  });
  it('does nothing when off', () => {
    const d = autoCheckoutDecision(
      { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:00') },
      { start: '09:30', end: '18:30', flexible: false, requiredMinutes: null },
      resolveAutoCheckout({ mode: 'off' }),
      TZ,
      at('2026-11-21', '09:00'),
    );
    expect(d.close).toBe(false);
  });
});

function rec(
  date: string,
  status: PayslipRecord['status'],
  inT?: string,
  outT?: string,
  extra: Partial<PayslipRecord> = {},
): PayslipRecord {
  return {
    date,
    status,
    checkInAt: inT ? at(date, inT) : null,
    checkOutAt: outT ? at(date, outT) : null,
    isLate: false,
    checkoutSource: outT ? 'self' : null,
    ...extra,
  };
}

const baseMember = {
  userId: 1,
  name: 'A',
  role: 'agent',
  salary: 52000,
  allowances: [{ label: 'Fuel', amount: 2600 }],
  overtimeRate: null,
  flexible: false,
  start: '09:30',
  end: '18:30',
  grace: 10,
  requiredMinutes: null,
  joinedOn: null,
  leftOn: null,
};

function baseInput(over: Partial<PayslipInput> = {}): PayslipInput {
  return {
    member: { ...baseMember },
    month: '2026-11',
    records: [],
    calendar: { weeklyOff: [0], holidays: new Set() },
    unpaidLeaveDays: new Set(),
    adjustments: [],
    commission: null,
    policy: resolvePolicy({}),
    tz: TZ,
    today: '2026-12-01',
    ...over,
  };
}

describe('payroll-math', () => {
  // Nov 2026: 30 days, 5 Sundays → 25 work days. salary 52000 → day rate 2080.
  it('never deducts weekly offs and pays full salary with no records', () => {
    const p = computePayslip(baseInput())!;
    expect(p.scheduledDays).toBe(25);
    expect(p.dayRate).toBe(2080);
    expect(p.absent).toBe(0);
    expect(p.unmarkedDays).toBe(25);
    expect(p.netPayable).toBe(54600);
  });
  it('deducts absences and unpaid leave at the calendar day rate', () => {
    const p = computePayslip(
      baseInput({
        records: [rec('2026-11-02', 'absent'), rec('2026-11-03', 'leave'), rec('2026-11-04', 'leave')],
        unpaidLeaveDays: new Set(['2026-11-04']),
      }),
    )!;
    expect(p.absenceDeduction).toBe(2080);
    expect(p.unpaidLeaveDeduction).toBe(2080);
    expect(p.paidLeave).toBe(1);
    expect(p.netPayable).toBe(54600 - 4160);
  });
  it('prorates a mid-month joiner', () => {
    const p = computePayslip(baseInput({ member: { ...baseMember, joinedOn: '2026-11-16' } }))!;
    // 16–30 Nov: Sundays 22, 29 → 13 work days of 25
    expect(p.prorated).toBe(true);
    expect(p.scheduledDays).toBe(13);
    expect(p.base).toBe(27040);
  });
  it('excludes someone who left before the month', () => {
    expect(computePayslip(baseInput({ member: { ...baseMember, leftOn: '2026-10-31' } }))).toBeNull();
  });
  it('counts overtime only after shift end and caps it', () => {
    const policy = resolvePolicy({ overtimeMethod: 'hourly_multiplier', overtimeMultiplier: 1.5, otMonthlyCapMin: 90 });
    const p = computePayslip(
      baseInput({
        policy,
        records: [rec('2026-11-02', 'present', '08:30', '19:30'), rec('2026-11-03', 'present', '09:30', '19:30')],
      }),
    )!;
    expect(p.overtimeMinutes).toBe(90);
    expect(p.overtimePay).toBeCloseTo(90 * (2080 / 540) * 1.5, 1);
  });
  it('floors net at zero and parts sum to net', () => {
    const p = computePayslip(baseInput({ adjustments: [{ kind: 'advance', label: 'Advance', amount: 999999 }] }))!;
    expect(p.netPayable).toBe(0);
    const p2 = computePayslip(
      baseInput({
        adjustments: [{ kind: 'bonus', label: 'Eid', amount: 5000 }],
        commission: { total: 1234.57, lines: [{ planId: 1, planName: 'Sales', units: 10, base: 10, amount: 1234.57 }] },
      }),
    )!;
    const earn = p2.lines.filter((l) => l.kind === 'earning').reduce((s, l) => s + l.amount, 0);
    const ded = p2.lines.filter((l) => l.kind === 'deduction').reduce((s, l) => s + l.amount, 0);
    expect(Math.round((earn - ded) * 100) / 100).toBe(p2.netPayable);
  });
  it('flexible staff are never late and earn OT over required hours', () => {
    const policy = resolvePolicy({ overtimeMethod: 'per_minute', lateMethod: 'fixed_per_late', lateFixedAmount: 500 });
    const p = computePayslip(
      baseInput({
        policy,
        member: { ...baseMember, flexible: true, requiredMinutes: 480 },
        records: [rec('2026-11-02', 'present', '12:00', '21:00', { isLate: true })],
      }),
    )!;
    expect(p.lateDeduction).toBe(0);
    expect(p.overtimeMinutes).toBe(60);
  });
  it('applies the auto-checkout penalty', () => {
    const policy = resolvePolicy({ autoCheckoutPenalty: 'half_day' });
    const p = computePayslip(
      baseInput({ policy, records: [rec('2026-11-02', 'present', '09:30', '18:30', { checkoutSource: 'auto' })] }),
    )!;
    expect(p.autoCheckoutDeduction).toBe(1040);
  });
  it('legacy policy with workingDaysPerMonth keeps the fixed divisor', () => {
    expect(resolvePolicy({ workingDaysPerMonth: 26 }).dayRateBasis).toBe('fixed');
    expect(resolvePolicy({}).dayRateBasis).toBe('calendar');
  });
});

describe('commission-math', () => {
  const users = (rows: [number, number, number?][]) =>
    new Map<number, UserUnits>(rows.map(([id, count, value]) => [id, { count, value: value ?? 0, minutesWorked: 0 }]));
  it('per unit + cap', () => {
    const c = resolvePlanConfig('parcels_packed', { calc: { type: 'per_unit', rate: 10 }, cap: 5000 });
    const r = computePlan(c, users([[1, 100], [2, 900]]));
    expect(r.find((x) => x.userId === 1)!.amount).toBe(1000);
    expect(r.find((x) => x.userId === 2)!.amount).toBe(5000);
  });
  it('percent of value with reversals going negative', () => {
    const c = resolvePlanConfig('orders', { basis: 'value', calc: { type: 'percent', rate: 2 } });
    const r = computePlan(c, users([[1, 0, 100000], [2, -1, -5000]]));
    expect(r.find((x) => x.userId === 1)!.amount).toBe(2000);
    expect(r.find((x) => x.userId === 2)!.amount).toBe(-100);
  });
  it('slabs whole vs marginal', () => {
    const tiers = [
      { from: 0, rate: 8 },
      { from: 1000, rate: 12 },
      { from: 2000, rate: 15 },
    ];
    expect(calcAmount({ type: 'slab', mode: 'whole', tiers }, 'count', 1533).amount).toBe(1533 * 12);
    expect(calcAmount({ type: 'slab', mode: 'marginal', tiers }, 'count', 1533).amount).toBe(1000 * 8 + 533 * 12);
  });
  it('target bonus once or repeating', () => {
    expect(calcAmount({ type: 'target_bonus', target: 400, bonus: 5000, repeat: false }, 'count', 850).amount).toBe(5000);
    expect(calcAmount({ type: 'target_bonus', target: 400, bonus: 5000, repeat: true }, 'count', 850).amount).toBe(10000);
    expect(calcAmount({ type: 'target_bonus', target: 400, bonus: 5000, repeat: true }, 'count', 399).amount).toBe(0);
  });
  it('team pool split by hours', () => {
    const c = resolvePlanConfig('parcels_dispatched', { calc: { type: 'pool', rate: 3, splitBy: 'hours' } });
    const m = new Map<number, UserUnits>([
      [1, { count: 600, value: 0, minutesWorked: 3000 }],
      [2, { count: 400, value: 0, minutesWorked: 1000 }],
    ]);
    const r = computePlan(c, m);
    expect(r.find((x) => x.userId === 1)!.amount).toBe(2250);
    expect(r.find((x) => x.userId === 2)!.amount).toBe(750);
  });
  it('minimum threshold', () => {
    const c = resolvePlanConfig('orders', { min: 50, calc: { type: 'per_unit', rate: 100 } });
    expect(computePlan(c, users([[1, 49]]))[0].amount).toBe(0);
    expect(computePlan(c, users([[1, 50]]))[0].amount).toBe(5000);
  });
});

// ── Attendance follow-ups (Nov-2026) ──────────────────────────────────────────
import { formatOpensAt, workLockState } from './work-lock';
import { isValidIpEntry, matchOfficeNetwork, parseOfficeNetworks } from '../../common/utils/ip-match';

describe('auto-checkout credits last activity (shift_end credit)', () => {
  const policy = resolveAutoCheckout({ mode: 'shift_end', creditAt: 'shift_end' });
  const sched = { start: '09:30', end: '18:30', flexible: false, requiredMinutes: null };
  it('waits while still active, then credits the last activity', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:25'), lastActiveAt: at('2026-11-20', '20:40') };
    expect(autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '21:00')).close).toBe(false);
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '21:15'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '20:40').toISOString());
    expect(d.close && d.creditedBy).toBe('activity');
  });
  it('never credits less than shift end', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:25'), lastActiveAt: at('2026-11-20', '14:00') };
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '19:05'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '18:30').toISOString());
    expect(d.close && d.creditedBy).toBe('schedule');
  });
  it('caps activity credit at max hours', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:00'), lastActiveAt: at('2026-11-20', '23:30') };
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-21', '00:10'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '21:00').toISOString());
  });
  it('flexible staff get their later activity', () => {
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '11:00'), lastActiveAt: at('2026-11-20', '21:30') };
    const d = autoCheckoutDecision(day, { ...sched, flexible: true, requiredMinutes: 480 }, policy, TZ, at('2026-11-20', '23:05'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '21:30').toISOString());
  });
});

describe('payroll follow-ups', () => {
  it('relaxed and flexible staff keep full pay for absent and half days; unpaid leave still cuts', () => {
    const records = [rec('2026-11-02', 'absent'), rec('2026-11-03', 'leave'), rec('2026-11-04', 'half_day')];
    const unpaidLeaveDays = new Set(['2026-11-03']);
    const pay = (extra: object) =>
      computePayslip(baseInput({ records, unpaidLeaveDays, member: { ...baseMember, ...extra } }))!;
    for (const p of [pay({ neverLate: true }), pay({ flexible: true })]) {
      expect(p.absent).toBe(1);
      expect(p.absenceDeduction).toBe(0);
      expect(p.unpaidLeaveDeduction).toBe(2080);
      expect(p.halfDay).toBe(1);
      expect(p.halfDayDeduction).toBe(0);
    }
    expect(pay({}).absenceDeduction).toBe(2080);
    expect(pay({}).halfDayDeduction).toBe(1040);
  });
  it('the workspace can cut absent and half days for relaxed and flexible staff, each on its own', () => {
    const records = [rec('2026-11-02', 'absent'), rec('2026-11-04', 'half_day')];
    const cut = (policy: object, extra: object) => {
      const p = computePayslip(baseInput({ records, policy: resolvePolicy(policy), member: { ...baseMember, ...extra } }))!;
      return [p.absenceDeduction > 0, p.halfDayDeduction > 0];
    };
    expect(cut({ cutAbsenceRelaxed: true }, { neverLate: true })).toEqual([true, true]);
    expect(cut({ cutAbsenceRelaxed: true }, { flexible: true })).toEqual([false, false]);
    expect(cut({ cutAbsenceFlexible: true }, { flexible: true })).toEqual([true, true]);
    expect(cut({ cutAbsenceFlexible: true }, { neverLate: true })).toEqual([false, false]);
    expect(cut({}, {})).toEqual([true, true]);
  });
  it('relaxed staff are never late but keep fixed-shift overtime', () => {
    const policy = resolvePolicy({ overtimeMethod: 'per_minute', lateMethod: 'fixed_per_late', lateFixedAmount: 500 });
    const p = computePayslip(
      baseInput({
        policy,
        member: { ...baseMember, neverLate: true },
        records: [rec('2026-11-02', 'present', '11:00', '19:30', { isLate: true })],
      }),
    )!;
    expect(p.lateDeduction).toBe(0);
    expect(p.overtimeMinutes).toBe(60);
  });
  it('auto_activity days earn overtime, plain auto days do not', () => {
    const policy = resolvePolicy({ overtimeMethod: 'per_minute' });
    const a = computePayslip(baseInput({ policy, records: [rec('2026-11-02', 'present', '09:30', '20:30', { checkoutSource: 'auto_activity' })] }))!;
    const b = computePayslip(baseInput({ policy, records: [rec('2026-11-02', 'present', '09:30', '20:30', { checkoutSource: 'auto' })] }))!;
    expect(a.overtimeMinutes).toBe(120);
    expect(b.overtimeMinutes).toBe(0);
    expect(a.autoClosed).toBe(1);
  });
});

describe('work-hours lock', () => {
  const base = { tz: TZ, start: '09:30', end: '18:30', flexible: false, bufferMin: 30, isWorkDay: (d: string) => d !== '2026-11-22' };
  it('open inside the window, locked after shift end + buffer until next opening', () => {
    expect(workLockState({ ...base, now: at('2026-11-20', '12:00') }).locked).toBe(false);
    expect(workLockState({ ...base, now: at('2026-11-20', '18:55') }).locked).toBe(false);
    const s = workLockState({ ...base, now: at('2026-11-20', '19:05') });
    expect(s.locked).toBe(true);
    expect(s.opensAt?.toISOString()).toBe(at('2026-11-21', '09:00').toISOString());
    expect(formatOpensAt(s.opensAt, at('2026-11-20', '19:05'), TZ)).toBe('Sat 09:00');
  });
  it('locked before opening on a work day', () => {
    const s = workLockState({ ...base, now: at('2026-11-20', '07:00') });
    expect(s.locked).toBe(true);
    expect(formatOpensAt(s.opensAt, at('2026-11-20', '07:00'), TZ)).toBe('09:00');
  });
  it('never locks a day off and unlocks at its midnight', () => {
    expect(workLockState({ ...base, now: at('2026-11-22', '23:00') }).locked).toBe(false);
    const s = workLockState({ ...base, now: at('2026-11-21', '20:00') });
    expect(s.opensAt?.toISOString()).toBe(at('2026-11-22', '00:00').toISOString());
  });
  it('night shift stays open past midnight', () => {
    const n = { ...base, start: '22:00', end: '06:00' };
    expect(workLockState({ ...n, now: at('2026-11-21', '03:00') }).locked).toBe(false);
    expect(workLockState({ ...n, now: at('2026-11-21', '07:00') }).locked).toBe(true);
  });
  it('flexible staff are never locked', () => {
    expect(workLockState({ ...base, flexible: true, now: at('2026-11-20', '23:00') }).locked).toBe(false);
  });
});

describe('office networks', () => {
  it('parses JSON and legacy CSV, matches by label', () => {
    const legacy = parseOfficeNetworks('39.45.120.18, 10.0.0.0/8 junk');
    expect(legacy).toEqual([
      { label: 'Network 1', ip: '39.45.120.18' },
      { label: 'Network 2', ip: '10.0.0.0/8' },
    ]);
    const nets = parseOfficeNetworks(JSON.stringify([{ label: 'Office WiFi 1', ip: '39.45.120.18' }, { label: 'WiFi 2', ip: '203.99.48.0/28' }]));
    expect(matchOfficeNetwork('203.99.48.5', nets)).toBe('WiFi 2');
    expect(matchOfficeNetwork('182.185.4.9', nets)).toBeNull();
    expect(isValidIpEntry('10.0.0.0/')).toBe(false);
    expect(isValidIpEntry('2001:db8::1')).toBe(true);
  });
});

describe('auto-checkout settings (Nov-27)', () => {
  const sched = { start: '09:30', end: '18:30', flexible: false, requiredMinutes: null };
  it('is off by default', () => {
    expect(resolveAutoCheckout(null).mode).toBe('off');
    expect(resolveAutoCheckout(null).creditAt).toBe('activity');
  });
  it('creditAt activity records the real last activity, even before shift end', () => {
    const policy = resolveAutoCheckout({ mode: 'shift_end' });
    const day = { workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:25'), lastActiveAt: at('2026-11-20', '15:02') };
    const d = autoCheckoutDecision(day, sched, policy, TZ, at('2026-11-20', '19:05'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '15:02').toISOString());
    expect(d.close && d.creditedBy).toBe('activity');
  });
  it('creditAt activity falls back to shift end with no activity', () => {
    const policy = resolveAutoCheckout({ mode: 'shift_end' });
    const d = autoCheckoutDecision({ workDay: '2026-11-20', checkInAt: at('2026-11-20', '09:25') }, sched, policy, TZ, at('2026-11-20', '19:05'));
    expect(d.close && d.at.toISOString()).toBe(at('2026-11-20', '18:30').toISOString());
  });
  it('per-member override beats the company', () => {
    const off = resolveAutoCheckout(null);
    const on = resolveAutoCheckout({ mode: 'max_hours' });
    expect(memberAutoCheckout(off, true).mode).toBe('shift_end');
    expect(memberAutoCheckout(off, null).mode).toBe('off');
    expect(memberAutoCheckout(on, false).mode).toBe('off');
    expect(memberAutoCheckout(on, null).mode).toBe('max_hours');
    expect(memberAutoCheckout(on, true).mode).toBe('max_hours');
  });
});

// ── Whole-store commission plans (Dec-2026) ─────────────────────────────────
import { computeTeamPlan } from '../commissions/commission-math';

describe('commission-math · whole-store plans', () => {
  const people = (rows: [number, number][]) =>
    new Map<number, UserUnits>(rows.map(([id, days]) => [id, { count: 0, value: 0, minutesWorked: days * 480, daysWorked: days }]));
  it('Sois: Rs 2 per delivered parcel, split equally among 4', () => {
    const c = resolvePlanConfig('team_delivered', { calc: { type: 'pool', rate: 2, splitBy: 'equal' } });
    const r = computeTeamPlan(c, 4920, people([[1, 26], [2, 25], [3, 24], [4, 26]]));
    expect(r.every((x) => x.amount === 2460)).toBe(true);
    expect(r[0].units).toBe(4920);
    expect(r[0].detail).toContain('1/4 of pool');
  });
  it('minimum days drops a person and re-divides the pool', () => {
    const c = resolvePlanConfig('team_delivered', { team: { minDays: 20 }, calc: { type: 'pool', rate: 2, splitBy: 'equal' } });
    const r = computeTeamPlan(c, 4920, people([[1, 26], [2, 25], [3, 24], [4, 12]]));
    expect(r.find((x) => x.userId === 4)!.amount).toBe(0);
    expect(r.find((x) => x.userId === 1)!.amount).toBe(3280);
  });
  it('split by days present', () => {
    const c = resolvePlanConfig('team_dispatched', { calc: { type: 'pool', rate: 1, splitBy: 'days' } });
    const r = computeTeamPlan(c, 1000, people([[1, 30], [2, 10]]));
    expect(r.find((x) => x.userId === 1)!.amount).toBe(750);
    expect(r.find((x) => x.userId === 2)!.amount).toBe(250);
  });
  it('each person gets rate × store total, and a team target bonus', () => {
    const each = resolvePlanConfig('team_delivered', { calc: { type: 'per_unit', rate: 0.5 } });
    expect(computeTeamPlan(each, 4920, people([[1, 1], [2, 1]])).map((x) => x.amount)).toEqual([2460, 2460]);
    const bonus = resolvePlanConfig('team_delivered', { calc: { type: 'target_bonus', target: 5000, bonus: 3000 } });
    expect(computeTeamPlan(bonus, 4920, people([[1, 1]]))[0].amount).toBe(0);
    expect(computeTeamPlan(bonus, 5100, people([[1, 1]]))[0].amount).toBe(3000);
  });
  it('team config defaults and clamps', () => {
    const c = resolvePlanConfig('team_delivered', { calc: { type: 'percent', rate: 5 }, team: { minDays: 99, netOfReturns: true } });
    expect(c.calc.type).toBe('pool');
    expect(c.team).toEqual({ includeReplacements: false, includeManual: false, netOfReturns: true, minDays: 31 });
    expect(computeTeamPlan(resolvePlanConfig('team_delivered', { calc: { type: 'pool', rate: 2 } }), -5, people([[1, 1]]))[0].amount).toBe(0);
  });
});

describe('commission-math · plan start date', () => {
  it('keeps a real day, drops anything else', () => {
    expect(resolvePlanConfig('team_delivered', { startsOn: '2026-12-01' }).startsOn).toBe('2026-12-01');
    expect(resolvePlanConfig('orders', { startsOn: '2026-02-30' }).startsOn).toBeNull();
    expect(resolvePlanConfig('orders', { startsOn: '1/12/2026' }).startsOn).toBeNull();
    expect(resolvePlanConfig('parcels_packed', {}).startsOn).toBeNull();
  });
});
