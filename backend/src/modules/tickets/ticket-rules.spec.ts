import {
  agentTicketWhere,
  changeEvents,
  fillTemplate,
  isOverdue,
  normalizeOrderName,
  normalizeTicketType,
  orderNameVariants,
  resolveTicketSettings,
} from './ticket-rules';

describe('ticket-rules', () => {
  it('normalizes order names', () => {
    expect(normalizeOrderName('1042')).toBe('#1042');
    expect(normalizeOrderName(' #1042 ')).toBe('#1042');
    expect(normalizeOrderName('##1042')).toBe('#1042');
    expect(normalizeOrderName('SL-1042')).toBe('SL-1042');
    expect(normalizeOrderName('')).toBeNull();
    expect(normalizeOrderName('#')).toBeNull();
    expect(normalizeOrderName(null)).toBeNull();
  });

  it('builds every lookup spelling', () => {
    expect(orderNameVariants('1042')).toEqual({ names: ['#1042', '1042'], number: '1042' });
    expect(orderNameVariants('SL-9').number).toBeNull();
    expect(orderNameVariants('').names).toEqual([]);
  });

  it('maps any type to a known one', () => {
    expect(normalizeTicketType('damaged')).toBe('damaged');
    expect(normalizeTicketType('billing')).toBe('refund');
    expect(normalizeTicketType('Wrong Item')).toBe('wrong_item');
    expect(normalizeTicketType('not received')).toBe('missing');
    expect(normalizeTicketType('whatever')).toBe('other');
    expect(normalizeTicketType(undefined)).toBe('other');
  });

  it('agent scope hides tickets assigned to someone else', () => {
    const w = agentTicketWhere(7) as { OR: Array<Record<string, unknown>> };
    expect(w.OR[0]).toEqual({ assigned_user_id: 7 });
    expect(w.OR[1].assigned_user_id).toBeNull();
  });

  it('writes one line per changed field', () => {
    const base = {
      status: 'open', assigned_user_id: null, priority: null, resolution_code: null, reason_code: null,
      linked_order_name: null, resolution_note: null, type: 'damaged', description: 'x',
    };
    const ev = changeEvents(base, { ...base, status: 'resolved', assigned_user_id: 3, priority: 'high', resolution_code: 'refunded' }, { 3: 'Sana' });
    expect(ev.map((e) => e.kind)).toEqual(['status_change', 'assigned', 'priority', 'outcome']);
    expect(ev[1].body).toBe('Assigned to Sana');
    expect(changeEvents(base, base, {})).toEqual([]);
  });

  it('resolves settings with locale defaults and clamps', () => {
    const pk = resolveTicketSettings(null, '92');
    expect(pk.ackText).toMatch(/shikayat/);
    const en = resolveTicketSettings({ slaHours: { normal: 0, high: 99999 }, autoCloseDays: 500 }, 'GB');
    expect(en.ackText).toMatch(/registered/);
    expect(en.slaHours).toEqual({ normal: 1, high: 720 });
    expect(en.autoCloseDays).toBe(90);
    expect(resolveTicketSettings({ ackEnabled: false }).ackEnabled).toBe(false);
  });

  it('fills templates and drops lines whose only var is empty', () => {
    expect(fillTemplate('Hi {ticket_number}\n{tracking_url}\nBye', { ticket_number: 'DSP-1', tracking_url: '' })).toBe('Hi DSP-1\nBye');
  });

  it('computes overdue by priority', () => {
    const now = Date.parse('2026-11-29T12:00:00Z');
    const sla = { normal: 48, high: 24 };
    expect(isOverdue({ status: 'open', priority: 'high', created_at: '2026-11-28T11:00:00Z' }, sla, now)).toBe(true);
    expect(isOverdue({ status: 'open', priority: null, created_at: '2026-11-28T11:00:00Z' }, sla, now)).toBe(false);
    expect(isOverdue({ status: 'resolved', priority: 'high', created_at: '2026-11-01T00:00:00Z' }, sla, now)).toBe(false);
  });
});
