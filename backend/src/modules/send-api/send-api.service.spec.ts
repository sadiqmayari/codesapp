import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import * as http from 'http';
import * as https from 'https';
import type { AddressInfo } from 'net';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter';
import { CacheService } from '../../common/services/cache.service';
import { SharedStateService } from '../../common/services/shared-state.service';
import { InboxService } from '../inbox/inbox.service';
import { MetaClientService } from '../inbox/meta-client.service';
import { MetaWebhookService } from '../inbox/meta-webhook.service';
import { SendApiPublicController } from './send-api-public.controller';
import { SendApiService } from './send-api.service';
import { sign } from './send-api-rules';

/**
 * The real endpoint over HTTP: real controller, service, inbox send and Meta
 * client; only the database and Meta's server are stand-ins.
 */
jest.mock('https', () => {
  const real = jest.requireActual('https');
  return { ...real, request: jest.fn() };
});

type Row = Record<string, any>;
const S1 = 'quiz-secret-quiz-secret-quiz-secret-1';
const S2 = 'perfume-secret-perfume-secret-perfum-2';

/** Just enough Prisma: equality, in, not, notNull. */
function table(rows: Row[]) {
  const hit = (r: Row, w: Row = {}): boolean =>
    Object.entries(w).every(([k, v]) => {
      const x = r[k] ?? null;
      if (v && typeof v === 'object') {
        if ('in' in v) return v.in.includes(x);
        if ('not' in v) return x !== v.not;
      }
      return v === undefined || x === v;
    });
  return {
    rows,
    findMany: async (a: Row = {}) => rows.filter((r) => hit(r, a.where)),
    findFirst: async (a: Row = {}) => rows.find((r) => hit(r, a.where)) ?? null,
    findUnique: async (a: Row) => rows.find((r) => hit(r, a.where)) ?? null,
    count: async (a: Row = {}) => rows.filter((r) => hit(r, a.where)).length,
    create: async (a: Row) => {
      const r = { id: rows.length + 1, ...a.data };
      rows.push(r);
      return r;
    },
    update: async (a: Row) => Object.assign(rows.find((r) => hit(r, a.where)) as Row, a.data),
    updateMany: async (a: Row) => {
      const m = rows.filter((r) => hit(r, a.where));
      m.forEach((r) => Object.assign(r, a.data));
      return { count: m.length };
    },
  };
}

const body = (text: string, language = 'en') => ({ language, components: [{ type: 'BODY', text }] });

function database() {
  return {
    company: table([
      // 3 = own Meta app with a number row; 9 = older single-number setup.
      { id: 3, activation_status: 'active', default_country_code: '92', phone_number_id: 'legacy3', onboarding_status: { completed: true } },
      { id: 9, activation_status: 'active', default_country_code: 'PK', phone_number_id: 'pn9', onboarding_status: { completed: true, metaAccessTokenEncrypted: 'enc:token9', connectedVia: 'facebook' } },
    ]),
    whatsAppNumber: table([{ id: 1, company_id: 3, phone_number_id: 'pn3', status: 'active', is_primary: true, access_token_encrypted: 'enc:token3' }]),
    apiKey: table([
      { id: 1, company_id: 3, name: 'Quiz', secret_encrypted: `enc:${S1}`, whatsapp_number_id: 1, template_ids: [10], countries: null, enabled: true },
      { id: 2, company_id: 9, name: 'Shop', secret_encrypted: `enc:${S2}`, whatsapp_number_id: null, template_ids: [20, 21, 22], countries: null, enabled: true },
    ]),
    template: table([
      { id: 10, company_id: 3, name: 'yg_quiz_code', category: 'authentication', status: 'approved', content: body('{{1}} is your code'), meta_template_id: 'm10' },
      { id: 11, company_id: 3, name: 'secret_offer', category: 'marketing', status: 'approved', content: body('Hi'), meta_template_id: 'm11' },
      { id: 20, company_id: 9, name: 'order_ready', category: 'utility', status: 'approved', content: body('Hi {{1}}, order {{2}} is ready'), meta_template_id: 'm20' },
      { id: 21, company_id: 9, name: 'offer', category: 'marketing', status: 'approved', content: body('Sale'), meta_template_id: 'm21' },
      { id: 22, company_id: 9, name: 'waiting', category: 'utility', status: 'pending', content: body('Hi'), meta_template_id: 'm22' },
    ]),
    apiSend: table([]),
    message: table([]),
    contact: table([]),
    conversation: table([]),
  };
}

describe('Sending API over HTTP', () => {
  let db: ReturnType<typeof database>;
  let app: Awaited<ReturnType<typeof NestFactory.create>>;
  let metaServer: http.Server;
  let api: SendApiService;
  let url = '';
  let modules: Set<number>;
  let calls: { path: string; token: string; body: any }[];
  let reply: (n: number) => { status: number; body: unknown } | null;
  let logs: string[];
  let n = 0;

  beforeEach(async () => {
    db = database();
    modules = new Set([3, 9]);
    calls = [];
    logs = [];
    n = 0;
    reply = (i) => ({ status: 200, body: { messages: [{ id: `wamid.${i}` }] } });
    for (const m of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, m).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(' ')));
    }
    metaServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        calls.push({ path: req.url ?? '', token: String(req.headers.authorization), body: JSON.parse(Buffer.concat(chunks).toString()) });
        const r = reply(calls.length);
        if (!r) return; // never answers
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(r.body));
      });
    });
    await new Promise<void>((r) => metaServer.listen(0, '127.0.0.1', r));
    const port = (metaServer.address() as AddressInfo).port;
    (https.request as unknown as jest.Mock).mockImplementation((o: http.RequestOptions, cb: (r: http.IncomingMessage) => void) => {
      const { agent: _agent, host: _host, ...rest } = o;
      return http.request({ ...rest, host: '127.0.0.1', port }, cb);
    });

    const enc = { decrypt: (s: string) => s.slice(4), encrypt: (s: string) => `enc:${s}`, isUsingPlaceholderKey: () => false };
    const status = { isActive: async (id: number) => (await db.company.findUnique({ where: { id } }))?.activation_status === 'active' };
    const meta = new MetaClientService({ get: () => undefined } as never, db as never, enc as never, {} as never, {} as never);
    const inbox = Object.assign(Object.create(InboxService.prototype), {
      prisma: db,
      companyStatus: status,
      metaClient: meta,
      logger: new Logger('Inbox'),
      gateway: { emitToCompany: () => undefined, emitToConversationScoped: () => undefined },
      metering: { incrementMessages: async () => undefined },
      webhookDispatcher: { dispatch: async () => undefined },
      ticketHooks: { onAgentReply: async () => undefined },
    });
    api = new SendApiService(
      db as never, enc as never, new SharedStateService(), { enabled: async (id: number) => modules.has(id) } as never,
      status as never, meta, inbox, { incrementMessages: async () => undefined, incrementContacts: async () => undefined } as never,
    );
    @Module({
      controllers: [SendApiPublicController],
      providers: [{ provide: SendApiService, useValue: { sendOtp: api.sendOtp.bind(api), sendTemplate: api.sendTemplate.bind(api) } }, CacheService],
    })
    class TestModule {}
    app = await NestFactory.create(TestModule, { rawBody: true, logger: false });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    url = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api/public`;
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
    metaServer.closeAllConnections();
    await new Promise((r) => metaServer.close(r));
  });

  interface Opts { secret?: string; ts?: string; raw?: string; sig?: string | null }
  function signed(b: object, o: Opts) {
    const raw = o.raw ?? JSON.stringify(b);
    const ts = o.ts ?? String(Math.floor(Date.now() / 1000));
    const sig = o.sig === undefined ? sign(o.secret ?? S1, ts, Buffer.from(raw)).toString('hex') : o.sig;
    return { raw, headers: { 'content-type': 'application/json', 'x-codentra-timestamp': ts, ...(sig ? { 'x-codentra-signature': sig } : {}) } };
  }
  async function post(path: string, b: object, o: Opts = {}) {
    const s = signed(b, o);
    const r = await fetch(`${url}/${path}`, { method: 'POST', headers: s.headers, body: s.raw });
    return { status: r.status, json: (await r.json()) as any };
  }
  const otp = (b: object = {}, o?: Opts) => post('otp', { to: '923001234567', code: '482913', id: `id${n++}`, ...b }, o);
  const msg = (b: object = {}, o: Opts = {}) =>
    post('messages', { to: '923001234567', template: 'order_ready', variables: ['Ali', '#1042'], id: `m${n++}`, ...b }, { secret: S2, ...o });

  it('sends a code from the key’s own number; the caller chooses nothing else', async () => {
    expect((await otp({ template: 'secret_offer', companyId: 9, whatsappNumberId: 9, language: 'ur' })).status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0].path).toContain('/pn3/messages');
    expect(calls[0].token).toBe('Bearer token3');
    expect(calls[0].body.template).toMatchObject({ name: 'yg_quiz_code', language: { code: 'en' } });
    expect(JSON.stringify(calls[0].body).match(/482913/g)).toHaveLength(2);
  });

  it('keeps no chat, contact or code', async () => {
    await otp();
    reply = () => ({ status: 400, body: { error: { message: 'Bad parameter 482913', code: 100 } } });
    expect((await otp()).status).toBe(502);
    expect([db.contact.rows, db.conversation.rows, db.message.rows]).toEqual([[], [], []]);
    expect(db.apiSend.rows.map((r) => r.status)).toEqual(['accepted', 'failed']);
    expect(db.apiSend.rows[0]).toMatchObject({ phone_masked: '9230****567', meta_message_id: 'wamid.1', is_code: true });
    expect(JSON.stringify(db.apiSend.rows) + logs.join()).not.toContain('482913');
    expect(logs.join()).toContain('******');
  });

  it('each tenant sends only from its own number (own Meta app and CodesApp app)', async () => {
    expect((await otp()).status).toBe(200);
    expect((await msg()).status).toBe(200);
    expect(calls.map((c) => [c.path.split('/')[2], c.token])).toEqual([['pn3', 'Bearer token3'], ['pn9', 'Bearer token9']]);
    // The other tenant's template is out of reach, and so is its /otp.
    expect((await msg({ template: 'yg_quiz_code' })).status).toBe(403);
    expect((await otp({}, { secret: S2 })).status).toBe(503);
    expect(calls).toHaveLength(2);
  });

  it('refuses unsigned, wrong, stale and repeated requests', async () => {
    expect((await otp({}, { secret: 'x'.repeat(40) })).status).toBe(401);
    expect((await otp({}, { sig: null })).status).toBe(401);
    const now = Math.floor(Date.now() / 1000);
    expect((await otp({}, { ts: String(now - 310) })).status).toBe(401);
    expect((await otp({}, { ts: String(now + 310) })).status).toBe(401);
    expect(calls).toHaveLength(0);
    const same = { raw: '{"to":"923001234567","code":"482913","id":"same"}', ts: String(now) };
    const both = await Promise.all([otp({}, same), otp({}, same)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 401]);
    const upper = sign(S1, same.ts, Buffer.from(same.raw)).toString('hex').toUpperCase();
    expect((await otp({}, { ...same, sig: upper })).status).toBe(401);
    expect(calls).toHaveLength(1);
  });

  it('refuses bad numbers and codes', async () => {
    for (const b of [{ to: '03001234567' }, { to: '447700900000' }, { to: 923001234567 }, { to: undefined }, { code: '12345' }, { code: '1234567' }, { code: 123456 }, { code: 'abcdef' }]) {
      expect((await otp(b)).status).toBe(400);
    }
    expect(calls).toHaveLength(0);
  });

  it('allows 5 codes per number in any 15 minutes', async () => {
    const real = Date.now();
    let shift = 0;
    jest.spyOn(Date, 'now').mockImplementation(() => real + shift);
    const at = async (min: number, b?: object) => {
      shift = min * 60_000;
      return (await otp(b)).status;
    };
    // Four at minute 14 and one at 14.5: a fixed 15-minute block would forget them at minute 15.
    for (let i = 0; i < 4; i++) expect(await at(14)).toBe(200);
    expect(await at(14.5)).toBe(200);
    expect(await at(15.5)).toBe(429);
    expect(await at(15.5, { to: '923009999999' })).toBe(200);
    expect(await at(28.9)).toBe(429);
    expect(await at(29.1)).toBe(200);
  });

  it('answers 502 before the quiz gives up when Meta hangs', async () => {
    reply = () => null;
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const spy = jest.spyOn(AbortSignal, 'timeout').mockImplementation(() => timeout(150));
    expect((await otp()).status).toBe(502);
    expect(spy).toHaveBeenCalledWith(12_000);
    expect((await msg()).status).toBe(502);
  });

  it('is 503 until everything is in place', async () => {
    const check = async (change: () => void) => {
      change();
      (api as unknown as { keys: null }).keys = null;
      expect((await otp()).status).toBe(503);
    };
    await check(() => (db.template.rows[0].status = 'pending'));
    db.template.rows[0].status = 'approved';
    await check(() => (db.apiKey.rows[0].template_ids = [10, 11]));
    await check(() => (db.apiKey.rows[0].template_ids = [11]));
    db.apiKey.rows[0].template_ids = [10];
    await check(() => (db.whatsAppNumber.rows[0].status = 'removed'));
    db.whatsAppNumber.rows[0].status = 'active';
    await check(() => modules.delete(3));
    modules.add(3);
    await check(() => (db.apiKey.rows[0].enabled = false));
    db.apiKey.rows[0].enabled = true;
    await check(() => (db.company.rows[0].activation_status = 'suspended'));
    db.company.rows[0].activation_status = 'active';
    await check(() => db.apiKey.rows.splice(0));
    expect(calls).toHaveLength(0);
  });

  it('sends a normal template through the chat, once per id', async () => {
    const r = await msg({ id: 'order-1042' });
    expect(r).toMatchObject({ status: 200, json: { sent: true, messageId: 'wamid.1' } });
    expect(calls[0].body.template.components).toEqual([{ type: 'body', parameters: [{ type: 'text', text: 'Ali' }, { type: 'text', text: '#1042' }] }]);
    expect(db.message.rows[0]).toMatchObject({ content: 'Hi Ali, order #1042 is ready', client_id: 'api2:order-1042' });
    // Same id again (their retry), then two at once for a new customer.
    expect((await msg({ id: 'order-1042', note: 'retry' })).json.messageId).toBe('wamid.1');
    const twins = await Promise.all([msg({ to: '923007777777', id: 'x', a: 1 }), msg({ to: '923007777777', id: 'x', a: 2 })]);
    expect(twins.map((t) => t.json.messageId)).toEqual(['wamid.2', 'wamid.2']);
    expect(calls).toHaveLength(2);
    expect(db.contact.rows.map((c) => c.phone)).toEqual(['923001234567', '923007777777']);
  });

  it('refuses a message it cannot send, without making a contact', async () => {
    expect((await msg({ variables: ['Ali'] })).status).toBe(400);
    expect((await msg({ id: undefined })).status).toBe(400);
    expect((await msg({ template: 'waiting' })).status).toBe(503);
    expect((await msg({ language: 'ur' })).status).toBe(403);
    expect(db.contact.rows).toHaveLength(0);
    db.contact.rows.push({ id: 1, company_id: 9, phone: '923001234567', status: 'active', opted_out_at: new Date() });
    expect((await msg({ template: 'offer', variables: [] })).status).toBe(403);
    expect(calls).toHaveLength(0);
    reply = () => ({ status: 400, body: { error: { message: 'Template paused', code: 132015 } } });
    expect(await msg()).toMatchObject({ status: 502, json: { code: 'TEMPLATE_MISMATCH' } });
  });

  it('never returns a secret and never lets two keys share one', async () => {
    const input = { name: 'Two', templateIds: [10], whatsappNumberId: 1 };
    await expect(api.createKey(3, 1, { ...input, secret: S2 })).rejects.toMatchObject({ status: 400 });
    await expect(api.createKey(3, 1, { ...input, secret: 'short' })).rejects.toMatchObject({ status: 400 });
    await expect(api.createKey(3, 1, { ...input, secret: 'z'.repeat(32), templateIds: [20] })).rejects.toMatchObject({ status: 400 });
    await expect(api.createKey(9, 1, { ...input, secret: 'z'.repeat(32), templateIds: [20] })).rejects.toMatchObject({ status: 400 });
    await expect(api.updateKey(9, 1, 1, { enabled: false })).rejects.toMatchObject({ status: 404 });
    Object.assign(db, { auditLog: table([]) });
    const made = await api.createKey(3, 1, { ...input, secret: 'z'.repeat(32) });
    expect(JSON.stringify([made, (db as any).auditLog.rows])).not.toContain('zzzz');
  });

  describe('delivery webhook', () => {
    const hook = () => {
      const enqueue = jest.fn(async () => undefined);
      const svc = Object.assign(Object.create(MetaWebhookService.prototype), { prisma: db, jobQueue: { enqueue }, logger: new Logger('Hook') });
      return { enqueue, run: (st: object, co = 3) => svc.handleStatus(co, st, { phoneNumberId: 'pn3', keyCompanyId: 3 }) };
    };
    it('updates the send log of a code, with no retry', async () => {
      await otp();
      const { run, enqueue } = hook();
      await run({ id: 'wamid.1', status: 'delivered' });
      await run({ id: 'wamid.1', status: 'sent' });
      expect(db.apiSend.rows[0].status).toBe('delivered');
      await run({ id: 'wamid.1', status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }] });
      expect(db.apiSend.rows[0]).toMatchObject({ status: 'failed', error: '(131026) Message undeliverable' });
      expect(enqueue).not.toHaveBeenCalled();
    });
    it('still retries other unknown messages, and never crosses tenants', async () => {
      await otp();
      const { run, enqueue } = hook();
      await run({ id: 'wamid.unknown', status: 'sent' });
      await run({ id: 'wamid.1', status: 'read' }, 9);
      expect(enqueue).toHaveBeenCalledTimes(2);
      expect(db.apiSend.rows[0].status).toBe('accepted');
    });
  });
});
