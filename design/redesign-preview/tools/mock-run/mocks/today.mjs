// Mock API data for the new-design Today screens. Invented shop "Meher Lane";
// every name, number and order below is made up.
const H = 3_600_000;
const D = 24 * H;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const ahead = (ms) => new Date(Date.now() + ms).toISOString();
const ymd = (d = new Date()) => d.toISOString().slice(0, 10);
const at = (hh, mm = 0) => {
  const d = new Date();
  d.setHours(hh, mm, 0, 0);
  return d.toISOString();
};

const aging = (a, b, c, d) => ({ d0_15: a, d16_30: b, d31_60: c, d60plus: d });

function pendingPayments() {
  const couriers = [
    { courier: 'leopards', receivable: 412600, receivableCount: 148, inTransitCount: 96, inTransitExpected: 268400, aging: aging(301200, 84900, 26500, 0), oldestDays: 41, currency: 'PKR' },
    { courier: 'postex', receivable: 236150, receivableCount: 87, inTransitCount: 64, inTransitExpected: 171300, aging: aging(198650, 37500, 0, 0), oldestDays: 22, currency: 'PKR' },
    { courier: 'trax', receivable: 118900, receivableCount: 43, inTransitCount: 31, inTransitExpected: 82750, aging: aging(74300, 21600, 14200, 8800), oldestDays: 67, currency: 'PKR' },
    { courier: 'tcs', receivable: 54300, receivableCount: 19, inTransitCount: 12, inTransitExpected: 33900, aging: aging(54300, 0, 0, 0), oldestDays: 9, currency: 'PKR' },
  ];
  const sum = (k) => couriers.reduce((a, c) => a + c[k], 0);
  return {
    couriers,
    totals: {
      receivable: sum('receivable'),
      receivableCount: sum('receivableCount'),
      inTransitCount: sum('inTransitCount'),
      inTransitExpected: sum('inTransitExpected'),
      aging: aging(628450, 144000, 40700, 8800),
      oldestDays: 67,
    },
    unstampedCount: 3,
    currency: 'PKR',
  };
}

function shortfalls() {
  const items = [
    { invoiceId: 318, courier: 'leopards', invoiceNumber: 'LCS-88214', statementDate: ago(3 * D), orderName: '#4182', trackingNumber: 'KI7502918834', expectedCod: 4850, paidCod: 3850, shortfall: 1000, currency: 'PKR', resolution: null, resolvedAt: null, note: null },
    { invoiceId: 318, courier: 'leopards', invoiceNumber: 'LCS-88214', statementDate: ago(3 * D), orderName: '#4167', trackingNumber: 'KI7502918790', expectedCod: 2990, paidCod: 2490, shortfall: 500, currency: 'PKR', resolution: null, resolvedAt: null, note: null },
    { invoiceId: 311, courier: 'postex', invoiceNumber: 'PX-20417', statementDate: ago(6 * D), orderName: '#4109', trackingNumber: '21040098127745', expectedCod: 6400, paidCod: 5900, shortfall: 500, currency: 'PKR', resolution: null, resolvedAt: null, note: null },
    { invoiceId: 305, courier: 'trax', invoiceNumber: 'TRX-55120', statementDate: ago(11 * D), orderName: '#4051', trackingNumber: '202611204417', expectedCod: 3600, paidCod: 0, shortfall: 3600, currency: 'PKR', resolution: null, resolvedAt: null, note: null },
  ];
  return {
    items,
    truncated: false,
    resolvedHidden: 2,
    couriers: [
      { courier: 'leopards', count: 2, total: 1500 },
      { courier: 'postex', count: 1, total: 500 },
      { courier: 'trax', count: 1, total: 3600 },
    ],
    totals: { count: 4, total: 5600 },
    currency: 'PKR',
  };
}

function invoices() {
  const row = (id, courierType, courierName, invoiceNumber, status, days, rows, cod, ded, extra = {}) => ({
    id,
    courierType,
    courierName,
    invoiceNumber,
    chequeNumber: null,
    excludedOtherAccount: null,
    reportDate: ago(days * D),
    currency: 'PKR',
    sourceFileUrl: null,
    pdfUrl: null,
    status,
    totalRows: rows,
    paidRows: rows - 2,
    codCollected: cod,
    deductions: ded,
    netPayable: cod - ded,
    appliedAt: status === 'applied' ? ago((days - 0.5) * D) : null,
    erpPostedAt: null,
    erpPostedBy: null,
    createdAt: ago((days - 0.2) * D),
    isRollup: false,
    period: null,
    ...extra,
  });
  return [
    row(324, 'leopards', 'Leopards', 'LCS-88301', 'parsed', 0.4, 142, 398400, 31250),
    row(323, 'postex', 'PostEx', 'PX-20466', 'parsed', 1, 88, 241900, 19800),
    row(321, 'tcs', 'TCS', 'TCS-12Dec-18Dec-2026', 'failed', 2, 36, 96200, 8100),
    row(318, 'leopards', 'Leopards', 'LCS-88214', 'applied', 3, 131, 366750, 28900),
    row(315, 'trax', 'Trax', 'TRX-55188', 'applied', 5, 57, 152300, 12650, { erpPostedAt: ago(4 * D), erpPostedBy: 'Hania Qureshi' }),
    row(311, 'postex', 'PostEx', 'PX-20417', 'applied', 6, 93, 259100, 21400),
    row(305, 'trax', 'Trax', 'TRX-55120', 'applied', 11, 49, 131800, 10900, { erpPostedAt: ago(9 * D), erpPostedBy: 'Hania Qureshi' }),
    row(298, 'leopards', 'Leopards', 'LCS-87990', 'applied', 15, 156, 431200, 34100, { erpPostedAt: ago(13 * D), erpPostedBy: 'Hania Qureshi' }),
  ];
}

const prepaid = () => ({
  bankDeposit: { deliveredCount: 14, deliveredValue: 61800, inTransitCount: 6, inTransitValue: 24300, currency: 'PKR' },
  cardPayments: { deliveredCount: 37, deliveredValue: 148250, inTransitCount: 11, inTransitValue: 46900, currency: 'PKR' },
});

const staging = () => ({
  couriers: [
    { courier: 'leopards', total: 46, withTracking: 46, oldestDays: 1 },
    { courier: 'postex', total: 31, withTracking: 30, oldestDays: 0 },
    { courier: 'trax', total: 12, withTracking: 12, oldestDays: 2 },
    { courier: 'tcs', total: 5, withTracking: 5, oldestDays: 0 },
  ],
  totals: { total: 94, withTracking: 93 },
});

const loadsheets = () => [
  { id: 912, courier_type: 'leopards', status: 'ready', courier_loadsheet_id: '8214407', pdf_media_url: null, shipment_count: 58, error: null, created_at: at(11, 20) },
  { id: 911, courier_type: 'postex', status: 'ready', courier_loadsheet_id: 'PXL-66103', pdf_media_url: null, shipment_count: 41, error: null, created_at: at(10, 45) },
  { id: 910, courier_type: 'trax', status: 'awaiting_pdf', courier_loadsheet_id: '330912', pdf_media_url: null, shipment_count: 17, error: null, created_at: at(10, 5) },
];

function returnsHistory() {
  const day = ymd();
  return {
    days: [
      {
        day,
        from: at(0, 0),
        to: at(23, 59),
        parcels: 9,
        couriers: [
          { courier: 'leopards', count: 5 },
          { courier: 'postex', count: 3 },
          { courier: 'trax', count: 1 },
        ],
      },
    ],
    totalParcels: 9,
  };
}

function myToday() {
  return {
    date: ymd(),
    dayKind: 'work',
    holidayName: null,
    workStart: '09:30',
    workEnd: '18:30',
    effectiveEnd: '18:30',
    graceMinutes: 10,
    checkinOpensAt: '09:00',
    checkinCutoff: '12:00',
    checkoutOpensAt: '18:30',
    exemptLate: false,
    flexible: false,
    neverLate: false,
    requireOfficeNetwork: false,
    onOfficeNetwork: null,
    requireLocation: false,
    officeSites: [],
    lockAfterShift: false,
    appLocksAt: null,
    appReopensLabel: null,
    requiredMinutes: null,
    autoCheckout: { mode: 'off', afterEndMin: 60, maxHours: 12, creditAt: 'activity' },
    excluded: false,
    record: {
      date: ymd(),
      status: 'present',
      checkInAt: at(9, 26),
      checkOutAt: null,
      isLate: false,
      missedCheckout: false,
      checkoutSource: null,
      lastActiveAt: ago(4 * 60_000),
      workedMinutes: null,
      note: null,
      overridden: false,
      checkInLocation: null,
    },
  };
}

function todayBoard() {
  const p = (userId, name, role, lane, inAt, extra = {}) => ({
    userId,
    name,
    role,
    flexible: false,
    start: '09:30',
    end: '18:30',
    requiredMinutes: null,
    lane,
    checkInAt: inAt,
    checkOutAt: null,
    status: lane === 'in' || lane === 'late' ? 'present' : lane === 'leave' ? 'leave' : lane === 'absent' ? 'absent' : null,
    halfDay: false,
    lateByMin: 0,
    autoClosedYesterday: false,
    checkInLocation: null,
    refused: null,
    ...extra,
  });
  return {
    date: ymd(),
    now: new Date().toISOString(),
    holidayName: null,
    checkinWindow: 150,
    people: [
      p(11, 'Sana Mirza', 'agent', 'in', at(9, 21)),
      p(12, 'Bilal Chaudhry', 'agent', 'in', at(9, 28)),
      p(13, 'Areeba Lodhi', 'agent', 'late', at(10, 12), { lateByMin: 32 }),
      p(14, 'Hamza Tariq', 'fulfillment', 'in', at(9, 5)),
      p(15, 'Nimra Sheikh', 'member', 'in', at(9, 30), { autoClosedYesterday: true }),
      p(16, 'Usman Ghani', 'member', 'late', at(10, 41), { lateByMin: 61 }),
      p(17, 'Hania Qureshi', 'finance', 'in', at(9, 33)),
      p(18, 'Zoya Rehman', 'content_manager', 'not_in', null, {
        refused: { at: at(9, 40), code: 'OUTSIDE_OFFICE', message: 'You are 1.4 km from the office.', count: 2, location: null },
      }),
      p(19, 'Danish Iqbal', 'videographer', 'not_in', null),
      p(20, 'Maham Javed', 'pr_manager', 'leave', null),
      p(21, 'Faizan Baig', 'member', 'absent', null),
      p(22, 'Rida Anwar', 'agent', 'in', at(9, 18), { flexible: true, requiredMinutes: 480, end: null }),
      p(23, 'Shahzaib Noor', 'graphic_designer', 'off', null),
    ],
  };
}

const leaveRequests = () => [
  { id: 71, userId: 13, userName: 'Areeba Lodhi', userRole: 'agent', kind: 'leave', leaveType: 'casual', paid: true, fromDate: ymd(new Date(Date.now() + 2 * D)), toDate: ymd(new Date(Date.now() + 3 * D)), reqCheckIn: null, reqCheckOut: null, reason: 'Family wedding in Multan', status: 'pending', reviewNote: null, reviewedAt: null, createdAt: ago(5 * H) },
  { id: 70, userId: 15, userName: 'Nimra Sheikh', userRole: 'member', kind: 'correction', leaveType: null, paid: true, fromDate: ymd(new Date(Date.now() - D)), toDate: ymd(new Date(Date.now() - D)), reqCheckIn: null, reqCheckOut: '18:40', reason: 'Forgot to check out', status: 'pending', reviewNote: null, reviewedAt: null, createdAt: ago(3 * H) },
  { id: 69, userId: 19, userName: 'Danish Iqbal', userRole: 'videographer', kind: 'leave', leaveType: 'sick', paid: true, fromDate: ymd(), toDate: ymd(), reqCheckIn: null, reqCheckOut: null, reason: 'Fever', status: 'pending', reviewNote: null, reviewedAt: null, createdAt: ago(2 * H) },
];

function tickets() {
  const rows = [
    { id: 508, ticket_number: 'TKT-0508', conversation_id: 9041, type: 'wrong_item', status: 'open', linked_order_name: '#4176', created_by: 'agent', created_at: ago(26 * H), updated_at: ago(3 * H), closed_at: null, first_response_at: ago(25 * H), contact: { id: 3301, name: 'Kiran Abbasi', phone: '923001110042' }, assigned_user: null, assigned_user_id: null, conversation: { channel: 'whatsapp' }, resolution_code: null, reason_code: null, priority: 'high', description: 'Got the beige set, ordered the green one.' },
  ];
  return { rows, total: 7, page: 1, limit: 1, counts: { all: 41, open_any: 7, open: 4, in_progress: 2, awaiting_customer: 1, mine: 3, unassigned: 2 } };
}

function content() {
  const it = (id, title, status, o = {}) => ({
    id,
    company_id: 1,
    created_by_user_id: 2,
    title,
    caption: null,
    media_type: null,
    planned_media_type: 'image',
    platform: 'instagram',
    drive_file_id: null,
    mime: null,
    size_bytes: null,
    status,
    review_feedback: null,
    reviewed_by_user_id: null,
    reviewed_at: null,
    assignee_user_id: 1,
    collection_id: null,
    reference_drive_file_id: null,
    reference_media_type: null,
    scheduled_publish_at: null,
    deadline: null,
    published_at: null,
    created_at: ago(6 * D),
    updated_at: ago(1 * D),
    ...o,
  });
  return [
    it(201, 'Winter shawl reel: unboxing', 'in_review', { media_type: 'video', planned_media_type: 'video', drive_file_id: 'mock-201', updated_at: ago(20 * H), scheduled_publish_at: at(19, 0) }),
    it(202, 'Lawn restock carousel', 'uploaded', { media_type: 'image', drive_file_id: 'mock-202', updated_at: ago(7 * H) }),
    it(203, 'Founder note: why hand block print', 'in_review', { media_type: 'image', drive_file_id: 'mock-203', platform: 'facebook', updated_at: ago(2 * H) }),
    it(204, 'Size guide story', 'needs_changes', { review_feedback: 'Text is too small on phones', media_type: 'image', drive_file_id: 'mock-204', deadline: ago(1 * D) }),
    it(205, 'Customer review collage', 'planned', { deadline: ahead(1 * D) }),
    it(206, 'Eid edit teaser', 'planned', { planned_media_type: 'video', platform: 'tiktok', deadline: ago(2 * D) }),
    it(207, 'Behind the scenes: packing day', 'planned', { planned_media_type: 'video', deadline: ahead(4 * D), assignee_user_id: 19 }),
    it(208, 'Free delivery weekend banner', 'approved', { media_type: 'image', drive_file_id: 'mock-208', scheduled_publish_at: at(20, 30), reviewed_at: ago(1 * D) }),
    it(209, 'New arrivals lookbook', 'approved', { media_type: 'image', drive_file_id: 'mock-209', reviewed_at: ago(2 * D) }),
    it(210, 'Kurta care tips', 'published', { media_type: 'image', drive_file_id: 'mock-210', published_at: ago(3 * D) }),
    it(211, 'Shawl styling: three ways', 'published', { media_type: 'video', drive_file_id: 'mock-211', published_at: ago(5 * D) }),
  ];
}

function prSubmissions(status) {
  const total = status === 'new' ? 6 : status === 'approved' ? 3 : 14;
  const row = {
    id: status === 'approved' ? 87 : 92,
    company_id: 1,
    campaign_id: 4,
    influencer_id: 55,
    influencer_name: status === 'approved' ? 'Mehak Saleem' : 'Iqra Naveed',
    phone: '923001110077',
    email: null,
    city: 'Lahore',
    address: null,
    instagram: status === 'approved' ? '@mehak.styles' : '@iqra.wears',
    tiktok: null,
    follower_count: status === 'approved' ? 48200 : 23900,
    product_wishlist: 'Winter shawl, olive',
    form_data: { videosCount: '2' },
    status: status || 'new',
    decided_by_user_id: null,
    decided_at: null,
    shopify_order_gid: null,
    order_name: null,
    outcome: null,
    post_url: null,
    posted_at: null,
    created_at: ago(9 * H),
    campaign: { id: 4, name: 'Winter shawls' },
    videos: [],
    verified_at: ago(8 * H),
    verified_phone: '923001110077',
    phone_country: 'PK',
    ip_country: null,
    flags: [],
    conversation_id: 9102,
    influencer: { id: 55, status: 'active', packages_count: 0 },
  };
  return { rows: [row], total, page: 1, limit: 1 };
}

function prOrders() {
  const o = (submissionId, influencerName, orderName, shipmentStatus, delivered, promised, days, courierType = 'leopards') => ({
    submissionId,
    influencerId: submissionId + 100,
    influencerName,
    campaign: { id: 4, name: 'Winter shawls' },
    videosDelivered: delivered,
    videosPromised: promised,
    sentAt: ago(days * D),
    orderGid: `gid://shopify/Order/90000${submissionId}`,
    orderName,
    financialStatus: 'paid',
    fulfillmentStatus: 'fulfilled',
    shipmentId: 7000 + submissionId,
    shipmentStatus,
    courierType,
    trackingNumber: `KI75029${submissionId}01`,
    trackingUrl: null,
    total: 0,
    outstanding: 0,
    currency: 'PKR',
    createdAt: ago(days * D),
    itemsSummary: '1 x Winter shawl',
    cancelled: false,
    archived: false,
  });
  return [
    o(81, 'Laiba Farooqi', '#4120', 'delivered', 2, 2, 12),
    o(82, 'Hira Baloch', '#4133', 'delivered', 0, 2, 9),
    o(83, 'Anum Rizvi', '#4141', 'delivered', 1, 3, 8, 'postex'),
    o(84, 'Sidra Yousuf', '#4159', 'in_transit', 0, 2, 3),
    o(85, 'Komal Aziz', '#4171', 'out_for_delivery', 0, 2, 2, 'postex'),
    o(86, 'Fizza Kazmi', '#4180', 'booked', 0, 2, 1),
  ];
}

const prChats = () => [
  { conversationId: 9102, submissionId: 92, influencerName: 'Iqra Naveed', instagram: '@iqra.wears', phone: '923001110077', status: 'new', campaign: { id: 4, name: 'Winter shawls' }, lastMessage: 'Can I pick the olive one?', lastMessageAt: ago(40 * 60_000), unread: 2, windowOpen: true, assignedTo: null },
  { conversationId: 9097, submissionId: 84, influencerName: 'Sidra Yousuf', instagram: '@sidra.y', phone: '923001110081', status: 'sent', campaign: { id: 4, name: 'Winter shawls' }, lastMessage: 'When will the parcel reach?', lastMessageAt: ago(3 * H), unread: 1, windowOpen: true, assignedTo: null },
  { conversationId: 9088, submissionId: 81, influencerName: 'Laiba Farooqi', instagram: '@laiba.f', phone: '923001110063', status: 'sent', campaign: { id: 4, name: 'Winter shawls' }, lastMessage: 'Both videos are up now.', lastMessageAt: ago(26 * H), unread: 0, windowOpen: false, assignedTo: null },
];

function planAccess() {
  const mod = (key, label, group, on, setByCodesApp = false) => ({ key, label, group, on, note: null, setByCodesApp });
  return {
    plan: 'Growth',
    status: 'active',
    cycle: { start: ago(12 * D), end: ahead(18 * D) },
    graceUntil: null,
    unpaid: { count: 0, amount: 0 },
    limits: [
      { key: 'contacts', label: 'Contacts', used: 18420, limit: 30000, planLimit: 25000, custom: true },
      { key: 'templates', label: 'Templates', used: 34, limit: 60, planLimit: 60, custom: false },
      { key: 'users', label: 'Team members', used: 13, limit: 15, planLimit: 15, custom: false },
    ],
    usageLimitAction: { value: 'block', custom: false },
    ai: { on: true, adminDisabled: false, spentCents: 1840, tenantCapCents: 4000, ceilingCents: 6000, ceilingCustom: false, effectiveCapCents: 4000 },
    modules: [
      mod('couriers', 'Couriers', 'Commerce', true),
      mod('inventory', 'Stock', 'Commerce', true),
      mod('tickets', 'Tickets', 'Conversations', true),
      mod('growth', 'Ads', 'Growth', true),
      mod('attendance', 'Attendance', 'Team', true),
      mod('pnl', 'Profit and loss', 'Finance', true, true),
      mod('calls', 'WhatsApp calling', 'Conversations', false),
    ],
    overrides: ['Contacts limit raised to 30,000'],
  };
}

export default function today(u, ctx = {}) {
  if ((ctx.method ?? 'GET') !== 'GET') return undefined;
  const p = u.pathname.replace(/\/+$/, '');
  const q = u.searchParams;
  switch (p) {
    // owner / admin
    case '/api/dashboard/layout':
      return { layout: { hidden: [] }, own: false, teamDefault: null };
    case '/api/dashboard/plan-access':
      return planAccess();
    // order desk
    case '/api/tickets':
      return tickets();
    // dispatch lead
    case '/api/shipments/loadsheets/staging':
      return staging();
    case '/api/shipments/loadsheets/list':
      return loadsheets();
    case '/api/shipments/returns-history':
      return returnsHistory();
    // packer (and dispatch lead's own count)
    case '/api/shipments/pack/stats':
      return ctx.role === 'member' ? { packedToday: 64, packedThisMonth: 1312 } : { packedToday: 11, packedThisMonth: 208 };
    case '/api/attendance/me/today':
      return myToday();
    // finance
    case '/api/shipments/pending-payments':
      return pendingPayments();
    case '/api/shipments/pending-payments/shortfalls':
      return shortfalls();
    case '/api/shipments/courier-invoices':
      return invoices();
    case '/api/shipments/prepaid-payments':
      return prepaid();
    // HR
    case '/api/attendance/today-board':
      return todayBoard();
    case '/api/attendance/leave':
      return leaveRequests();
    // content and PR
    case '/api/content':
      return content();
    case '/api/pr/submissions':
      return prSubmissions(q.get('status') ?? '');
    case '/api/pr/orders':
      return prOrders();
    case '/api/pr/chats':
      return prChats();
    default:
      return undefined;
  }
}
