'use client';

import { ChevronDown, RefreshCw, Trash2 } from 'lucide-react';
import { fmtDateTime } from '@/lib/utils';
import { SYNC_INTERVALS, type Accounts, type AdAccount, type GrowthStatus, type YoutubeChannelRow, type YoutubeChannels } from '@/lib/growth';

/** New design: Growth connections. The page keeps the requests; these draw the cards. */

const PLATFORM: Record<string, string> = { meta: 'Meta', google: 'Google', tiktok: 'TikTok', snap: 'Snapchat' };
const compact = (v: number) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(v);

function health(a: AdAccount): { label: string; tone: string; line: string } {
  if (a.health === 'paused') return { label: 'Waiting', tone: 'wait', line: `Meta limits how often an account can be read. It carries on by itself.${a.lastSuccessAt ? ` Last data ${fmtDateTime(a.lastSuccessAt)}.` : ''}` };
  if (a.health === 'error') return { label: 'Not working', tone: 'stop', line: a.lastError ?? 'The last read failed.' };
  if (a.health === 'ok') return { label: 'Working', tone: 'go', line: a.lastSuccessAt ? `Last read ${fmtDateTime(a.lastSuccessAt)}.` : 'Read.' };
  return { label: 'First read', tone: 'wait', line: 'The first read is running.' };
}

export interface AccountsVm {
  acc: Accounts | null;
  stores: Array<{ id: number; label: string }>;
  busy: string | null;
  datasets: Record<number, string>;
  setDataset: (id: number, v: string) => void;
  sync: (a: AdAccount) => void;
  disconnect: (a: AdAccount) => void;
  setInterval: (a: AdAccount, min: number | null) => void;
  setStore: (a: AdAccount, storeId: number | null) => void;
  toggleCapi: (a: AdAccount) => void;
}

export function AccountsNew({ vm }: { vm: AccountsVm }) {
  const { acc } = vm;
  const list = acc?.accounts ?? [];
  const bad = list.filter((a) => a.health === 'error').length;
  return (
    <>
      <p className="nka-say">
        {!acc
          ? 'Your ad accounts bring spend in next to your orders.'
          : list.length === 0
            ? 'No ad account is connected yet. Connect one below.'
            : `${list.length} ad account${list.length === 1 ? ' is' : 's are'} connected. ${bad ? `${bad} need${bad === 1 ? 's' : ''} a look.` : 'All are working.'}`}
        {acc?.baseCurrency ? ` Spend is shown in ${acc.baseCurrency}.` : ''}
      </p>
      {!acc ? <div className="nk-skel" style={{ height: 120 }} /> : list.map((a) => {
        const h = health(a);
        return (
          <section key={a.id} className="nk-card" data-conn={a.health}>
            <div className="nka-row nka-between">
              <div className="nka-grow">
                <b className="nka-xname">{a.name ?? a.externalId}</b>
                <div className="nka-sm nka-muted">{PLATFORM[a.platform] ?? a.platform} · {a.externalId}{a.currency ? ` · ${a.currency}` : ''}</div>
              </div>
              <span className={`nka-tag ${h.tone}`}>{h.label}</span>
            </div>
            <p className={`nka-sm ${a.health === 'error' ? 'nka-stop' : 'nka-muted'}`} style={{ marginTop: 6 }}>{h.line}</p>
            {a.currencyMismatch && <p className="nka-sm nka-wait">Spend is in {a.currency}. It is changed to {acc.baseCurrency} for you.</p>}
            {a.timezoneMismatch && <p className="nka-sm nka-wait">This account counts days in {a.timezone}, not your workspace time, so daily spend is off by a few hours.</p>}
            <div className="nka-row nka-wrap nka-acts">
              <button type="button" className="nka-btn" disabled={vm.busy === `sync${a.id}`} onClick={() => vm.sync(a)}>
                <RefreshCw size={16} className={vm.busy === `sync${a.id}` ? 'animate-spin' : ''} /> Read now
              </button>
              <button type="button" className="nka-btn quiet nka-stop" onClick={() => vm.disconnect(a)}><Trash2 size={16} /> Disconnect</button>
            </div>
            <details className="nka-sub">
              <summary><span className="nka-row nka-between"><span className="nka-lbl">Settings for this account</span><ChevronDown size={18} /></span></summary>
              <div className="nka-form nka-form2" style={{ paddingBottom: 10 }}>
                <label><span>Read it</span>
                  <select value={a.syncIntervalMin ?? ''} onChange={(e) => vm.setInterval(a, e.target.value ? Number(e.target.value) : null)}>
                    {SYNC_INTERVALS.map(([v, lab]) => <option key={lab} value={v ?? ''}>{lab}</option>)}
                  </select>
                </label>
                {vm.stores.length > 1 && (
                  <label><span>It advertises</span>
                    <select value={a.storeId ?? ''} onChange={(e) => vm.setStore(a, e.target.value ? Number(e.target.value) : null)}>
                      <option value="">All stores</option>
                      {vm.stores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </label>
                )}
                {a.platform === 'meta' && (
                  <label><span>Tell Meta which parcels were delivered (dataset or pixel id)</span>
                    <input value={vm.datasets[a.id] ?? ''} onChange={(e) => vm.setDataset(a.id, e.target.value.trim())} placeholder="Dataset or pixel id" />
                  </label>
                )}
              </div>
              {a.platform === 'meta' && (
                <div className="nka-row nka-wrap" style={{ paddingBottom: 10 }}>
                  <span className="nka-sm nka-muted nka-grow">Sends a DeliveredPurchase event when a parcel is delivered, so Meta learns which buyers really pay.</span>
                  <button type="button" className={`nka-btn${a.capiEnabled ? ' ink' : ''}`} aria-pressed={!!a.capiEnabled} onClick={() => vm.toggleCapi(a)}>{a.capiEnabled ? 'On. Turn off' : 'Turn on'}</button>
                </div>
              )}
              <p className="nka-sm nka-muted" style={{ paddingBottom: 10 }}>
                {a.timezone ?? 'Time zone not known'}{a.usingOverrideToken ? ' · uses its own token' : a.platform === 'meta' ? ' · uses your WhatsApp token' : ''}
              </p>
            </details>
          </section>
        );
      })}
    </>
  );
}

export function YoutubeNew({ yt, busy, onConnect, onDisconnect, onSync }: {
  yt: YoutubeChannels | null;
  busy: string | null;
  onConnect: () => void;
  onDisconnect: (c: YoutubeChannelRow) => void;
  onSync: () => void;
}) {
  return (
    <section className="nk-card">
      <div className="nk-card-h"><h2>YouTube channels</h2></div>
      {!yt ? <div className="nk-skel" style={{ height: 64 }} /> : (
        <>
          {yt.channels.length === 0 ? (
            <p className="nka-sm nka-muted">No channel connected. Sign in with the Google account that owns the channel your video ads use.</p>
          ) : (
            <ul className="nka-list">
              {yt.channels.map((c) => (
                <li key={c.id} className="nka-item">
                  <div className="nka-row">
                    {c.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element -- remote channel picture
                      <img src={c.thumb} alt="" width={44} height={44} style={{ borderRadius: 22, objectFit: 'cover', flex: 'none' }} />
                    )}
                    <div className="nka-grow">
                      <b className="nka-xname">{c.title ?? c.channelId}</b>
                      <div className="nka-sm nka-muted">{compact(c.subscribers)} subscribers · {c.videos.toLocaleString()} videos · {c.lastSuccessAt ? `read ${fmtDateTime(c.lastSuccessAt)}` : 'first read running'}</div>
                    </div>
                    <button type="button" className="nka-ib" aria-label={`Disconnect ${c.title ?? 'channel'}`} onClick={() => onDisconnect(c)}><Trash2 size={18} /></button>
                  </div>
                  {c.lastError && <p className="nka-sm nka-stop">{c.lastError}</p>}
                  <p className="nka-sm nka-muted" style={{ marginTop: 4 }}>
                    {c.adAccounts.length
                      ? `Used by Google Ads: ${c.adAccounts.map((a) => `${a.name ?? 'account'} (${a.ads} video ad${a.ads === 1 ? '' : 's'})`).join(' · ')}.`
                      : 'No Google ads use this channel\u2019s videos yet.'}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {yt.unconnectedAdVideos > 0 && (
            <div className="nka-note wait" style={{ marginTop: 8 }}>
              {yt.unconnectedAdVideos} video{yt.unconnectedAdVideos === 1 ? '' : 's'} in your Google ads belong to a channel that is not connected.
            </div>
          )}
          <div className="nka-row nka-wrap nka-acts">
            <button type="button" className="nka-btn ink" disabled={!yt.available || busy === 'yt'} onClick={onConnect}>{busy === 'yt' ? 'Opening Google…' : 'Connect a YouTube channel'}</button>
            {yt.channels.length > 0 && (
              <button type="button" className="nka-btn" disabled={busy === 'ytsync'} onClick={onSync}><RefreshCw size={16} className={busy === 'ytsync' ? 'animate-spin' : ''} /> Read now</button>
            )}
          </div>
          {!yt.available && <p className="nka-sm nka-muted">Google sign-in is not set up on this server yet.</p>}
        </>
      )}
    </section>
  );
}

export function DataToolsNew({ tools, busy, status }: {
  tools: Array<{ key: string; title: string; desc: string; run: () => void }>;
  busy: string | null;
  status: GrowthStatus | null;
}) {
  return (
    <section className="nk-card">
      <div className="nk-card-h"><h2>Fix gaps in older data</h2></div>
      <ul className="nka-list">
        {tools.map((t) => (
          <li key={t.key} className="nka-item">
            <div className="nka-row">
              <div className="nka-grow">
                <b className="nka-xname">{t.title}</b>
                <div className="nka-sm nka-muted">{t.desc}</div>
              </div>
              <button type="button" className="nka-btn" disabled={busy === t.key} onClick={t.run}>{busy === t.key ? 'Starting…' : 'Run'}</button>
            </div>
          </li>
        ))}
      </ul>
      {status && (
        <p className="nka-sm nka-muted" style={{ marginTop: 10 }}>
          {status.facts.orders.toLocaleString()} orders counted{status.facts.lastBuiltAt ? `, last built ${fmtDateTime(status.facts.lastBuiltAt)}` : ''} · {status.touchpoints.toLocaleString()} store visits kept
          {status.clickhouse.enabled && !status.clickhouse.healthy ? ' · the fast store is not answering, the main one is used' : ''}
        </p>
      )}
    </section>
  );
}
