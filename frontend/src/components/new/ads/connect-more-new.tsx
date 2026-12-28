'use client';

import type { ReactNode } from 'react';
import { ChevronDown, Copy, Trash2 } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import { useToast } from '@/components/toast';
import type { AccessRow } from '@/lib/growth-manage';

/** New design: the rest of Growth connections. State and requests stay in the legacy components and the page. */

/* ------------------------------------------------------- connect an account */
export function ConnectNew({ platforms, platform, setPlatform, busy, startGoogle, startTiktok, metaSlot, externalId, setExternalId, token, setToken, idHelp, tokenHelp, submit }: {
  platforms: Array<{ platform: string; label: string; available: boolean }>;
  platform: string;
  setPlatform: (p: string) => void;
  busy: string | null;
  startGoogle: () => void;
  startTiktok: () => void;
  metaSlot: ReactNode;
  externalId: string;
  setExternalId: (v: string) => void;
  token: string;
  setToken: (v: string) => void;
  idHelp: string;
  tokenHelp: string;
  submit: () => void;
}) {
  const can = platforms.some((p) => p.platform === platform && p.available);
  const SHORT: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', snap: 'Snapchat' };
  return (
    <section className="nk-card" data-nka="connectnew">
      <div className="nk-card-h"><h2>Connect an ad account</h2></div>
      <div className="nka-side" role="group" aria-label="Platform">
        {platforms.map((p) => (
          <button key={p.platform} type="button" className="nka-chip" disabled={!p.available} aria-pressed={platform === p.platform} onClick={() => setPlatform(p.platform)}>
            {SHORT[p.platform] ?? p.label}{p.available ? '' : ' (soon)'}
          </button>
        ))}
      </div>

      <div style={{ marginTop: 12 }}>
        {platform === 'google' && (
          <>
            <p className="nka-sm nka-muted">Sign in with the Google account that can open your Google Ads. A manager account works: you pick its client accounts next.</p>
            <div className="nka-foot"><button type="button" className="nka-btn ink nka-grow" disabled={busy === 'google' || !can} onClick={startGoogle}>{busy === 'google' ? 'Opening Google…' : 'Connect with Google'}</button></div>
          </>
        )}
        {platform === 'tiktok' && (
          <>
            <p className="nka-sm nka-muted">Sign in to TikTok for Business and say yes to CodesApp. You then pick which advertiser accounts to bring in.</p>
            <div className="nka-foot"><button type="button" className="nka-btn ink nka-grow" disabled={busy === 'tiktok' || !can} onClick={startTiktok}>{busy === 'tiktok' ? 'Opening TikTok…' : 'Connect with TikTok'}</button></div>
          </>
        )}
        {platform === 'meta' && metaSlot}
        {platform !== 'google' && platform !== 'tiktok' && (
          <details className="nka-sub" open={platform !== 'meta' ? true : undefined}>
            <summary><span className="nka-row nka-between"><span className="nka-lbl">Type the account in by hand</span><ChevronDown size={18} /></span></summary>
            <form onSubmit={(e) => { e.preventDefault(); submit(); }} style={{ paddingBottom: 10 }}>
              <div className="nka-form nka-form1">
                <label>
                  <span>Ad account id</span>
                  <input required value={externalId} onChange={(e) => setExternalId(e.target.value)} placeholder={platform === 'meta' ? '1234567890' : ''} />
                </label>
                <p className="nka-sm nka-muted">{idHelp}</p>
                <label>
                  <span>Token</span>
                  <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
                </label>
                <p className="nka-sm nka-muted">{tokenHelp}</p>
              </div>
              <div className="nka-foot"><button type="submit" className="nka-btn ink nka-grow" disabled={busy === 'connect' || !externalId.trim() || !can}>{busy === 'connect' ? 'Connecting…' : 'Connect'}</button></div>
            </form>
          </details>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------- can CodesApp change your ads */
export function WriteAccessNew({ rows }: { rows: AccessRow[] }) {
  const ok = rows.filter((r) => r.canManage).length;
  return (
    <section className="nk-card">
      <div className="nk-card-h"><h2>Changing ads from CodesApp</h2></div>
      <p className="nka-sm nka-muted">
        {ok === rows.length ? 'Every account can be changed from here: pause, budgets, bidding, copies and new ads.' : `${ok} of ${rows.length} account${rows.length === 1 ? '' : 's'} can be changed from here. The rest can only be read.`}
      </p>
      <ul className="nka-list">
        {rows.map((r) => (
          <li key={r.accountId} className="nka-item">
            <div className="nka-row nka-between">
              <b className="nka-xname nka-grow">{r.name ?? r.accountId}</b>
              <span className={`nka-tag ${r.canManage ? 'go' : r.missing.length ? 'stop' : ''}`}>{r.canManage ? 'Can change' : r.missing.length ? 'Missing a permission' : 'Read only'}</span>
            </div>
            {!r.canManage && r.reason && <div className="nka-sm nka-muted">{r.reason}</div>}
            {!r.canManage && r.missing.includes('ads_management') && (
              <ol className="nka-todo">
                <li>In Meta Business Settings open System users, pick your system user and make a token with <b>ads_management</b> (also ads_read, business_management, pages_read_engagement, pages_manage_ads).</li>
                <li>Give that system user the ad account, the Facebook Page and the Instagram account, with &quot;Create ads&quot;.</li>
                <li>Connect the account again with the new token.</li>
              </ol>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------- CodesApp in Claude */
export interface ClaudeToken {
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

function CopyRow({ label, text }: { label: string; text: string }) {
  const toast = useToast();
  return (
    <div className="nka-copy">
      <div className="nka-lbl">{label}</div>
      <pre>{text}</pre>
      <button type="button" className="nka-btn" onClick={() => void navigator.clipboard.writeText(text).then(() => toast.success('Copied'))}><Copy size={16} /> Copy</button>
    </div>
  );
}

export function ClaudeNew({ rows, name, setName, scope, setScope, expires, setExpires, busy, create, fresh, doneFresh, url, desktop, askRevoke, dialog }: {
  rows: ClaudeToken[] | null;
  name: string;
  setName: (v: string) => void;
  scope: 'read' | 'publish';
  setScope: (v: 'read' | 'publish') => void;
  expires: string;
  setExpires: (v: string) => void;
  busy: boolean;
  create: () => void;
  fresh: { token: string; scope: string } | null;
  doneFresh: () => void;
  url: string;
  desktop: string;
  askRevoke: (t: ClaudeToken) => void;
  dialog: ReactNode;
}) {
  return (
    <section className="nk-card" data-nka="claude">
      <div className="nk-card-h"><h2>Use CodesApp in Claude</h2></div>
      <p className="nka-sm nka-muted">Ask Claude about your ads and sales with your real numbers, run your playbooks and look at ad changes before they happen.</p>

      <div className="nka-note" style={{ marginTop: 10 }}>
        <b>In the Claude app, no token needed.</b> Open Settings, Connectors, Add custom connector. Name it CodesApp, paste the address below, press Connect and sign in.
      </div>
      <CopyRow label="Server address" text={url} />

      <details className="nka-sub">
        <summary><span className="nka-row nka-between"><span className="nka-lbl">Make a token (for Claude Code and apps that cannot sign in)</span><ChevronDown size={18} /></span></summary>
        <div className="nka-form nka-form1">
          <label><span>Token name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
          <label><span>What it may do</span>
            <select value={scope} onChange={(e) => setScope(e.target.value as 'read' | 'publish')}>
              <option value="read">Read and preview only</option>
              <option value="publish">Also publish ad changes</option>
            </select>
          </label>
          <label><span>It stops working</span>
            <select value={expires} onChange={(e) => setExpires(e.target.value)}>
              <option value="30">in 30 days</option>
              <option value="90">in 90 days</option>
              <option value="365">in a year</option>
              <option value="">never</option>
            </select>
          </label>
        </div>
        {scope === 'publish' && (
          <div className="nka-note wait" style={{ marginTop: 10 }}>
            Claude will be able to change live budgets and pause or turn on ads: at most 10 changes at a time and 10 publishes an hour. Each one is kept in Activity with Undo. Claude asks before every change.
          </div>
        )}
        <div className="nka-foot" style={{ paddingBottom: 10 }}><button type="button" className="nka-btn ink nka-grow" disabled={busy || !name.trim()} onClick={create}>{busy ? 'Making…' : 'Make token'}</button></div>
      </details>

      {fresh && (
        <div className="nka-ai" style={{ marginTop: 12 }}>
          <b className="nka-xname">Copy your token now. It is shown only once.</b>
          <CopyRow label="Token" text={fresh.token} />
          <CopyRow label="Claude Code (terminal)" text={`claude mcp add --transport http codesapp ${url} --header "Authorization: Bearer ${fresh.token}"`} />
          <CopyRow label="Claude Desktop (Settings, Developer, Edit config, then restart Claude)" text={desktop} />
          <div className="nka-foot"><button type="button" className="nka-btn ink nka-grow" onClick={doneFresh}>I copied it</button></div>
        </div>
      )}

      <div className="nka-lbl" style={{ marginTop: 14 }}>What is connected</div>
      {!rows ? <div className="nk-skel" style={{ height: 64 }} /> : rows.length === 0 ? <p className="nka-sm nka-muted">Nothing yet.</p> : (
        <ul className="nka-list">
          {rows.map((t) => (
            <li key={t.id} className="nka-item">
              <div className="nka-row">
                <div className="nka-grow">
                  <b className="nka-xname">{t.name}</b>
                  <div className="nka-sm nka-muted">
                    {t.kind === 'oauth' ? 'Connected app' : `Token ending ${t.hint}`} · {t.scope === 'publish' ? 'can publish' : 'read and preview'}
                  </div>
                  <div className="nka-sm nka-muted">
                    Made by {t.createdBy ?? 'someone'} {fmtDateTime(t.createdAt)} · {t.lastUsedAt ? `last used ${fmtDateTime(t.lastUsedAt)}` : 'never used'}
                    {t.expiresAt ? ` · until ${fmtDateTime(t.expiresAt)}` : ''}
                  </div>
                </div>
                <button type="button" className="nka-ib" aria-label={`Remove ${t.name}`} onClick={() => askRevoke(t)}><Trash2 size={18} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </section>
  );
}
