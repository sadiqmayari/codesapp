import { createHmac } from 'crypto';
import { PublicOtpService } from './public-otp.service';

const SECRET = 's'.repeat(40);

function make(env: Record<string, string | undefined> = {}, fail?: Error) {
  const all: Record<string, string | undefined> = {
    PUBLIC_OTP_SECRET: SECRET, PUBLIC_OTP_COMPANY_ID: '7', PUBLIC_OTP_TEMPLATE: 'quiz_code', ...env,
  };
  const store = new Map<string, unknown>();
  const sent: unknown[][] = [];
  const meta = {
    resolveSendNumber: async () => ({ phoneNumberId: 'pn', whatsappNumberId: 3 }),
    sendMessage: async (...a: unknown[]) => { if (fail) throw fail; sent.push(a); return { messaging_product: 'whatsapp' }; },
  };
  const svc = new PublicOtpService(
    { get: (k: string) => all[k] } as never,
    { get: (k: string) => store.get(k), set: (k: string, v: unknown) => store.set(k, v) } as never,
    meta as never,
  );
  let n = 0;
  const call = (body: object, o: { secret?: string; age?: number; ts?: string; raw?: string } = {}) => {
    const raw = o.raw ?? JSON.stringify({ ...body, n: n++ });
    const ts = o.ts ?? String(Math.floor(Date.now() / 1000) - (o.age ?? 0));
    const sig = createHmac('sha256', o.secret ?? SECRET).update(`${ts}.${raw}`).digest('hex');
    return svc.send(Buffer.from(raw), ts, sig, JSON.parse(raw));
  };
  return { call, sent, svc };
}
const ok = { to: '923001234567', code: '123456' };
const status = (p: Promise<unknown>) => p.then(() => 200, (e) => e.getStatus());

describe('PublicOtpService', () => {
  it('sends only the configured template from the configured company', async () => {
    const { call, sent } = make();
    expect(await call({ ...ok, template: 'other', companyId: 1 })).toEqual({ sent: true });
    expect(sent[0][0]).toBe(7);
    expect(sent[0][1]).toBe('pn');
    expect(sent[0][3]).toBe(3);
    expect(sent[0][2]).toMatchObject({ to: ok.to, template: { name: 'quiz_code', language: { code: 'en' } } });
    expect(JSON.stringify(sent[0][2]).match(/"123456"/g)).toHaveLength(2);
  });
  it('is off until every setting is there', async () => {
    for (const k of ['PUBLIC_OTP_SECRET', 'PUBLIC_OTP_COMPANY_ID', 'PUBLIC_OTP_TEMPLATE']) {
      expect(await status(make({ [k]: undefined }).call(ok))).toBe(503);
    }
    expect(await status(make({ PUBLIC_OTP_SECRET: 'short' }).call(ok, { secret: 'short' }))).toBe(503);
  });
  it('refuses a wrong key, an old request, a missing signature and a repeat', async () => {
    const { call, svc, sent } = make();
    expect(await status(call(ok, { secret: 'x'.repeat(40) }))).toBe(401);
    expect(await status(call(ok, { age: 400 }))).toBe(401);
    expect(await status(svc.send(Buffer.from('{}'), String(Math.floor(Date.now() / 1000)), undefined, ok))).toBe(401);
    const again = { raw: JSON.stringify(ok), ts: String(Math.floor(Date.now() / 1000)) };
    expect(await status(call(ok, again))).toBe(200);
    expect(await status(call(ok, again))).toBe(401);
    expect(sent).toHaveLength(1);
  });
  it('accepts only a Pakistani mobile and six digits', async () => {
    const { call } = make();
    for (const b of [{ ...ok, to: '447700900000' }, { ...ok, to: '03001234567' }, { ...ok, code: '12345' }, { ...ok, code: 'Hi 123' }, { to: ok.to }]) {
      expect(await status(call(b))).toBe(400);
    }
  });
  it('limits codes to one number', async () => {
    const { call } = make();
    for (let i = 0; i < 5; i++) expect(await status(call(ok))).toBe(200);
    expect(await status(call(ok))).toBe(429);
    expect(await status(call({ ...ok, to: '923009999999' }))).toBe(200);
  });
  it('reports a Meta failure without details', async () => {
    const { call } = make({}, new Error('token expired'));
    await expect(call(ok)).rejects.toMatchObject({ message: 'WhatsApp did not accept the message' });
  });
});
