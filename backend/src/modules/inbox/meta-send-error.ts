/**
 * Turn a WhatsApp Cloud API send error into what the agent should see.
 * Pure + unit-tested (meta-send-error.spec.ts). Codes from Meta's error-code
 * reference; anything unknown keeps Meta's own text.
 */
export type MetaSendErrorKind =
  | 'window_closed'
  | 'undeliverable'
  | 'rate_limited'
  | 'template'
  | 'token'
  | 'invalid'
  | 'unknown';

export interface MappedSendError {
  kind: MetaSendErrorKind;
  /** HTTP status for our API reply. */
  status: number;
  /** Machine code for the frontend. */
  code: string;
  /** Plain advice for the agent (also stored as the failed row's reason). */
  message: string;
}

const TEMPLATE_CODES = new Set([132000, 132001, 132005, 132007, 132012, 132015, 132016, 132068, 132069]);
const RATE_CODES = new Set([4, 80007, 130429, 131048, 131056, 133016]);

export function mapMetaSendError(code: number | undefined, metaText: string): MappedSendError {
  const text = (metaText || 'WhatsApp did not accept the message').slice(0, 400);
  if (code === 131047) {
    return {
      kind: 'window_closed',
      status: 403,
      code: 'WINDOW_CLOSED',
      message:
        'More than 24 hours since the customer last wrote. Send a template to reopen the chat.',
    };
  }
  if (code === 131026) {
    return {
      kind: 'undeliverable',
      status: 422,
      code: 'UNDELIVERABLE',
      message: "This number can't receive WhatsApp messages (not on WhatsApp, or an old app version).",
    };
  }
  if (code !== undefined && RATE_CODES.has(code)) {
    return {
      kind: 'rate_limited',
      status: 429,
      code: 'RATE_LIMITED',
      message: 'WhatsApp is limiting messages from this number right now. Try again in a minute.',
    };
  }
  if (code !== undefined && TEMPLATE_CODES.has(code)) {
    return {
      kind: 'template',
      status: 400,
      code: 'TEMPLATE_MISMATCH',
      message: `The template was rejected: ${text}`,
    };
  }
  if (code === 190 || code === 10 || code === 200) {
    return {
      kind: 'token',
      status: 400,
      code: 'TOKEN_INVALID',
      message: 'The WhatsApp access token is expired or missing permissions. Reconnect it in Settings → WhatsApp.',
    };
  }
  if (code === 100 || code === 131008 || code === 131009 || code === 131051 || code === 131052 || code === 131053) {
    return { kind: 'invalid', status: 400, code: 'META_REJECTED', message: text };
  }
  return { kind: 'unknown', status: 502, code: 'META_ERROR', message: text };
}
