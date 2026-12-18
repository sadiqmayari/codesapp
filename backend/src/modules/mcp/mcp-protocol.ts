/**
 * CodesApp MCP server — protocol + token helpers. PURE (unit-tested in
 * mcp-protocol.spec.ts). Streamable HTTP transport, stateless: every POST is
 * one JSON-RPC message answered with application/json (no SSE stream, no
 * session id), which the MCP spec allows.
 */
import { createHash, randomBytes, timingSafeEqual } from 'crypto';

export const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'] as const;
export const LATEST_VERSION = SUPPORTED_VERSIONS[0];
export const SERVER_INFO = { name: 'codesapp', title: 'CodesApp', version: '1.0.0' };

export type Scope = 'read' | 'publish';
export const SCOPES: Scope[] = ['read', 'publish'];

export const TOKEN_PREFIX = 'ca_mcp_';
export const MAX_TOKENS_PER_COMPANY = 20;

/** A new token (shown ONCE) + what we store. */
export function makeToken(): { token: string; hash: string; hint: string } {
  const token = `${TOKEN_PREFIX}${randomBytes(24).toString('base64url')}`;
  return { token, hash: hashToken(token), hint: token.slice(-4) };
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Bearer value from an Authorization header (null when missing / not ours). */
export function bearerFrom(header: string | undefined | null): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header ?? '').trim());
  if (!m || !(m[1].startsWith(TOKEN_PREFIX) || m[1].startsWith('ca_oat_')) || m[1].length > 100) return null;
  return m[1];
}

export function sameHash(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function negotiateVersion(requested: unknown): string {
  return (SUPPORTED_VERSIONS as readonly string[]).includes(String(requested)) ? String(requested) : LATEST_VERSION;
}

// ── JSON-RPC ─────────────────────────────────────────────────────────────────
export type JsonRpcId = string | number | null;
export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: JsonRpcId;
  method: string;
  params?: Record<string, unknown>;
}

export const RPC = { PARSE: -32700, INVALID_REQUEST: -32600, METHOD_NOT_FOUND: -32601, INVALID_PARAMS: -32602, INTERNAL: -32603 } as const;

export function rpcResult(id: JsonRpcId, result: unknown) {
  return { jsonrpc: '2.0' as const, id, result };
}

export function rpcError(id: JsonRpcId, code: number, message: string) {
  return { jsonrpc: '2.0' as const, id, error: { code, message } };
}

/** Validate one message. Returns the request or an error response. */
export function parseMessage(raw: unknown): { req: JsonRpcRequest } | { error: ReturnType<typeof rpcError> } {
  const m = raw as Partial<JsonRpcRequest> | null;
  const id = m && (typeof m.id === 'string' || typeof m.id === 'number') ? m.id : null;
  if (!m || typeof m !== 'object' || Array.isArray(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string') {
    return { error: rpcError(id, RPC.INVALID_REQUEST, 'Invalid JSON-RPC request') };
  }
  if (m.params != null && (typeof m.params !== 'object' || Array.isArray(m.params))) {
    return { error: rpcError(id, RPC.INVALID_PARAMS, 'params must be an object') };
  }
  return { req: m as JsonRpcRequest };
}

/** True for a notification (no id) — answered with 202 and no body. */
export const isNotification = (r: JsonRpcRequest) => !('id' in r) || r.id === undefined;

// ── tools ────────────────────────────────────────────────────────────────────
export interface ToolDef {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  /** Needs a publish-scope token. */
  publish?: boolean;
  readOnly?: boolean;
}

/** Tools a token may see. */
export function toolsForScope(all: ToolDef[], scope: Scope): ToolDef[] {
  return all.filter((t) => !t.publish || scope === 'publish');
}

/** MCP tools/list shape. */
export function listShape(tools: ToolDef[]) {
  return {
    tools: tools.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: !!t.publish, idempotentHint: !!t.readOnly, openWorldHint: !!t.publish },
    })),
  };
}

/** MCP tools/call result: JSON as text (+ structured copy), isError for tool-level failures. */
export function toolResult(value: unknown, isError = false) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return {
    content: [{ type: 'text', text: text.length > 60_000 ? `${text.slice(0, 60_000)}…(cut)` : text }],
    ...(isError ? { isError: true } : {}),
    ...(!isError && value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value } : {}),
  };
}

/** YYYY-MM-DD validation for the range every read tool takes. */
export function checkRange(from: unknown, to: unknown): { from: string; to: string } {
  const d = /^\d{4}-\d{2}-\d{2}$/;
  const f = String(from ?? '');
  const t = String(to ?? '');
  if (!d.test(f) || !d.test(t)) throw new Error('from and to must be YYYY-MM-DD');
  if (f > t) throw new Error('from must be on or before to');
  if ((Date.parse(t) - Date.parse(f)) / 86_400_000 > 731) throw new Error('The range cannot exceed 2 years');
  return { from: f, to: t };
}

/** Simple fixed-window limiter per key (in-process). */
export class WindowLimiter {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(private readonly limit: number, private readonly windowMs: number) {}
  allow(key: string, now = Date.now()): boolean {
    const h = this.hits.get(key);
    if (!h || now - h.start >= this.windowMs) {
      this.hits.set(key, { start: now, n: 1 });
      if (this.hits.size > 10_000) this.hits.clear();
      return true;
    }
    h.n += 1;
    return h.n <= this.limit;
  }
}
