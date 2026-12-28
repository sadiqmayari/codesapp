// Mock data for the Team pages (attendance, pay, commissions, performance, team chat).
// Invented shop "Meher Lane", 12 invented staff. Tenant clock = Asia/Karachi (UTC+5).
const TZ = 5 * 60;
const pad = (n) => String(n).padStart(2, '0');
const local = (d = new Date()) => new Date(d.getTime() + TZ * 60000);
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const TODAY = ymd(local());
const MONTH = TODAY.slice(0, 7);
const addDays = (s, n) => ymd(new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000));
const dow = (s) => new Date(`${s}T00:00:00Z`).getUTCDay();
const iso = (day, hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.parse(`${day}T00:00:00Z`) + (h * 60 + m - TZ) * 60000).toISOString();
};
const range = (a, b) => {
  const out = [];
  for (let d = a; d <= b && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
};
const lastOfMonth = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return `${m}-${pad(new Date(Date.UTC(y, mo, 0)).getUTCDate())}`;
};
const rnd = (seed) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};
const ago = (min) => new Date(Date.now() - min * 60000).toISOString();

const STAFF = [
  { id: 1, name: 'Meher Qazi', role: 'owner' },
  { id: 2, name: 'Sana Iqbal', role: 'hr_manager', salary: 85000 },
  { id: 3, name: 'Hamza Tariq', role: 'agent', salary: 55000 },
  { id: 4, name: 'Areeba Khan', role: 'agent', salary: 52000 },
  { id: 5, name: 'Bilal Ahmed', role: 'agent', salary: 50000 },
  { id: 6, name: 'Zoya Farooq', role: 'agent', salary: 48000, flex: true },
  { id: 7, name: 'Usman Ghani', role: 'fulfillment', salary: 60000 },
  { id: 8, name: 'Nimra Saleem', role: 'fulfillment', salary: 45000 },
  { id: 9, name: 'Faisal Raza', role: 'member', salary: 38000 },
  { id: 10, name: 'Hira Baig', role: 'member', salary: 38000 },
  { id: 11, name: 'Owais Sheikh', role: 'finance', salary: 70000 },
  { id: 12, name: 'Maham Siddiqui', role: 'content_manager', salary: 58000, flex: true },
];
const TRACKED = STAFF.filter((s) => s.role !== 'owner');
/** Which staff member the logged-in person is, per role. */
const VIEWER = { owner: 1, hr_manager: 2, agent: 3, member: 9 };
const START = '09:30';
const END = '18:00';

// Today's lane per person (fixed so the picture is stable).
const TODAY_PLAN = {
  2: ['in', '09:22'],
  3: ['in', '09:28'],
  4: ['late', '10:05', 35],
  5: ['in', '09:31'],
  6: ['in', '11:10'],
  7: ['in', '09:15'],
  8: ['absent'],
  9: ['late', '09:58', 28],
  10: ['leave'],
  11: ['in', '09:26'],
  12: ['not_in'],
};
const loc = (via) => ({
  lat: 24.8607,
  lng: 67.0011,
  accuracyM: 18,
  distanceM: 22,
  site: 'Meher Lane office',
  via,
  address: via === 'gps' ? 'Shahrah-e-Faisal, Karachi' : null,
  plusCode: via === 'gps' ? '7JRWV262+7C' : null,
});

function mk(date, status, inT = null, outT = null, isLate = false, checkInLocation = null, source = null) {
  const a = inT ? iso(date, inT) : null;
  const b = outT ? iso(date, outT) : null;
  return {
    date,
    status,
    checkInAt: a,
    checkOutAt: b,
    isLate,
    missedCheckout: source === 'auto',
    checkoutSource: b ? (source ?? 'self') : null,
    lastActiveAt: null,
    workedMinutes: a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : null,
    note: null,
    overridden: status === 'half_day',
    checkInLocation,
  };
}
function cell(u, day) {
  if (day > TODAY) return null;
  if (dow(day) === 0) return null; // Sunday off
  if (day === TODAY) {
    const p = TODAY_PLAN[u.id];
    if (!p || p[0] === 'not_in' || p[0] === 'absent') return null;
    if (p[0] === 'leave') return mk(day, 'leave');
    return mk(day, 'present', p[1], null, p[0] === 'late', loc(u.id % 2 ? 'gps' : 'wifi'));
  }
  const r = rnd(u.id * 131 + Date.parse(`${day}T00:00:00Z`) / 86400000);
  if (r < 0.05) return mk(day, 'absent');
  if (r < 0.09) return mk(day, 'leave');
  if (r < 0.11) return mk(day, 'half_day', '09:35', '13:40');
  if (r < 0.22 && !u.flex) return mk(day, 'present', `10:${pad(Math.floor(r * 200) % 40)}`, '18:10', true);
  if (r < 0.26) return mk(day, 'present', '09:24', END, false, null, 'auto');
  return mk(day, 'present', `09:${pad(10 + (Math.floor(r * 100) % 20))}`, `18:${pad(Math.floor(r * 1000) % 50)}`);
}

const POLICY = {
  lateMethod: 'n_lates_absent',
  latesPerAbsent: 3,
  lateFixedAmount: 0,
  halfDayAfterMin: 120,
  overtimeMethod: 'hourly_multiplier',
  overtimeMultiplier: 1.5,
  overtimeFlatRate: 0,
  minOvertimeMinutes: 30,
  workingDaysPerMonth: 26,
  dayRateBasis: 'calendar',
  otOnlyAfterShiftEnd: true,
  otMonthlyCapMin: 0,
  autoCheckoutPenalty: 'none',
  statutory: [],
  currency: 'Rs',
};
const AUTO = { mode: 'off', afterEndMin: 60, maxHours: 12, creditAt: 'activity' };

function myToday(role) {
  const u = STAFF.find((s) => s.id === VIEWER[role]) ?? STAFF[2];
  return {
    date: TODAY,
    dayKind: dow(TODAY) === 0 ? 'weekly_off' : 'work',
    holidayName: null,
    workStart: START,
    workEnd: END,
    effectiveEnd: END,
    graceMinutes: 10,
    checkinOpensAt: '09:00',
    checkinCutoff: '12:00',
    checkoutOpensAt: END,
    exemptLate: !!u.flex,
    flexible: !!u.flex,
    neverLate: false,
    requireOfficeNetwork: false,
    onOfficeNetwork: 'Office WiFi',
    requireLocation: false,
    officeSites: [],
    lockAfterShift: false,
    appLocksAt: null,
    appReopensLabel: null,
    requiredMinutes: 480,
    autoCheckout: AUTO,
    excluded: role === 'owner',
    record: role === 'owner' ? null : cell(u, TODAY),
  };
}

function todayBoard() {
  const people = TRACKED.map((u) => {
    const p = TODAY_PLAN[u.id] ?? ['not_in'];
    const c = cell(u, TODAY);
    let lane = p[0];
    if ((lane === 'in' || lane === 'late') && !c) lane = 'not_in';
    return {
      userId: u.id,
      name: u.name,
      role: u.role,
      flexible: !!u.flex,
      start: START,
      end: u.flex ? null : END,
      requiredMinutes: 480,
      lane,
      checkInAt: c?.checkInAt ?? null,
      checkOutAt: c?.checkOutAt ?? null,
      status: c?.status ?? (lane === 'absent' ? 'absent' : null),
      halfDay: false,
      lateByMin: lane === 'late' ? p[2] : 0,
      autoClosedYesterday: u.id === 5,
      checkInLocation: c?.checkInLocation ?? null,
      refused:
        u.id === 8
          ? {
              at: iso(TODAY, '09:41'),
              code: 'OUTSIDE_OFFICE',
              message: 'You are 1.4 km from Meher Lane office.',
              count: 2,
              location: { ...loc('gps'), distanceM: 1400, site: null },
            }
          : null,
    };
  });
  return { date: TODAY, now: new Date().toISOString(), holidayName: null, checkinWindow: 150, people };
}

function report(from, to) {
  const dates = range(from, to);
  return {
    from,
    to,
    today: TODAY,
    dates,
    holidays: [],
    members: TRACKED.map((u) => {
      const cells = {};
      for (const d of dates) {
        const c = cell(u, d);
        if (c) cells[d] = c;
      }
      return { userId: u.id, name: u.name, role: u.role, cells, offDays: dates.filter((d) => dow(d) === 0) };
    }),
  };
}

function monthCells(u, month) {
  const to = lastOfMonth(month) < TODAY ? lastOfMonth(month) : TODAY;
  return range(`${month}-01`, to)
    .map((d) => cell(u, d))
    .filter(Boolean);
}
function summary(month) {
  return {
    month,
    from: `${month}-01`,
    to: lastOfMonth(month),
    rows: TRACKED.map((u) => {
      const cs = monthCells(u, month);
      const n = (f) => cs.filter(f).length;
      const present = n((c) => c.status === 'present');
      const half = n((c) => c.status === 'half_day');
      const total = cs.reduce((s, c) => s + (c.workedMinutes ?? 0), 0);
      const sched = cs.length;
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        flexible: !!u.flex,
        scheduledDays: sched,
        present,
        absent: n((c) => c.status === 'absent'),
        leave: n((c) => c.status === 'leave'),
        halfDay: half,
        holiday: 0,
        late: n((c) => c.isLate),
        earlyLeaves: u.id % 4 === 0 ? 1 : 0,
        autoClosed: n((c) => c.checkoutSource === 'auto'),
        totalMinutes: total,
        expectedMinutes: sched * 480,
        overtimeMinutes: Math.max(0, total - (present + half) * 510),
        attendancePct: sched ? Math.round(((present + half * 0.5) / sched) * 100) : 0,
      };
    }),
  };
}

function payslip(u, month) {
  const cs = monthCells(u, month);
  const n = (f) => cs.filter(f).length;
  const absent = n((c) => c.status === 'absent');
  const halfDay = n((c) => c.status === 'half_day');
  const lateCount = n((c) => c.isLate);
  const dayRate = Math.round(u.salary / 26);
  const allowances = u.id % 3 === 0 ? [{ label: 'Fuel', amount: 4000 }] : [];
  const allowanceTotal = allowances.reduce((s, a) => s + a.amount, 0);
  const commission = u.role === 'agent' ? 6000 + u.id * 1450 : u.role === 'fulfillment' || u.role === 'member' ? 2600 : 0;
  const overtimeMinutes = u.id === 7 ? 340 : 0;
  const overtimePay = u.id === 7 ? 2900 : 0;
  const absenceDeduction = absent * dayRate;
  const halfDayDeduction = Math.round(halfDay * 0.5 * dayRate);
  const lateDeduction = u.flex ? 0 : Math.floor(lateCount / 3) * dayRate;
  const adjustmentsPlus = u.id === 4 ? 5000 : 0;
  const adjustmentsMinus = u.id === 9 ? 3000 : 0;
  const gross = u.salary + allowanceTotal + overtimePay + commission + adjustmentsPlus;
  const deductions = absenceDeduction + halfDayDeduction + lateDeduction + adjustmentsMinus;
  const lines = [
    { label: 'Base salary', amount: u.salary, kind: 'earning' },
    ...allowances.map((a) => ({ label: a.label, amount: a.amount, kind: 'earning' })),
    ...(overtimePay ? [{ label: 'Overtime', amount: overtimePay, kind: 'earning', detail: '5 h 40 min' }] : []),
    ...(commission ? [{ label: 'Commission', amount: commission, kind: 'earning' }] : []),
    ...(adjustmentsPlus ? [{ label: 'Bonus', amount: adjustmentsPlus, kind: 'earning' }] : []),
    ...(absenceDeduction ? [{ label: 'Absent days', amount: absenceDeduction, kind: 'deduction', detail: `${absent} days` }] : []),
    ...(halfDayDeduction ? [{ label: 'Half days', amount: halfDayDeduction, kind: 'deduction' }] : []),
    ...(lateDeduction ? [{ label: 'Late arrivals', amount: lateDeduction, kind: 'deduction', detail: `${lateCount} late` }] : []),
    ...(adjustmentsMinus ? [{ label: 'Advance', amount: adjustmentsMinus, kind: 'deduction' }] : []),
  ];
  return {
    userId: u.id,
    name: u.name,
    role: u.role,
    flexible: !!u.flex,
    month,
    periodFrom: `${month}-01`,
    periodTo: lastOfMonth(month),
    prorated: false,
    salary: u.salary,
    base: u.salary,
    allowances,
    allowanceTotal,
    scheduledDays: cs.length,
    present: n((c) => c.status === 'present'),
    absent,
    halfDay,
    paidLeave: n((c) => c.status === 'leave'),
    unpaidLeave: 0,
    offDays: 4,
    offDaysWorked: 0,
    unmarkedDays: 0,
    autoClosed: n((c) => c.checkoutSource === 'auto'),
    lateCount,
    lateMinutes: lateCount * 25,
    workedMinutes: cs.reduce((s, c) => s + (c.workedMinutes ?? 0), 0),
    overtimeMinutes,
    dayRate,
    overtimePay,
    commission,
    commissionLines: commission
      ? [{ planId: u.role === 'agent' ? 1 : 2, planName: u.role === 'agent' ? 'Delivered sales 2%' : 'Packed parcels', units: 120, base: 0, amount: commission }]
      : [],
    absenceDeduction,
    unpaidLeaveDeduction: 0,
    halfDayDeduction,
    lateDeduction,
    autoCheckoutDeduction: 0,
    statutoryDeduction: 0,
    adjustmentsPlus,
    adjustmentsMinus,
    gross,
    deductions,
    netPayable: Math.max(0, gross - deductions),
    lines,
  };
}
function payroll(month, role) {
  const people = TRACKED.filter((u) => role !== 'hr_manager' || u.id !== 2);
  const rows = people.map((u) => payslip(u, month));
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  const past = month < MONTH;
  return {
    month,
    from: `${month}-01`,
    to: lastOfMonth(month),
    locked: past,
    policy: POLICY,
    run: past ? { id: 4, month, status: 'approved', approvedAt: iso(`${MONTH}-02`, '11:00'), paidAt: null, approvedByUserId: 1 } : null,
    rows,
    totals: {
      people: rows.length,
      gross: sum('gross'),
      deductions: sum('deductions'),
      commission: sum('commission'),
      overtime: sum('overtimePay'),
      net: sum('netPayable'),
    },
    hiddenCount: role === 'hr_manager' ? 1 : 0,
  };
}

const LEAVE = [
  { id: 31, userId: 5, kind: 'leave', leaveType: 'casual', paid: true, fromDate: addDays(TODAY, 3), toDate: addDays(TODAY, 4), reqCheckIn: null, reqCheckOut: null, reason: "My sister's wedding in Lahore.", status: 'pending' },
  { id: 32, userId: 9, kind: 'correction', leaveType: null, paid: true, fromDate: addDays(TODAY, -1), toDate: addDays(TODAY, -1), reqCheckIn: '09:30', reqCheckOut: '18:00', reason: 'Phone was dead, could not check in.', status: 'pending' },
  { id: 33, userId: 3, kind: 'leave', leaveType: 'sick', paid: true, fromDate: addDays(TODAY, 1), toDate: addDays(TODAY, 1), reqCheckIn: null, reqCheckOut: null, reason: 'Dentist appointment.', status: 'pending' },
  { id: 28, userId: 10, kind: 'leave', leaveType: 'annual', paid: true, fromDate: TODAY, toDate: addDays(TODAY, 1), reqCheckIn: null, reqCheckOut: null, reason: 'Family trip.', status: 'approved', reviewNote: 'Enjoy.' },
  { id: 25, userId: 4, kind: 'leave', leaveType: 'unpaid', paid: false, fromDate: addDays(TODAY, -9), toDate: addDays(TODAY, -8), reqCheckIn: null, reqCheckOut: null, reason: null, status: 'rejected', reviewNote: 'Sale week, please pick other days.' },
].map((r) => {
  const u = STAFF.find((s) => s.id === r.userId);
  return {
    reviewNote: null,
    ...r,
    userName: u.name,
    userRole: u.role,
    reviewedAt: r.status === 'pending' ? null : iso(addDays(TODAY, -2), '12:10'),
    createdAt: iso(addDays(TODAY, -3), '16:20'),
  };
});

function members(role) {
  return TRACKED.map((u) => {
    const hide = role === 'hr_manager' && u.id === 2;
    return {
      userId: u.id,
      name: u.name,
      role: u.role,
      workStart: null,
      workEnd: null,
      graceMinutes: null,
      requireOfficeIp: u.id % 2 === 0,
      requireLocation: u.id % 4 === 1,
      siteIds: u.id % 8 === 5 ? ['s2'] : [],
      effectiveStart: START,
      effectiveEnd: END,
      effectiveGrace: 10,
      exemptLate: !!u.flex,
      neverLate: false,
      lockAfterShift: null,
      effectiveLockAfterShift: false,
      autoCheckout: null,
      effectiveAutoCheckout: false,
      requiredMinutes: u.flex ? 480 : null,
      weeklyOff: null,
      effectiveWeeklyOff: [0],
      joinedOn: '2025-03-01',
      leftOn: null,
      annualPaidLeave: null,
      payHidden: hide,
      salaryAmount: hide ? null : u.salary,
      overtimeRate: null,
      allowances: hide ? [] : u.id % 3 === 0 ? [{ label: 'Fuel', amount: 4000 }] : [],
    };
  });
}
const SETTINGS = {
  timezone: 'Asia/Karachi',
  workStartTime: START,
  workEndTime: END,
  graceMinutes: 10,
  officeIps: '',
  officeNetworks: [
    { label: 'Office WiFi', ip: '203.0.113.24' },
    { label: 'Warehouse WiFi', ip: '198.51.100.0/28' },
  ],
  officeSites: [
    { id: 's1', label: 'Meher Lane office', lat: 24.8607, lng: 67.0011, radiusM: 100 },
    { id: 's2', label: 'Korangi warehouse', lat: 24.8312, lng: 67.1326, radiusM: 150 },
  ],
  yourNetwork: 'Office WiFi',
  lockAfterShift: false,
  lockBufferMinutes: 30,
  checkinWindowMinutes: 150,
  payrollPolicy: { ...POLICY, statutory: [{ label: 'EOBI', type: 'fixed', value: 370 }] },
  autoCheckout: { ...AUTO, mode: 'shift_end' },
  weeklyOff: [0],
  annualPaidLeave: 14,
  yourIp: '203.0.113.24',
};

// ── commissions ──
const planCfg = (calc, basis = 'value', earnOn = 'delivered') => ({
  creditTo: 'created',
  earnOn,
  basis,
  source: 'any',
  reverse: true,
  min: 0,
  cap: 0,
  calc,
  startsOn: null,
});
const PLANS = [
  { id: 1, name: 'Delivered sales 2%', active: true, metric: 'orders', config: planCfg({ type: 'percent', rate: 2 }), appliesTo: { roles: ['agent'], userIds: [] }, createdAt: iso('2026-09-01', '10:00'), updatedAt: iso('2026-11-01', '10:00') },
  { id: 2, name: 'Packed parcels', active: true, metric: 'parcels_packed', config: planCfg({ type: 'per_unit', rate: 8 }, 'count', 'placed'), appliesTo: { roles: ['fulfillment', 'member'], userIds: [] }, createdAt: iso('2026-09-01', '10:00'), updatedAt: iso('2026-11-01', '10:00') },
];
const AGENTS = STAFF.filter((s) => s.role === 'agent');
const OPS = STAFF.filter((s) => s.role === 'fulfillment' || s.role === 'member');
const agentNet = (u) => 310000 + (7 - u.id) * 96000;
const packedOf = (u) => 420 - (u.id - 7) * 60;
const money0 = (n) => Math.round(n).toLocaleString('en-US');
function statement(month) {
  const p1 = AGENTS.map((u) => ({
    userId: u.id,
    name: u.name,
    role: u.role,
    units: Math.round(agentNet(u) * 0.8),
    amount: Math.round(agentNet(u) * 0.016),
    detail: `2% of Rs ${money0(agentNet(u) * 0.8)} delivered`,
  }));
  const p2 = OPS.map((u) => ({ userId: u.id, name: u.name, role: u.role, units: packedOf(u), amount: packedOf(u) * 8, detail: `${packedOf(u)} parcels × Rs 8` }));
  const plans = [
    { planId: 1, planName: PLANS[0].name, metric: 'orders', config: PLANS[0].config, rows: p1, total: p1.reduce((s, r) => s + r.amount, 0) },
    { planId: 2, planName: PLANS[1].name, metric: 'parcels_packed', config: PLANS[1].config, rows: p2, total: p2.reduce((s, r) => s + r.amount, 0) },
  ];
  const leaderboard = [...p1, ...p2].map((r) => ({ userId: r.userId, name: r.name, role: r.role, total: r.amount })).sort((a, b) => b.total - a.total);
  return { month, plans, leaderboard, total: plans.reduce((s, p) => s + p.total, 0) };
}
function myEarnings(month, role) {
  const id = VIEWER[role];
  const plans = [];
  for (const p of statement(month).plans) {
    const sorted = [...p.rows].sort((a, b) => b.amount - a.amount);
    const i = sorted.findIndex((r) => r.userId === id);
    if (i < 0) continue;
    const r = sorted[i];
    plans.push({ planId: p.planId, planName: p.planName, metric: p.metric, basis: p.config.basis, units: r.units, amount: r.amount, detail: r.detail, next: null, rank: i + 1, of: sorted.length });
  }
  return { month, total: plans.reduce((s, p) => s + p.amount, 0), plans };
}

// ── performance ──
const days14 = () => range(addDays(TODAY, -13), TODAY);
const step = (n, value) => ({ n, value });
function salesOf(u, money) {
  const placed = 96 - (u.id - 3) * 14;
  const cancelled = 4 + (u.id % 3);
  const shipped = placed - cancelled - 6;
  const returned = 6 + (u.id - 3) * 3;
  const delivered = shipped - returned - 9;
  const net = agentNet(u);
  const base = { placed, kept: placed - cancelled - returned, delivered, returned, carts: u.id % 4 };
  if (!money) return base;
  const failedOut = Math.ceil(returned / 3);
  return {
    ...base,
    net,
    gross: Math.round(net * 1.22),
    deliveredValue: Math.round(net * 0.8),
    pending: 15,
    pendingValue: Math.round(net * 0.2),
    returnedValue: returned * 4200,
    cancelled,
    cancelledValue: cancelled * 4100,
    shipped,
    shippedValue: shipped * 4300,
    inTransit: 9,
    inTransitValue: 9 * 4300,
    notShipped: 6,
    notShippedValue: 6 * 4300,
    failedOut,
    failedOutValue: failedOut * 4200,
    returnedBack: returned - failedOut,
    returnedBackValue: (returned - failedOut) * 4200,
    currency: 'PKR',
  };
}
const ZERO_SALES = { placed: 0, kept: 0, delivered: 0, returned: 0, carts: 0 };
const LEVELS = ['Starter', 'Closer', 'Pro', 'Star', 'Legend'];
function teamRows(board, money, commission) {
  const ops = board === 'ops';
  const list = ops ? OPS : AGENTS;
  return list
    .map((u, i) => {
      const s = ops ? ZERO_SALES : salesOf(u, money);
      const packed = ops ? packedOf(u) : 0;
      const shipped = 96 - (u.id - 3) * 14 - 10 - (u.id % 3);
      return {
        userId: u.id,
        name: u.name,
        role: u.role,
        rank: i + 1,
        move: [1, -1, 0, null][i % 4],
        points: ops ? packed * 2 + 180 - i * 25 : [1240, 1180, 820, 610][i],
        level: 5 - i,
        levelTitle: LEVELS[4 - Math.min(4, i)],
        streak: [12, 5, 0, 3][i % 4],
        spark: days14().map((_, d) => Math.round(4 + rnd(u.id * 17 + d) * 9)),
        sales: s,
        moneyHidden: !money,
        confirmed: ops ? 0 : 40 - i * 6,
        ops: { packed, booked: ops ? 300 - i * 55 : 0, dispatched: ops ? 280 - i * 50 : 0, returnsReceived: ops ? 22 - i * 4 : 0, packErrors: ops ? i : 0 },
        packAccuracy: ops ? 0.998 - i * 0.004 : null,
        chats: ops ? 0 : 210 - i * 30,
        replies: ops ? 0 : 640 - i * 90,
        medianRespSec: ops ? null : 95 + i * 70,
        returnRate: ops ? null : s.returned / shipped,
        conversionRate: ops ? 0 : 0.31 - i * 0.04,
        commission: commission ? (ops ? packed * 8 : Math.round(agentNet(u) * 0.016)) : null,
        commissionProjected: commission ? (ops ? Math.round(packed * 8 * 1.3) : Math.round(agentNet(u) * 0.021)) : null,
        badges: ops ? [] : i === 0 ? [{ id: 'top_seller', label: 'Top seller' }] : i === 2 ? [{ id: 'fast_reply', label: 'Fast reply' }] : [],
      };
    })
    .sort((a, b) => b.points - a.points)
    .map((r, i) => ({ ...r, rank: i + 1 }));
}
function teamTotals(rows, money, commission) {
  const sum = (f) => rows.reduce((t, r) => t + f(r), 0);
  return {
    placed: sum((r) => r.sales.placed),
    kept: sum((r) => r.sales.kept),
    confirmed: sum((r) => r.confirmed),
    delivered: sum((r) => r.sales.delivered),
    shipped: sum((r) => r.sales.shipped ?? Math.max(0, r.sales.placed - 10)),
    returned: sum((r) => r.sales.returned),
    packed: sum((r) => r.ops.packed),
    booked: sum((r) => r.ops.booked),
    returnsReceived: sum((r) => r.ops.returnsReceived),
    net: money ? sum((r) => r.sales.net ?? 0) : null,
    deliveredValue: money ? sum((r) => r.sales.deliveredValue ?? 0) : null,
    commission: commission ? sum((r) => r.commission ?? 0) : null,
    commissionProjected: commission ? sum((r) => r.commissionProjected ?? 0) : null,
    medianRespSec: 160,
  };
}
/** Owner sees all money; agents see it because the shop shares sales + commission (the default); HR and warehouse see counts only. */
const seesMoney = (role) => role === 'owner' || role === 'admin' || role === 'agent';
function teamView(board, role, from, to) {
  const money = seesMoney(role);
  const rows = teamRows(board, money, money);
  const t = teamTotals(rows, money && board === 'sales', money);
  const v = (n, each) => step(n, money ? n * each : null);
  const funnel = {
    created: v(t.placed, 4300),
    shipped: v(t.shipped, 4300),
    delivered: v(t.delivered, 4300),
    inTransit: v(board === 'sales' ? 36 : 0, 4300),
    failedOut: v(board === 'sales' ? 14 : 0, 4200),
    returnedBack: v(Math.max(0, t.returned - 14), 4200),
    cancelled: v(board === 'sales' ? 20 : 0, 4100),
    notShipped: v(board === 'sales' ? 24 : 0, 4300),
    net: step(t.kept, t.net),
  };
  return {
    board,
    funnel,
    range: { from: from ?? addDays(TODAY, -13), to: to ?? TODAY },
    month: MONTH,
    shared: { sales: true, commission: true },
    currency: 'PKR',
    days: days14(),
    rows,
    totals: t,
  };
}
function targets(userId) {
  const u = STAFF.find((s) => s.id === userId);
  if (!u || u.role !== 'agent') return [];
  const cur = agentNet(u);
  return [
    {
      id: 700 + userId,
      userId,
      userName: u.name,
      role: 'agent',
      fromRole: true,
      metric: 'net',
      metricLabel: 'Net sales',
      unit: 'money',
      lowerIsBetter: false,
      periodType: 'monthly',
      periodKey: MONTH,
      targetValue: 700000,
      current: cur,
      pct: Math.min(100, Math.round((cur / 700000) * 100)),
      status: cur >= 700000 ? 'done' : cur > 520000 ? 'ahead' : 'behind',
      expected: 520000,
      needPerDay: cur >= 700000 ? 0 : Math.round((700000 - cur) / 8),
      elapsed: 0.72,
      history: [
        { key: '2026-10', hit: true },
        { key: '2026-11', hit: false },
      ],
      hitStreak: 0,
    },
  ];
}
function myView(role) {
  const id = VIEWER[role];
  const board = role === 'member' ? 'ops' : 'sales';
  const rows = teamRows(board, true, true);
  const me = rows.find((r) => r.userId === id) ?? null;
  const ahead = me && me.rank > 1 ? rows[me.rank - 2] : null;
  const earn = myEarnings(MONTH, role);
  return {
    board,
    currency: 'PKR',
    me,
    rankOf: rows.length,
    gapToNext: ahead ? { name: ahead.name, points: ahead.points - me.points } : null,
    level: { level: me?.level ?? 1, title: me?.levelTitle ?? 'Starter', xp: 8400, levelXp: 6000, nextXp: 12000, progress: 0.4 },
    achievements: [
      { key: 'first_order', name: 'First order', hint: 'Create your first order', unlockedAt: iso('2026-03-04', '12:00') },
      { key: 'streak_7', name: 'Seven days in a row', hint: 'Be active 7 work days in a row', unlockedAt: iso('2026-11-20', '18:00') },
      { key: 'clean_month', name: 'Clean month', hint: 'Return rate under 10% for a month', unlockedAt: null },
    ],
    leaderboard: rows.map((r) => ({
      userId: r.userId,
      name: r.name,
      rank: r.rank,
      points: r.points,
      level: r.level,
      streak: r.streak,
      kept: r.sales.kept,
      packed: r.ops.packed,
      me: r.userId === id,
      net: r.sales.net ?? null,
      delivered: r.sales.delivered,
      returnRate: r.returnRate,
      commission: r.commission,
      commissionProjected: r.commissionProjected,
    })),
    salesGap: board === 'sales' && ahead && (ahead.sales.net ?? 0) > (me.sales.net ?? 0) ? { name: ahead.name, amount: ahead.sales.net - me.sales.net } : null,
    commissionProjected: me?.commissionProjected ?? null,
    shared: { sales: true, commission: true },
    month: MONTH,
    teamAvg: { kept: 62, returnRate: 0.17, medianRespSec: 160 },
    commission: {
      month: MONTH,
      total: earn.total,
      plans: earn.plans.map((p) => ({
        planId: p.planId,
        planName: p.planName,
        basis: p.basis,
        earnOn: p.basis === 'value' ? 'delivered' : null,
        orders: 58,
        value: p.basis === 'value' ? p.units : 0,
        units: p.units,
        amount: p.amount,
        detail: p.detail,
        next: null,
      })),
    },
    targets: targets(id),
  };
}
function trend(board, metric) {
  const days = days14();
  const list = board === 'ops' ? OPS : AGENTS;
  const big = metric === 'net' || metric === 'delivered_value';
  const lines = list.map((u) => {
    const values = days.map((_, d) => Math.round((big ? 18000 : 4) + rnd(u.id * 31 + d) * (big ? 26000 : 9)));
    return { userId: u.id, name: u.name, values, total: values.reduce((s, x) => s + x, 0) };
  });
  return { metric, board, days, lines, avg: days.map((_, d) => Math.round(lines.reduce((s, l) => s + l.values[d], 0) / lines.length)) };
}
const feed = () => [
  { kind: 'created', userId: 3, name: 'Hamza Tariq', orderName: '#4821', achievement: null, at: ago(4) },
  { kind: 'packed', userId: 7, name: 'Usman Ghani', orderName: '#4816', achievement: null, at: ago(11) },
  { kind: 'confirmed', userId: 4, name: 'Areeba Khan', orderName: '#4819', achievement: null, at: ago(19) },
  { kind: 'achievement', userId: 5, name: 'Bilal Ahmed', orderName: null, achievement: 'Seven days in a row', at: ago(52) },
  { kind: 'cart', userId: 6, name: 'Zoya Farooq', orderName: '#4810', achievement: null, at: ago(95) },
];
const coach = () => ({
  week: addDays(TODAY, -((dow(TODAY) + 6) % 7)),
  source: 'rules',
  generatedAt: iso(TODAY, '09:00'),
  tips: [
    { tag: 'returns', title: 'Returns are highest in Hyderabad', body: 'Zoya has 9 of 31 parcels coming back from Hyderabad. Confirm the address by call before booking.', href: '/performance/agent/6', action: 'Open Zoya' },
    { tag: 'speed', title: 'Evening replies are slow', body: 'After 6 pm the first reply takes about 9 minutes. Before 6 pm it is under 2.', href: null, action: null },
    { tag: 'win', title: 'Hamza turns most chats into orders', body: '31% of his chats end in an order. The team is at 22%.', href: '/performance/agent/3', action: 'Open Hamza' },
  ],
});
function heatmap() {
  const cells = [];
  for (let d = 0; d < 7; d++)
    for (let h = 9; h < 23; h++)
      cells.push({ dow: d, hour: h, medianSec: d === 0 ? null : Math.round(60 + (h > 17 ? 380 : 60) * rnd(d * 24 + h)), n: d === 0 ? 0 : 6 + Math.round(rnd(d + h) * 30) });
  return { cells };
}
function agentProfile(id, role) {
  const u = STAFF.find((s) => s.id === id) ?? STAFF[2];
  const board = u.role === 'agent' ? 'sales' : 'ops';
  const money = role === 'owner' || role === 'admin' || id === VIEWER[role];
  const rows = teamRows(board, money, money);
  const days = days14();
  return {
    user: { id: u.id, name: u.name, role: u.role, status: 'active', joinedAt: iso('2025-03-01', '10:00') },
    board,
    currency: 'PKR',
    moneyHidden: !money,
    row: rows.find((r) => r.userId === u.id) ?? null,
    month: MONTH,
    rankOf: rows.length,
    teamTotals: teamTotals(rows, money && board === 'sales', money),
    days,
    daily: days.map((day, d) => ({
      day,
      net: money && board === 'sales' ? Math.round(14000 + rnd(u.id + d) * 30000) : null,
      kept: board === 'sales' ? Math.round(3 + rnd(u.id * 3 + d) * 6) : 0,
      shipped: board === 'sales' ? Math.round(3 + rnd(u.id * 5 + d) * 5) : 0,
      returned: board === 'sales' ? Math.round(rnd(u.id * 7 + d) * 2) : 0,
      packed: board === 'ops' ? Math.round(20 + rnd(u.id * 9 + d) * 20) : 0,
    })),
    cities:
      board === 'sales'
        ? [
            ['Karachi', 34, 31, 3],
            ['Lahore', 22, 20, 4],
            ['Hyderabad', 12, 11, 4],
            ['Multan', 8, 7, 1],
          ].map(([city, orders, shipped, returned]) => ({ city, orders, shipped, returned, delivered: shipped - returned - 2, rate: returned / shipped }))
        : [],
    reasons:
      board === 'sales'
        ? [
            { label: 'Customer refused', n: 6 },
            { label: 'Not at home', n: 4 },
            { label: 'Wrong address', n: 2 },
          ]
        : [],
    orders:
      board === 'sales'
        ? ['#4821', '#4809', '#4797', '#4780', '#4766'].map((orderName, i) => ({
            orderName,
            customer: ['Ayesha N.', 'Kashif M.', 'Rabia S.', 'Imran J.', 'Sadia P.'][i],
            city: ['Karachi', 'Lahore', 'Hyderabad', 'Karachi', 'Multan'][i],
            net: money ? 3200 + i * 650 : null,
            status: ['pending', 'in_transit', 'delivered', 'delivered', 'returned'][i],
            placedAt: iso(addDays(TODAY, -i), '13:20'),
          }))
        : [],
    activity: [
      { kind: board === 'sales' ? 'created' : 'packed', orderName: '#4821', at: iso(TODAY, '09:50') },
      { kind: board === 'sales' ? 'confirmed' : 'booked', orderName: '#4809', at: iso(addDays(TODAY, -1), '16:05') },
    ],
    notes: role === 'owner' ? [{ id: 1, body: 'Talked about calling before booking Hyderabad orders.', authorId: 1, at: iso(addDays(TODAY, -5), '11:30') }] : [],
    achievements: [
      { key: 'first_order', name: 'First order', hint: 'Create your first order', unlockedAt: iso('2026-03-04', '12:00') },
      { key: 'clean_month', name: 'Clean month', hint: 'Return rate under 10% for a month', unlockedAt: null },
    ],
  };
}
function contests(role) {
  const id = VIEWER[role];
  const standings = teamRows('sales', true, false)
    .map((r) => ({ userId: r.userId, name: r.name, value: r.sales.delivered, place: 0 }))
    .sort((a, b) => b.value - a.value)
    .map((s, i) => ({ ...s, place: i + 1 }));
  const mine = standings.find((s) => s.userId === id);
  const startsAt = iso(`${MONTH}-01`, '00:00');
  const endsAt = iso(lastOfMonth(MONTH), '23:59');
  const sales = {
    id: 3, name: 'December delivered race', description: 'Most delivered orders this month.', metric: 'delivered', metricLabel: 'Orders delivered', unit: 'count',
    lowerIsBetter: false, mode: 'ranked', audience: 'sales', userIds: [], targetValue: null, minValue: null,
    prizes: [{ place: 1, text: 'Dinner for two' }, { place: 2, text: 'Half day off' }],
    startsAt, endsAt, status: 'active', participants: standings.length, leader: standings[0], standings,
    myValue: mine?.value ?? null, myRank: mine?.place ?? null, myProjected: mine ? Math.round(mine.value * 1.3) : null, team: null,
  };
  const ops = {
    id: 4, name: 'Warehouse 5,000 parcels', description: 'Pack 5,000 parcels together this month.', metric: 'packed', metricLabel: 'Parcels packed', unit: 'count',
    lowerIsBetter: false, mode: 'team_goal', audience: 'ops', userIds: [], targetValue: 5000, minValue: null,
    prizes: [{ place: 1, text: 'Team lunch' }],
    startsAt, endsAt, status: 'active', participants: OPS.length, leader: null, standings: [],
    myValue: id === 9 ? packedOf(STAFF[8]) : null, myRank: null, myProjected: null,
    team: { value: 3640, goalMet: false, projected: 4980, top: OPS.map((u) => ({ userId: u.id, name: u.name, value: packedOf(u) * 3 })) },
  };
  if (role === 'agent') return [sales];
  if (role === 'member' || role === 'hr_manager') return [ops];
  return [sales, ops];
}
function allTargets(role) {
  const items = role === 'agent' ? targets(VIEWER.agent) : role === 'owner' || role === 'admin' ? AGENTS.flatMap((u) => targets(u.id)) : [];
  return {
    items,
    roleTargets: role === 'owner' || role === 'admin' ? [{ id: 7, role: 'agent', metric: 'net', metricLabel: 'Net sales', unit: 'money', lowerIsBetter: false, periodType: 'monthly', targetValue: 700000, covers: AGENTS.length }] : [],
  };
}

// ── roles & access (person form) ──
const PERMS = [
  ['chats.pool', 'Chats', 'Answer chats in the pool', 'Sees unassigned chats and their own'],
  ['chats.all', 'Chats', 'See every chat', 'Also chats assigned to other people'],
  ['orders.create', 'Orders', 'Create orders', 'From a chat or the Orders board'],
  ['orders.confirm', 'Orders', 'Confirm orders', 'Confirm, fix addresses, mark no response'],
  ['orders.book', 'Orders', 'Book couriers', 'Book, cancel a booking, post shipper advice'],
  ['orders.dispatch', 'Orders', 'Make loadsheets', 'Hand parcels to the courier'],
  ['orders.returns', 'Orders', 'Receive returns', 'Scan parcels that came back'],
  ['orders.pack', 'Orders', 'Pack parcels', 'Use the pack station'],
  ['orders.mark_paid', 'Orders', 'Mark orders paid', 'Without a courier statement'],
  ['money.view', 'Money', 'See sales money', 'Order values and totals'],
  ['finance.statements', 'Money', 'Courier statements', 'Upload and apply statements'],
  ['pnl.view', 'Money', 'Profit and loss', 'See the P&L and expenses'],
  ['stock.view', 'Stock', 'See stock', 'Stock board and counts'],
  ['stock.adjust', 'Stock', 'Change stock', 'Adjust, count, receive'],
  ['team.manage', 'Team', 'Manage people', 'Add people and set roles'],
  ['attendance.manage', 'Team', 'Manage attendance', 'Edit days and answer requests'],
  ['payroll.manage', 'Team', 'Run payroll', 'Approve and pay'],
  ['performance.view_team', 'Team', 'See team performance', 'Everyone on the board'],
  ['growth.view', 'Marketing', 'See ads and growth', 'Reports only'],
  ['growth.manage', 'Marketing', 'Change ads', 'Budgets, pause, create'],
  ['content.manage', 'Marketing', 'Content and posts', 'Plan, upload, publish'],
  ['pr.manage', 'Marketing', 'Creators', 'PR campaigns and packages'],
  ['couriers.routing', 'Settings', 'Courier routing', 'Which courier serves which city'],
  ['settings.manage', 'Settings', 'Change settings', 'Channels, stores, automation'],
  ['billing.manage', 'Settings', 'Plan and billing', 'Invoices and plan requests'],
].map(([key, group, label, hint]) => ({ key, group, label, hint }));
const ALL_PERMS = PERMS.map((x) => x.key);
const aset = (o = {}) => ({ board: 'none', ranked: false, viewOnly: false, home: '/dashboard', discountMax: null, require2fa: false, tracked: true, lockAfterShift: true, ...o });
const TPL = [
  ['owner', 'Owner', 'Everything, always.', 'owner', ALL_PERMS, aset({ tracked: false, lockAfterShift: false, require2fa: true })],
  ['admin', 'Admin', 'Runs the shop day to day. Everything except the owner seat.', 'admin', ALL_PERMS, aset({ lockAfterShift: false, require2fa: true })],
  ['manager', 'Manager', 'Sees everything, changes nothing.', 'admin', ALL_PERMS.filter((k) => k !== 'billing.manage'), aset({ viewOnly: true, lockAfterShift: false })],
  ['sales_agent', 'Sales agent', 'Answers chats and takes orders.', 'agent', ['chats.pool', 'orders.create', 'orders.confirm', 'money.view'], aset({ board: 'sales', ranked: true, home: '/inbox' })],
  ['order_desk', 'Order desk', 'Confirms and books orders. Opens a chat only from an order.', 'agent', ['orders.create', 'orders.confirm', 'orders.book', 'money.view'], aset({ board: 'sales', ranked: true, home: '/orders/fulfillment' })],
  ['dispatch_lead', 'Dispatch lead', 'Books, dispatches and receives returns.', 'fulfillment', ['orders.book', 'orders.dispatch', 'orders.returns', 'orders.pack', 'stock.view', 'couriers.routing'], aset({ board: 'ops', ranked: true, home: '/orders/fulfillment' })],
  ['packer', 'Packer', 'Packs parcels and counts stock.', 'member', ['orders.pack', 'stock.view'], aset({ board: 'ops', ranked: true, home: '/orders/pack' })],
  ['finance', 'Finance', 'Courier cash, statements and payouts.', 'finance', ['money.view', 'finance.statements', 'orders.mark_paid'], aset({ home: '/finance' })],
  ['hr', 'HR', 'People, attendance and payroll.', 'hr_manager', ['team.manage', 'attendance.manage', 'payroll.manage', 'performance.view_team'], aset({ home: '/team-chat', lockAfterShift: false })],
  ['content_lead', 'Content lead', 'Plans and publishes content.', 'content_manager', ['content.manage', 'pr.manage'], aset({ home: '/content' })],
];
const TEMPLATE_OF_ROLE = { owner: 'owner', admin: 'admin', agent: 'sales_agent', fulfillment: 'dispatch_lead', member: 'packer', finance: 'finance', hr_manager: 'hr', content_manager: 'content_lead' };
const templates = () =>
  TPL.map(([key, name, description, baseRole, permissions, settings]) => ({
    key, name, description, baseRole, permissions, settings, custom: false,
    people: STAFF.filter((s) => TEMPLATE_OF_ROLE[s.role] === key).length,
  }));
const CUSTOM_ROLES = [
  { key: 'custom:1', id: 1, name: 'Senior agent', description: 'Sales agent who may also book couriers.', baseRole: 'agent', baseTemplate: 'sales_agent', permissions: ['chats.pool', 'orders.create', 'orders.confirm', 'orders.book', 'money.view'], settings: aset({ board: 'sales', ranked: true, home: '/inbox', discountMax: 20 }), custom: true, people: 0 },
];
function accessMembers() {
  const tpls = templates();
  return STAFF.map((s) => {
    const t = tpls.find((x) => x.key === TEMPLATE_OF_ROLE[s.role]) ?? tpls[3];
    const add = s.id === 4 ? ['orders.book'] : [];
    const remove = s.id === 5 ? ['money.view'] : [];
    return {
      id: s.id, name: s.name, email: `${s.name.split(' ')[0].toLowerCase()}@meherlane.example`, role: s.role, status: 'active',
      last_seen_at: ago(12 + s.id * 7), role_template: t.key === 'owner' ? null : t.key, custom_role_id: null,
      attendance_tracked: s.role === 'owner' ? false : null, twoFactor: s.id < 3, created_at: iso('2025-03-01', '10:00'),
      access: { templateKey: t.key, templateName: t.name, baseRole: t.baseRole, permissions: [...t.permissions.filter((k) => !remove.includes(k)), ...add], settings: t.settings, added: add, removed: remove },
      overrides: { ...(add.length ? { add } : {}), ...(remove.length ? { remove } : {}) },
    };
  });
}

// ── team chat ──
function threads(role) {
  const me = VIEWER[role];
  const others = STAFF.filter((s) => s.id !== me).slice(0, 4);
  return [
    { id: 1, kind: 'broadcast', title: 'Meher Lane team', otherUserId: null, lastSeen: null, lastMessage: 'Courier pickup is at 4 today.', lastMessageAt: iso(TODAY, '10:12'), unreadCount: 2 },
    ...others.map((u, i) => ({
      id: 10 + u.id,
      kind: 'dm',
      title: u.name,
      otherUserId: u.id,
      online: i < 2,
      lastSeen: i < 2 ? null : iso(TODAY, '08:40'),
      lastMessage: ['Order #4809 is booked.', 'Can you check the Lahore return?', 'Thanks', 'Payslip looks right.'][i],
      lastMessageAt: iso(addDays(TODAY, -i), '09:55'),
      unreadCount: i === 1 ? 1 : 0,
    })),
  ];
}
function messages(threadId, role) {
  const me = VIEWER[role];
  const other = threadId === 1 ? (me === 7 ? 2 : 7) : threadId - 10;
  const texts = ['Morning. Courier pickup is at 4 today.', 'Noted. 38 parcels are ready.', 'Two Hyderabad orders need a call first.', 'Calling them now.'];
  return {
    messages: texts.map((content, i) => ({
      id: threadId * 100 + i,
      threadId,
      senderId: i % 2 ? me : other,
      type: 'text',
      content,
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      clientId: null,
      replyToId: null,
      replyTo: null,
      createdAt: iso(TODAY, `08:${pad(5 + i * 3)}`),
    })),
    nextCursor: null,
    otherReadAt: threadId === 1 ? null : iso(TODAY, '08:20'),
    otherDeliveredAt: threadId === 1 ? null : iso(TODAY, '08:20'),
    ...(threadId === 1 ? { broadcastMembers: STAFF.filter((s) => s.id !== me).map((s) => ({ userId: s.id, name: s.name, lastReadAt: s.id % 2 ? iso(TODAY, '08:30') : null })) } : {}),
  };
}

export default function teamMock(u, ctx = {}) {
  if (String(ctx.method ?? 'GET').toUpperCase() !== 'GET') return undefined;
  const role = ctx.role ?? 'owner';
  const p = u.pathname.replace(/^\/api/, '').replace(/\/$/, '');
  const q = u.searchParams;
  const month = (q.get('month') ?? MONTH).slice(0, 7);
  let m;

  // attendance
  if (p === '/attendance/me/today') return myToday(role);
  if (p === '/attendance/me/payslips') {
    const me = STAFF.find((s) => s.id === VIEWER[role]);
    if (!me || me.role === 'owner') return { currency: 'Rs', payslips: [] };
    const prev = addDays(`${MONTH}-01`, -1).slice(0, 7);
    return {
      currency: 'Rs',
      payslips: [{ run: { id: 4, month: prev, status: 'paid', approvedAt: iso(`${MONTH}-02`, '11:00'), paidAt: iso(`${MONTH}-03`, '15:00'), approvedByUserId: 1 }, slip: payslip(me, prev) }],
    };
  }
  if (p === '/attendance/me') {
    const me = STAFF.find((s) => s.id === VIEWER[role]) ?? STAFF[2];
    const from = (q.get('from') ?? `${MONTH}-01`).slice(0, 10);
    const to = (q.get('to') ?? lastOfMonth(MONTH)).slice(0, 10);
    const ds = range(from, to);
    return { from, to, offDays: ds.filter((d) => dow(d) === 0), rows: role === 'owner' ? [] : ds.map((d) => cell(me, d)).filter(Boolean) };
  }
  if (p === '/attendance/today-board') return todayBoard();
  if (p === '/attendance/refused-checkins')
    return [
      { id: 91, userId: 8, name: 'Nimra Saleem', at: iso(TODAY, '09:41'), code: 'OUTSIDE_OFFICE', message: 'You are 1.4 km from Meher Lane office.', location: { ...loc('gps'), distanceM: 1400, site: null } },
      { id: 88, userId: 9, name: 'Faisal Raza', at: iso(addDays(TODAY, -2), '09:36'), code: 'GPS_WEAK', message: 'GPS signal is too weak. Move near a window and try again.', location: null },
    ];
  if (p === '/attendance/report') return report((q.get('from') ?? addDays(TODAY, -6)).slice(0, 10), (q.get('to') ?? TODAY).slice(0, 10));
  if (p === '/attendance/summary') return summary(month);
  if (p === '/attendance/payroll') return payroll(month, role);
  if (p === '/attendance/adjustments')
    return [
      { id: 1, userId: 4, month, kind: 'bonus', label: 'Eid sale bonus', amount: 5000, note: null, additive: true, createdAt: iso(`${month}-05`, '12:00') },
      { id: 2, userId: 9, month, kind: 'advance', label: 'Advance', amount: 3000, note: 'Paid on the 10th', additive: false, createdAt: iso(`${month}-10`, '12:00') },
    ];
  if (p === '/attendance/settings') return SETTINGS;
  if (p === '/attendance/holidays') {
    const y = q.get('year') ?? TODAY.slice(0, 4);
    return [
      { id: 1, date: `${y}-02-05`, name: 'Kashmir Day' },
      { id: 2, date: `${y}-03-23`, name: 'Pakistan Day' },
      { id: 3, date: `${y}-08-14`, name: 'Independence Day' },
      { id: 4, date: `${y}-12-25`, name: 'Quaid-e-Azam Day' },
    ];
  }
  if (p === '/attendance/members') return members(role);
  if (p === '/attendance/leave/mine') {
    if (role === 'owner') return { requests: [], balance: null };
    const id = VIEWER[role];
    const mine = LEAVE.filter((r) => r.userId === id);
    return {
      requests: mine.length ? mine : [{ ...LEAVE[3], id: 40, userId: id, userName: STAFF.find((s) => s.id === id)?.name, fromDate: addDays(TODAY, -12), toDate: addDays(TODAY, -12) }],
      balance: { year: TODAY.slice(0, 4), quota: 14, used: 5, left: 9 },
    };
  }
  if (p === '/attendance/leave') {
    const s = q.get('status');
    return LEAVE.filter((r) => !s || r.status === s);
  }

  // commissions
  if (p === '/commissions/plans') return PLANS;
  if (p === '/commissions/statement') return statement(month);
  if (p === '/commissions/me') return myEarnings(month, role);
  if (p === '/shipments/pack/stats') return { packedToday: 46, packedThisMonth: 812 };

  // performance
  if (p === '/performance/team') return teamView(q.get('board') === 'ops' || role === 'hr_manager' || role === 'member' ? 'ops' : 'sales', role, q.get('from'), q.get('to'));
  if (p === '/performance/me') return myView(role);
  if (p === '/performance/trend') return trend(q.get('board') === 'ops' ? 'ops' : 'sales', q.get('metric') ?? 'kept');
  if (p === '/performance/heatmap') return heatmap();
  if (p === '/performance/feed') return feed();
  if (p === '/performance/shoutout')
    return { day: addDays(TODAY, -1), currency: 'PKR', sales: { userId: 3, name: 'Hamza Tariq', orders: 11, net: seesMoney(role) ? 46800 : null }, ops: { userId: 7, name: 'Usman Ghani', packed: 64 } };
  if (p === '/performance/coach') return coach();
  if ((m = p.match(/^\/performance\/agent\/(\d+)$/))) return agentProfile(Number(m[1]), role);
  if (p === '/gamification/contests') return contests(role);
  if (p === '/gamification/targets') return allTargets(role);
  if (p === '/team/access/catalog') return { permissions: PERMS, templates: templates(), customRoles: CUSTOM_ROLES };
  if (p === '/team/access/members') return accessMembers();
  if (p === '/team/access/suggestions') return { days: 60, items: [] };
  if (/^\/team\/\d+\/access\/history$/.test(p))
    return [{ id: 1, at: iso(addDays(TODAY, -20), '11:00'), by: 'Meher Qazi', from: 'Sales agent', to: 'Sales agent', added: ['orders.book'], removed: [], roleChanged: false }];
  if (p === '/team') return STAFF.map((s) => ({ id: s.id, name: s.name, email: `${s.name.split(' ')[0].toLowerCase()}@meherlane.example`, status: 'active', role: s.role, last_seen_at: ago(12 + s.id * 7), created_at: iso('2025-03-01', '10:00') }));

  // team chat
  if (p === '/team-chat/roster')
    return STAFF.filter((s) => s.id !== VIEWER[role]).map((s, i) => ({ id: s.id, name: s.name, role: s.role, online: i < 4, lastSeen: i < 4 ? null : iso(TODAY, '08:40') }));
  if (p === '/team-chat/threads') return threads(role);
  if (p === '/team-chat/presence') return { online: [2, 3, 4, 7] };
  if ((m = p.match(/^\/team-chat\/threads\/(\d+)\/messages$/))) return messages(Number(m[1]), role);

  return undefined;
}
