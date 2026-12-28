'use client';

import { useCallback, useEffect, useState } from 'react';
import { Copy, KeyRound, ShieldAlert, Trash2 } from 'lucide-react';
import { cn, fmtDateTime } from '@/lib/utils';
import { ApiError, apiFetch } from '@/lib/api';
import { useToast } from '@/components/toast';
import { ConfirmDialog } from '@/components/ui/modal';
import { useDesign } from '@/lib/design';
import { ClaudeNew } from '@/components/new/ads/connect-more-new';
import { SkeletonRows } from '@/components/ui/skeleton';
import { Panel } from '@/components/growth/ui';

interface McpToken {
  id: number;
  name: string;
  hint: string;
  scope: 'read' | 'publish';
  kind?: 'personal' | 'oauth';
  createdBy: string | null;
  lastUsedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

const inputCls = 'rounded-md border border-line bg-surface px-2 py-1 text-sm text-ink';

function CopyBlock({ label, text }: { label: string; text: string }) {
  const toast = useToast();
  return (
    <div className="mt-2">
      <div className="mb-0.5 text-[11px] font-semibold text-muted">{label}</div>
      <div className="relative">
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-md bg-sunken p-2 pr-9 text-[11px] text-ink">{text}</pre>
        <button type="button" aria-label={`Copy ${label}`} onClick={() => void navigator.clipboard.writeText(text).then(() => toast.success('Copied'))}
          className="absolute right-1.5 top-1.5 rounded p-1 text-muted hover:bg-surface hover:text-ink"><Copy size={13} /></button>
      </div>
    </div>
  );
}

/**
 * Growth → Connections: use CodesApp from Claude (MCP). Personal access
 * tokens (shown once) + copy-paste setup for Claude Code and Claude Desktop.
 */
export function ClaudeConnector() {
  const toast = useToast();
  const [rows, setRows] = useState<McpToken[] | null>(null);
  const [name, setName] = useState('Claude');
  const [scope, setScope] = useState<'read' | 'publish'>('read');
  const [expires, setExpires] = useState<string>('90');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<{ token: string; scope: string } | null>(null);
  const [revoke, setRevoke] = useState<McpToken | null>(null);
  const [origin, setOrigin] = useState('');
  const isNew = useDesign() === 'new';

  const load = useCallback(() => {
    apiFetch<McpToken[]>('/mcp/tokens').then(setRows).catch(() => setRows([]));
  }, []);
  useEffect(() => {
    setOrigin(window.location.origin);
    load();
  }, [load]);

  const url = `${origin}/api/mcp`;
  const create = async () => {
    setBusy(true);
    try {
      const r = await apiFetch<{ token: string; scope: string }>('/mcp/tokens', {
        method: 'POST',
        body: { name, scope, ...(expires ? { expiresDays: Number(expires) } : { expiresDays: null }) },
      });
      setFresh(r);
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not make the token.');
    } finally {
      setBusy(false);
    }
  };
  const doRevoke = async () => {
    if (!revoke) return;
    try {
      await apiFetch(`/mcp/tokens/${revoke.id}`, { method: 'DELETE' });
      toast.success('Token revoked — Claude can no longer use it');
      setRevoke(null);
      load();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not revoke the token.');
    }
  };

  const tok = fresh?.token ?? '<your token>';
  const desktop = JSON.stringify(
    { mcpServers: { codesapp: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${CODESAPP_TOKEN}'], env: { CODESAPP_TOKEN: `Bearer ${tok}` } } } },
    null,
    2,
  );

  const dialogEl = (
      <ConfirmDialog
        open={!!revoke}
        title="Revoke this token?"
        message={`"${revoke?.name ?? ''}" loses access to CodesApp at once.`}
        confirmLabel="Revoke"
        danger
        onConfirm={doRevoke}
        onCancel={() => setRevoke(null)}
      />
  );

  if (isNew) {
    return (
      <ClaudeNew
        rows={rows} name={name} setName={setName} scope={scope} setScope={setScope} expires={expires} setExpires={setExpires}
        busy={busy} create={() => void create()} fresh={fresh} doneFresh={() => setFresh(null)} url={url} desktop={desktop}
        askRevoke={setRevoke} dialog={dialogEl}
      />
    );
  }

  return (
    <Panel
      title="Use CodesApp in Claude"
      hint="Ask Claude about your ads and sales with your real numbers (net after returns), run your playbooks, and preview ad changes. Works with Claude Desktop, Claude Code and other MCP apps."
    >
      <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
        <label className="text-xs text-muted">Token name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={cn(inputCls, 'mt-0.5 block w-full')} />
        </label>
        <label className="text-xs text-muted">Access
          <select value={scope} onChange={(e) => setScope(e.target.value as 'read' | 'publish')} className={cn(inputCls, 'mt-0.5 block')}>
            <option value="read">Read + preview only</option>
            <option value="publish">Can also publish ad changes</option>
          </select>
        </label>
        <label className="text-xs text-muted">Expires
          <select value={expires} onChange={(e) => setExpires(e.target.value)} className={cn(inputCls, 'mt-0.5 block')}>
            <option value="30">in 30 days</option>
            <option value="90">in 90 days</option>
            <option value="365">in a year</option>
            <option value="">never</option>
          </select>
        </label>
        <button type="button" disabled={busy || !name.trim()} onClick={create}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50">
          <KeyRound size={13} /> {busy ? 'Making…' : 'Make token'}
        </button>
      </div>
      {scope === 'publish' && (
        <p className="mt-1.5 flex items-start gap-1 text-[11px] text-amber-700 dark:text-amber-300">
          <ShieldAlert size={12} className="mt-0.5 shrink-0" />
          Claude will be able to change live budgets and pause or turn on ads (max 10 changes at a time, 10 publishes an hour, each one logged in Activity with Undo). Claude asks before every change.
        </p>
      )}

      {fresh && (
        <div className="mt-3 rounded-lg border border-violet-300 bg-violet-50/60 p-3 dark:border-violet-800 dark:bg-violet-950/30">
          <div className="text-xs font-bold text-violet-700 dark:text-violet-300">Copy your token now — it is shown only once.</div>
          <CopyBlock label="Token" text={fresh.token} />
          <CopyBlock label="Claude Code (terminal)" text={`claude mcp add --transport http codesapp ${url} --header "Authorization: Bearer ${fresh.token}"`} />
          <CopyBlock label="Claude Desktop (Settings → Developer → Edit config, then restart Claude; needs Node.js)" text={desktop} />
          <button type="button" onClick={() => setFresh(null)} className="mt-2 rounded-md border border-line bg-surface px-3 py-1 text-xs font-semibold text-ink">Done</button>
        </div>
      )}

      <div className="mt-3">
        <div className="mb-1 text-xs font-semibold text-ink">Server address</div>
        <code className="rounded bg-sunken px-1.5 py-0.5 text-[11px] text-ink">{url}</code>
      </div>

      <div className="mt-3 rounded-lg border border-line p-3">
        <div className="text-xs font-bold text-ink">claude.ai (web, desktop and mobile apps) — no token needed</div>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-xs text-muted">
          <li>In Claude open <b className="text-ink">Settings → Connectors → Add custom connector</b>.</li>
          <li>Name it CodesApp and paste the server address above.</li>
          <li>Press Connect, sign in to CodesApp and choose what Claude may do.</li>
        </ol>
        <p className="mt-1 text-[11px] text-muted">The connection shows below as a connected app — revoke it any time. Tokens are only for Claude Code and other apps that can&apos;t sign in.</p>
      </div>

      <div className="mt-3">
        {!rows ? <SkeletonRows rows={2} /> : rows.length === 0 ? (
          <p className="text-xs text-muted">No tokens yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2 text-xs">
                <KeyRound size={14} className="text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ink">{t.name} <span className="font-normal text-muted">· {t.kind === 'oauth' ? 'connected app' : `token …${t.hint}`}</span></div>
                  <div className="text-[11px] text-muted">
                    {t.scope === 'publish' ? 'Can publish' : 'Read + preview'} · made by {t.createdBy ?? '—'} {fmtDateTime(t.createdAt)}
                    {' · '}{t.lastUsedAt ? `last used ${fmtDateTime(t.lastUsedAt)}` : 'never used'}
                    {t.expiresAt ? ` · ${t.kind === 'oauth' ? 'sign-in lasts until' : 'expires'} ${fmtDateTime(t.expiresAt)}` : ''}
                  </div>
                </div>
                <button type="button" onClick={() => setRevoke(t)} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 font-semibold text-muted hover:text-red-600">
                  <Trash2 size={12} /> Revoke
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {dialogEl}
    </Panel>
  );
}
