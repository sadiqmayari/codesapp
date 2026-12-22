'use client';

// Shared pieces of the marketing pages in the new design: the WhatsApp message
// drawn as the customer sees it, the reach bar, small formatters. Classes come
// from app/design-new-marketing.css (nkg-) and the page kit (nk-).

import type { ReactNode } from 'react';
import { ExternalLink, Phone, Reply } from 'lucide-react';
import type { Template } from '@/lib/crm-types';
import {
  SAMPLE_CONTACT,
  getBodyText,
  getButtons,
  getFooterText,
  getHeaderText,
  resolveForSample,
} from '@/lib/broadcast-utils';

export function num(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString('en-US');
}

export function people(n: number): string {
  return `${num(n)} ${n === 1 ? 'person' : 'people'}`;
}

export function pctOf(part: number, whole: number): number {
  if (!whole || whole <= 0) return 0;
  return Math.max(0, Math.min(100, (part / whole) * 100));
}

/** Text with its {{n}} blanks drawn as chips, or filled in when a value is set. */
function withBlanks(
  text: string,
  variables: Record<string, string> | undefined,
): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\{\{\s*(\d+)\s*\}\}/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const raw = variables?.[m[1]];
    if (raw != null && raw !== '') {
      out.push(<b key={`v${i}`}>{resolveForSample(raw, SAMPLE_CONTACT)}</b>);
    } else {
      out.push(
        <span key={`b${i}`} className="nkg-bl">
          blank {m[1]}
        </span>,
      );
    }
    last = m.index + m[0].length;
    i += 1;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const MEDIA_WORD: Record<string, string> = {
  IMAGE: 'Picture',
  VIDEO: 'Video',
  DOCUMENT: 'File',
  LOCATION: 'Place',
};

/** One approved message, drawn as the WhatsApp bubble a customer gets. */
export function WaBubble({
  template,
  variables,
  bare,
  clamp,
}: {
  template: Template;
  /** Filled blanks ({ "1": "Ali" } or a contact token). Omit to show blank chips. */
  variables?: Record<string, string>;
  bare?: boolean;
  clamp?: boolean;
}) {
  const header = template.content?.components?.find((c) => c.type === 'HEADER');
  const headerText = getHeaderText(template);
  const media =
    header?.format && header.format !== 'TEXT' ? MEDIA_WORD[header.format] ?? 'Attachment' : null;
  const body = getBodyText(template);
  const footer = getFooterText(template);
  const buttons = getButtons(template);
  return (
    <div className={`nkg-wa${bare ? ' bare' : ''}${clamp ? ' nkg-clamp' : ''}`}>
      <div className="nkg-wa-b">
        {media && <div className="nkg-wa-pic">{media}</div>}
        {headerText && <p className="h">{withBlanks(headerText, variables)}</p>}
        {body ? <p>{withBlanks(body, variables)}</p> : <p className="f">No words in this message.</p>}
        {footer && <p className="f">{footer}</p>}
        <small>now</small>
        {buttons.map((b, i) => (
          <div key={i} className="nkg-wa-k">
            {b.type === 'URL' ? (
              <ExternalLink size={15} />
            ) : b.type === 'PHONE_NUMBER' ? (
              <Phone size={15} />
            ) : (
              <Reply size={15} />
            )}
            {b.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Sent, got it, read it: three bars on one line, with the words under it. */
export function Reach({
  sent,
  delivered,
  read,
  failed,
}: {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}) {
  const whole = Math.max(sent + failed, 1);
  return (
    <span className="nkg-reach">
      <span>
        <i style={{ width: `${pctOf(sent, whole)}%` }} />
        <i style={{ width: `${pctOf(delivered, whole)}%` }} />
        <i style={{ width: `${pctOf(read, whole)}%` }} />
      </span>
      <span>
        <em>Sent {num(sent)}</em>
        <em>Got it {num(delivered)}</em>
        <em>Read {num(read)}</em>
        {failed > 0 && <em className="bad">Failed {num(failed)}</em>}
      </span>
    </span>
  );
}

export function Skel({ h = 120 }: { h?: number }) {
  return (
    <div className="nk-card">
      <div className="nk-skel" style={{ height: h }} />
    </div>
  );
}
