// Mocked local run of the real frontend build to photograph the new frame.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { writeFileSync, readdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const MOCKS = [];
for (const f of readdirSync(new URL('./mocks/', import.meta.url)).filter((x) => x.endsWith('.mjs')).sort()) MOCKS.push((await import(new URL('./mocks/' + f, import.meta.url).href)).default);
import { browser } from 'file:///c:/Users/sadiq/Desktop/Website/codesapp/design/redesign-preview/tools/browser.mjs';
const FE = 'c:/Users/sadiq/Desktop/Website/codesapp/frontend';
const OUT = process.argv[2];
let role = 'owner', design = 'new', out = false; // out: signed out (refresh answers 401)
const next = spawn(process.execPath, [`${FE}/node_modules/next/dist/bin/next`, 'start', '-p', '3457'], { cwd: FE, stdio: 'ignore' });
const mods = new Proxy({}, { get: () => true });
const modules = Object.fromEntries(['growth','growth_lab','competitor_intel','marketing_plan','inventory','content','pr','leaderboard','tickets','social_comments','pack','pnl','social_publish','attendance','payroll','couriers','calls','meta_inbox','commissions','send_api'].map((k) => [k, true]));
const me = () => ({ id: 1, name: 'Hina Malik', email: 'hina@example.com', role, access: process.env.MOCK_ACCESS ? JSON.parse(process.env.MOCK_ACCESS) : null, // MOCK_ACCESS = access JSON (rights, settings.tracked…)
  company: { id: 1, name: 'Meher Lane', logo_url: null, activation_status: 'active', timezone: 'Asia/Karachi', design, contentEnabled: true, prEnabled: true, inventoryEnabled: true, modules } });
const json = (res, data) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ success: true, data, message: 'ok', meta: { total: 3 } })); };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__set') { role = u.searchParams.get('role') || role; design = u.searchParams.get('design') || design; out = u.searchParams.get('out') === '1'; return res.end('ok'); }
  if (out && /^\/api\/(partner\/)?auth\//.test(u.pathname)) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ success: false, message: 'Invalid credentials' })); }
  if (u.pathname === '/api/auth/refresh') return json(res, { accessToken: 'x', user: me() });
  if (u.pathname === '/api/auth/me') return json(res, me());
  if (u.pathname === '/api/billing/account-status') return json(res, { suspendedForBilling: false });
  if (u.pathname === '/api/onboarding/status') return json(res, { step: 5, completed: true });
  if (u.pathname.startsWith('/api/')) { for (const m of MOCKS) { let r; try { r = m(u, { role, design, method: req.method }); } catch (e) { console.log('mock error', u.pathname, e.message); } if (r !== undefined) return json(res, r); } if (process.env.MOCK_LOG) console.log('UNMOCKED', req.method, u.pathname + u.search); }
  if (u.pathname === '/api/team-chat/unread') return json(res, { unread: 3 });

  if (u.pathname === '/api/analytics/orders') { const hrs=[0,0,0,0,0,0,2,5,9,14,22,31,28,24,30,26,19,12,0,0,0,0,0,0].slice(0,18); return json(res, { currency:'PKR', kpis:{ gross:{value:412300,prev:380000}, net:{value:342600,prev:318900}, orders:{value:96,prev:88}, ordersNet:{value:81,prev:77} }, trend: hrs.map((v,i)=>({bucket:`2026-12-20T${String(i).padStart(2,'0')}:00:00`, net:v*1540, gross:v*1800, orders:v})) }); }
  if (u.pathname === '/api/dashboard/manager') return json(res, { needs:{unread:9,unreadOldestMin:101,overdueTickets:2,unconfirmedOld:6}, sparks:null, ads:{spend:38400,spendPrev:36000,roas:3.4,daily:[]}, quality:{deliveryRate:82.4,deliveryRatePrev:84,rtoRate:14.1,rtoRatePrev:13,parcels:2140}, flow:null, heat:null, target:{month:'2026-12',target:9000000,net:5620000,pct:62.4,projected:8700000,neededPerDay:307000,onTrack:false}, hotspots:null, cod:{amount:1284500,parcels:612,oldestDays:64}, stock:{counted:120,notCounted:0,oversold:1,out:2,low:4,expiring:0,latePOs:0,staleHolds:0,runOutBeforeDelivery:[{itemId:1,title:'Canvas tote',stockoutOn:null}]}, conversations:null, brief:[{tone:'bad',text:'Gujranwala sends back 31% of parcels',why:'Store average is 14%. TCS delivers best there.',cta:'Open',href:'/settings/couriers'},{tone:'warn',text:'Target is behind pace',why:'You need Rs 307K a day for the rest of December.',cta:'Open',href:'/growth/forecast'}], modules:{} });
  if (u.pathname === '/api/shipments/queue/lane-counts') return json(res, { toBook:{total:61,confirmed:38,awaiting:23}, inFlight:{total:412,outForDelivery:57}, needsAttention:{total:29,addressIssue:6,returned:5,failed:6,shipperAdvice:12}, delivered:{total:1846} });
  if (u.pathname === '/api/attendance/today-summary') return json(res, { date:'2026-12-20', total:16, present:12, late:2, absent:1, notCheckedIn:1 });
  if (u.pathname === '/api/dashboard/me') return json(res, { queue:{myUnread:6,waitingOver1h:1,pool:4,assignedOpen:14}, nextUp:{conversationId:7,name:'Ayesha Khan',phone:null,lastMessage:'Assalam o alaikum, is the grey shawl still available? I need two before Friday.',waitingMin:38,fromPool:false,orders:3,lifetimeNet:7900,city:'Lahore'}, chats:[{conversationId:8,name:'Bilal Yousaf',lastMessage:'Where is my parcel?',unread:2,waitingMin:72},{conversationId:9,name:'Zoha Ahmed',lastMessage:'Ok send it',unread:1,waitingMin:12}], today:{replies:54,confirmed:11,created:7}, avg30:{replies:61,confirmed:9,created:6}, firstReplySec:212, teamFirstReplySec:340, currency:'PKR' });

  { const now = Date.now(); const iso = (m) => new Date(now - m * 60000).toISOString();
    const C = (id, name, last, m, o = {}) => ({ id, contact: { id, name, phone: '9230012345' + id, email: null }, assigned_user: o.who ? { id: 2, name: o.who } : null, labels: (o.labels || []).map((label) => ({ label })), status: o.status || 'open', last_message: last, last_message_at: iso(m), last_message_id: id * 10, last_message_type: 'text', last_message_direction: o.out ? 'outbound' : 'inbound', last_message_status: o.out ? 'read' : null, unread_count: o.unread || 0, window_expires_at: new Date(now + 20 * 3600e3).toISOString(), pinned_at: o.pin ? iso(900) : null, ai_autoreply: o.ai ? true : null, channel: o.ch || 'whatsapp', updated_at: iso(m) });
    const rows = [C(7, 'Ayesha Khan', 'Is the grey shawl still available? I need two before Friday.', 38, { unread: 2, pin: 1, who: 'Sana', labels: ['VIP'] }), C(8, 'Bilal Yousaf', 'Where is my parcel?', 72, { unread: 1 }), C(9, 'Zoha Ahmed', 'Ok send it', 12, { unread: 1, who: 'Nida', ch: 'instagram' }), C(10, 'Komal Raza', 'Shukria, mil gaya', 95, { out: 1 }), C(11, 'Hamza Sheikh', 'Please cancel the mug, keep the tote', 180, { who: 'Sana', labels: ['Exchange'] }), C(12, 'Fatima Noor', 'Voice message', 300, { ai: 1 }), C(13, 'Usman Tariq', 'Thanks!', 1500, { status: 'resolved', out: 1 })];
    if (u.pathname === '/api/inbox/conversations') return json(res, rows);
    const m = u.pathname.match(/^\/api\/inbox\/conversations\/(\d+)(\/messages)?$/);
    if (m) { const r = rows.find((x) => x.id === +m[1]) || rows[0];
      if (!m[2]) return json(res, { ...r, labels: r.labels.map((l, i) => ({ id: i + 1, label: l.label })), contact: { ...r.contact, city: 'Lahore', status: 'active', tags: ['VIP'] }, contact_id: r.id, cleared_before: null, via_number: { label: 'Main', phone: '923127000000' } });
      const M = (id, dir, content, min, o = {}) => ({ id, conversation_id: r.id, message_type: 'text', direction: dir, content, media_url: null, media_expired: false, status: dir === 'outbound' ? 'read' : 'delivered', read_at: null, timestamp: iso(min), created_at: iso(min), user: dir === 'outbound' ? { id: 2, name: 'Sana' } : null, user_id: dir === 'outbound' ? 2 : null, ...o });
      return json(res, { rows: [M(6, 'inbound', 'I need two before Friday.', 38), M(5, 'inbound', 'Assalam o alaikum, is the grey shawl still available?', 39), M(4, 'outbound', 'Your order #61676 is with Leopards, it reaches you tomorrow.', 1440), M(3, 'inbound', 'When will my last order arrive?', 1450), M(2, 'outbound', 'Welcome to Meher Lane! How can we help?', 2900), M(1, 'inbound', 'Hello', 2910)], nextCursor: null }); }
  }
  if (u.pathname === '/api/inbox/pins/by-agent') return json(res, { max: 3, summary: { total: 0, waiting: 0, stale: 0, resolved: 0 }, agents: [] });
  if (u.pathname === '/api/shopify/orders/by-contact') return json(res, { orders: [], lifetime: null });
  if (u.pathname.startsWith('/api/tickets')) return json(res, { rows: [], total: 0 });
  if (u.pathname.startsWith('/api/ai/agent/state')) return json(res, { state: 'off' });

  if (u.pathname === '/api/shipments/queue') { const Q = (n, name, city, total, o = {}) => ({ orderGid: 'gid://shopify/Order/' + n, orderName: '#' + n, adminUrl: null, storeId: null, storeLabel: null, customerName: name, phone: '03001234567', email: null, customerOrdersCount: o.cnt || 1, city, address: 'House 12, Street 4', totalPrice: total, totalOutstanding: o.paid ? 0 : total, currency: 'PKR', courierInvoiceNumber: null, items: [{ title: 'Pashmina shawl', quantity: 2 }], itemsSummary: o.items || '2 × Pashmina shawl, 1 × Mug', financialStatus: o.paid ? 'paid' : 'pending', fulfillmentStatus: null, confirmationStatus: o.conf || 'confirmed', archived: false, createdAt: new Date(Date.now() - (o.h || 2) * 3600e3).toISOString(), suggestedCourier: 'leopards', suggestedCityCode: 'LHE', availableCouriers: ['leopards', 'trax', 'postex'], needsCityMapping: false, shipment: o.sh || null });
    return json(res, { rows: [Q(61676, 'Ayesha Khan', 'Lahore', 4250), Q(61677, 'Bilal Yousaf', 'Karachi', 2750, { conf: 'pending', h: 26 }), Q(61678, 'Zoha Ahmed', 'Islamabad', 8900, { paid: 1, items: '1 × Khaddar throw' }), Q(61679, 'Hamza Sheikh', 'Gujranwala', 3100, { sh: { id: 5, status: 'attempted', courierType: 'leopards', trackingNumber: 'LE7501234567', shipperAdviceRequiredAt: new Date().toISOString(), shipperAdviceRequiredRaw: 'Shipper Advice Requested' } }), Q(61680, 'Fatima Noor', 'Multan', 5600, { sh: { id: 6, status: 'in_transit', courierType: 'trax', trackingNumber: '202612345678' } })], total: 5, page: 1, pageSize: 50, multiStore: false }); }
  if (u.pathname === '/api/shipments/couriers') return json(res, { bookable: ['leopards', 'trax', 'postex'], configured: ['leopards', 'trax', 'postex'] });
  if (u.pathname === '/api/dashboard/plan-access') return json(res, null);

  if (u.pathname === '/api/shopify/orders/detail') { const t = (h) => new Date(Date.now() - h * 3600e3).toISOString(); return json(res, { order: { orderGid: 'gid://shopify/Order/61680', orderName: '#61680', orderNumber: '61680', numericId: '61680', adminUrl: null, storeId: null, storeLabel: null, storeIsPrimary: true, customerName: 'Fatima Noor', phone: '03001234567', email: null, city: 'Multan', address1: 'House 12, Street 4, Gulgasht', address2: null, countryCode: 'PK', totalPrice: 5600, totalOutstanding: 5600, subtotalPrice: 5400, totalDiscounts: 0, totalShipping: 200, totalTax: 0, currency: 'PKR', financialStatus: 'pending', paymentGateway: 'cod', gatewayReconciledAt: null, fulfillmentStatus: 'fulfilled', deliveryStatus: null, trackingCompany: 'Trax', trackingNumber: '202612345678', deliveredAt: null, cancelledAt: null, archivedAt: null, manualConfirmedAt: t(40), internalNote: null, courierInvoiceNumber: null, source: null, createdAt: t(50), publicTrackingUrl: null }, lineItems: [{ title: 'Pashmina shawl', quantity: 2, price: '2700' }], lineItemsSummary: '2 × Pashmina shawl', callLogs: [], teamActions: [], createdByAgent: { id: 2, name: 'Sana' }, assignedAgent: null, shipment: { id: 6, courierType: 'trax', status: 'in_transit', trackingNumber: '202612345678', trackingUrl: null, city: 'Multan', bookedAt: t(30), deliveredAt: null, cancelledAt: null, settledAt: null, invoiceId: null, loadsheetBatchId: 3, lastStatusRaw: 'In transit', shipperAdvice: null }, confirmation: { status: 'confirmed', sentAt: t(49), respondedAt: t(40) }, conversationId: null, sameNumberInOtherStores: 0 }); }
  if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/socket.io')) return json(res, []);
  const p = http.request({ host: '127.0.0.1', port: 3457, path: req.url, method: req.method, headers: { ...req.headers, cookie: 'refresh_token=x; ag_refresh_token=x' } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  p.on('error', () => { res.writeHead(502); res.end(); });
  req.pipe(p);
}).listen(3456);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch('http://127.0.0.1:3457/login'); break; } catch { await wait(500); } }
const b = await browser(); const p = await b.page();
const shots = JSON.parse(process.argv[3]);
try {
  for (const s of shots) {
    await fetch(`http://127.0.0.1:3456/__set?role=${s.role || 'owner'}&design=${s.design || 'new'}&out=${s.out ? 1 : 0}`);
    await p.size(s.w, s.h, 1);
    await p.goto(`http://127.0.0.1:3456${s.path}`);
    await p.eval(`localStorage.setItem('ca_theme','${s.theme || 'light'}');localStorage.removeItem('ca_design_legacy');localStorage.setItem('sa_theme','${s.saTheme || 'codesapp'}')`);
    await p.goto(`http://127.0.0.1:3456${s.path}`);
    await p.wait(2500);
    if (s.js) { await p.eval(s.js); await p.wait(700); }
    writeFileSync(`${OUT}/${s.name}.png`, await p.shot());
    const bars = await p.eval(`(document.querySelectorAll('meta[name="theme-color"]').length)+' '+(document.querySelector('meta[name="theme-color"]')||{}).content+' '+document.documentElement.style.backgroundColor+' w'+document.documentElement.scrollWidth`);
    console.log(s.name, '['+(bars?.value ?? bars)+']', p.errors.slice(-3).join(' | ').slice(0, 300));
  }
} finally { p.close(); await b.close(); srv.close(); next.kill(); }
process.exit(0);
