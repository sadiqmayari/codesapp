/**
 * WhatsApp Coexistence (number used in the WhatsApp Business app AND the
 * Cloud API at the same time) — pure parser for the three extra webhook
 * fields Meta sends for such numbers:
 *
 *  - `smb_message_echoes`  a message the business sent FROM THE PHONE APP
 *  - `history`             up to 180 days of past chats (after the business
 *                          agreed to share them during onboarding)
 *  - `smb_app_state_sync`  the phone's contact list (add / remove)
 *
 * Field names follow Meta's webhook reference; a few spellings differ between
 * Meta's own examples (status case, timestamp key) so this parser is tolerant.
 * No I/O here — unit-tested in coexist-parse.spec.ts.
 */

export const COEXIST_FIELDS = ['smb_message_echoes', 'history', 'smb_app_state_sync'] as const;
export type CoexistField = (typeof COEXIST_FIELDS)[number];

export function isCoexistField(field: unknown): field is CoexistField {
  return typeof field === 'string' && (COEXIST_FIELDS as readonly string[]).includes(field);
}

export type CoexistKind = 'text' | 'image' | 'audio' | 'video' | 'document' | 'sticker';

export interface CoexistMessage {
  /** Meta message id (wamid…) — the dedup key. */
  id: string;
  /** The CUSTOMER's WhatsApp id (digits). */
  customer: string;
  direction: 'inbound' | 'outbound';
  /** Unix ms. */
  at: number;
  kind: CoexistKind;
  /** Original Meta type (e.g. "location", "media_placeholder"). */
  rawType: string;
  text: string | null;
  mediaId: string | null;
  /** delivered | read | sent … lower-case, history only. */
  status: string | null;
}

export interface CoexistContact {
  phone: string;
  name: string | null;
  action: 'add' | 'remove';
}

export interface CoexistEvent {
  field: CoexistField;
  phoneNumberId: string;
  /** Name WhatsApp shows for the customer (from `contacts[].profile` / thread context). */
  names: Map<string, string>;
  messages: CoexistMessage[];
  contacts: CoexistContact[];
  /** History: highest progress 0-100 seen in this delivery (null = n/a). */
  progress: number | null;
  /** History: the business declined to share history (error 2593109). */
  declined: boolean;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;

function digits(v: unknown): string {
  return (str(v) ?? '').replace(/\D/g, '');
}

function toMs(ts: unknown): number {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return Date.now();
  // Seconds (Meta's norm) vs already-ms.
  return n < 1e12 ? n * 1000 : n;
}

const MEDIA_KINDS: CoexistKind[] = ['image', 'audio', 'video', 'document', 'sticker'];

/** One message object (echo or history) → its text, media id and kind. */
export function readBody(m: Obj): { kind: CoexistKind; rawType: string; text: string | null; mediaId: string | null } {
  const rawType = str(m.type) ?? 'text';
  const kind: CoexistKind = (MEDIA_KINDS as string[]).includes(rawType) ? (rawType as CoexistKind) : 'text';
  const body = obj(m[rawType]);
  let text: string | null = null;
  let mediaId: string | null = null;
  if (rawType === 'text') text = str(body.body);
  else if (kind !== 'text') {
    mediaId = str(body.id);
    text = str(body.caption) ?? (rawType === 'document' ? str(body.filename) : null);
  } else if (rawType === 'location') {
    const label = [str(body.name), str(body.address)].filter(Boolean).join(' — ');
    const coords = body.latitude != null && body.longitude != null ? `${body.latitude}, ${body.longitude}` : '';
    text = `📍 Location${label ? `: ${label}` : ''}${coords ? ` (${coords})` : ''}`;
  } else if (rawType === 'contacts') {
    text = '👤 Contact shared';
  } else if (rawType === 'media_placeholder') {
    // History media older than 14 days (or not yet delivered) has no file.
    text = '📎 Media (from the WhatsApp Business app)';
  } else if (rawType === 'reaction') {
    text = null; // reactions are not chat lines
  } else {
    text = str(body.body) ?? str(body.text) ?? `(${rawType})`;
  }
  return { kind, rawType, text, mediaId };
}

/** Parse ONE webhook change (`{ field, value }`). Returns null for other fields. */
export function parseCoexistChange(change: unknown): CoexistEvent | null {
  const c = obj(change);
  if (!isCoexistField(c.field)) return null;
  const value = obj(c.value);
  const phoneNumberId = str(obj(value.metadata).phone_number_id);
  if (!phoneNumberId) return null;
  const ev: CoexistEvent = {
    field: c.field,
    phoneNumberId,
    names: new Map(),
    messages: [],
    contacts: [],
    progress: null,
    declined: false,
  };
  for (const ct of arr(value.contacts)) {
    const o = obj(ct);
    const wa = digits(o.wa_id);
    const name = str(obj(o.profile).name) ?? str(obj(o.profile).username);
    if (wa && name) ev.names.set(wa, name);
  }

  if (c.field === 'smb_message_echoes') {
    for (const raw of arr(value.message_echoes)) {
      const m = obj(raw);
      const id = str(m.id);
      const customer = digits(m.to);
      if (!id || !customer) continue;
      const b = readBody(m);
      if (b.rawType === 'reaction') continue;
      ev.messages.push({ id, customer, direction: 'outbound', at: toMs(m.timestamp), ...b, status: 'sent' });
    }
    return ev;
  }

  if (c.field === 'history') {
    for (const raw of arr(value.history)) {
      const h = obj(raw);
      if (arr(h.errors).some((e) => Number(obj(e).code) === 2593109)) ev.declined = true;
      const p = Number(obj(h.metadata).progress);
      if (Number.isFinite(p)) ev.progress = Math.max(ev.progress ?? 0, p);
      for (const t of arr(h.threads)) {
        const th = obj(t);
        const ctx = obj(th.context);
        const customer = digits(ctx.wa_id) || digits(th.id);
        if (!customer) continue;
        const nm = str(ctx.username);
        if (nm && !ev.names.has(customer)) ev.names.set(customer, nm);
        for (const rm of arr(th.messages)) {
          const m = obj(rm);
          const id = str(m.id);
          if (!id) continue;
          const b = readBody(m);
          if (b.rawType === 'reaction') continue;
          const from = digits(m.from);
          const status = (str(obj(m.history_context).status) ?? '').toLowerCase() || null;
          ev.messages.push({
            id,
            customer,
            direction: from && from === customer ? 'inbound' : 'outbound',
            at: toMs(m.timestamp),
            ...b,
            status,
          });
        }
      }
    }
    return ev;
  }

  // smb_app_state_sync
  for (const raw of arr(value.state_sync)) {
    const s = obj(raw);
    if ((str(s.type) ?? 'contact') !== 'contact') continue;
    const ct = obj(s.contact);
    const phone = digits(ct.phone_number);
    if (!phone) continue;
    const name = str(ct.full_name) ?? str(ct.first_name) ?? str(ct.username);
    ev.contacts.push({ phone, name, action: str(s.action) === 'remove' ? 'remove' : 'add' });
  }
  return ev;
}

/** Map a history status onto our MessageStatus (outbound only). */
export function historyStatus(s: string | null): 'sent' | 'delivered' | 'read' | 'failed' {
  if (s === 'read' || s === 'played') return 'read';
  if (s === 'delivered') return 'delivered';
  if (s === 'error' || s === 'failed') return 'failed';
  return 'sent';
}
