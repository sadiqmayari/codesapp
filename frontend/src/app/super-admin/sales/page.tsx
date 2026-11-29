'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check, ExternalLink, Inbox, Loader2, Mail, MessageCircle, Play, Plus, Power, RefreshCw,
  Search, Send, Sparkles, Target, Users, X,
} from 'lucide-react';
import { ApiError } from '@/lib/api';
import { fmtDateTime } from '@/lib/utils';
import { useToast } from '@/components/toast';
import {
  STAGE_LABEL, addSalesLeads, approveSales, editSalesMessage, getSalesOverview, getSalesQueue,
  getSalesWhatsapp, listSalesLeads, markWhatsappSent, redraftSalesLead, runSalesNow, saveSalesConfig,
  skipSales, updateSalesLead,
  type LeadStage, type SalesConfig, type SalesLead, type SalesMessage, type SalesOverview,
} from '@/lib/admin-sales';
import { SaCard, SaPageHeader, SaSpinner, SaTile } from '../_components/sa-ui';

export const dynamic = 'force-dynamic';

type Tab = 'queue' | 'whatsapp' | 'leads' | 'settings';
const STAGES = Object.keys(STAGE_LABEL) as LeadStage[];
const STAGE_TONE: Partial<Record<LeadStage, string>> = {
  drafted: 'warn', contacted: 'info', replied: 'good', demo: 'good', signed_up: 'good', won: 'good',
  lost: 'slate', unsubscribed: 'crit', skipped: 'slate',
};

export default function SalesAutopilotPage() {
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('queue');
  const [ov, setOv] = useState<SalesOverview | null>(null);
  const [busy, setBusy] = useState(false);

  const fail = useCallback((e: unknown) => {
    if (e instanceof ApiError && (e.status === 401 || e.status === 403)) router.replace('/super-admin/login');
    else toast.error(e instanceof ApiError ? e.userMessage : 'Something went wrong');
  }, [router, toast]);

  const loadOv = useCallback(() => getSalesOverview().then(setOv).catch(fail), [fail]);
  useEffect(() => { void loadOv(); }, [loadOv]);

  const run = async () => {
    setBusy(true);
    try {
      const r = await runSalesNow();
      toast.success(`Found ${r.found} · checked ${r.checked} · drafted ${r.drafted} · sent ${r.sent}`);
      await loadOv();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const toggle = async () => {
    if (!ov) return;
    try {
      await saveSalesConfig({ enabled: !ov.config.enabled });
      toast.success(ov.config.enabled ? 'Autopilot paused' : 'Autopilot on');
      await loadOv();
    } catch (e) { fail(e); }
  };

  if (!ov) return <SaSpinner />;
  const s = ov.stages;
  const r = ov.readiness;
  const missing = [
    !r.email && 'RESEND_API_KEY or SMTP (sending)',
    !r.crmWorkspace && 'PUBLIC_LEADS_COMPANY_ID (leads into your CodesApp contacts)',
  ].filter(Boolean) as string[];

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <SaPageHeader
        title="Sales autopilot"
        subtitle="Finds Pakistani stores, checks their site, drafts outreach. You approve first messages; follow-ups go out on their own and stop when they reply."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="sa-btn" onClick={run} disabled={busy}>
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />} Run now
            </button>
            <button className={`sa-btn ${ov.config.enabled ? '' : 'primary'}`} onClick={toggle}>
              <Power size={14} /> {ov.config.enabled ? 'Pause autopilot' : 'Turn on autopilot'}
            </button>
          </div>
        }
      />

      {missing.length > 0 && (
        <div className="sa-alert-error" style={{ padding: 12, borderRadius: 10 }}>
          Not set on the server yet: {missing.join(' · ')}.
        </div>
      )}

      <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
        Store search: Common Crawl web index{ov.crawl.pages ? ` (page ${ov.crawl.page} of ${ov.crawl.pages}, ${ov.crawl.today} today)` : ''}{r.brave ? ' + Brave' : ''}. Emails go out as <b>{ov.sender.from}</b>, replies go to <b>{ov.sender.replyTo}</b>.
        {!ov.sender.ownMailbox && ' To send from your own address, add that mailbox to the server as SALES_SMTP_USER and SALES_SMTP_PASS.'}
      </p>

      <div className="sa-kpis">
        <SaTile label="Waiting your OK" value={ov.queue} icon={Inbox} tone={ov.queue ? 'amber' : 'slate'} />
        <SaTile label="WhatsApp to send" value={ov.waToSend} icon={MessageCircle} tone={ov.waToSend ? 'green' : 'slate'} />
        <SaTile label="Emails today" value={`${ov.sentToday} / ${ov.config.dailyCap}`} icon={Mail} tone="info" />
        <SaTile label="Contacted" value={s.contacted} icon={Send} />
        <SaTile label="Replied + demo" value={s.replied + s.demo} icon={Users} tone="green" />
        <SaTile label="Signed up + live" value={s.signed_up + s.won} icon={Target} tone="green"
          foot={`Autopilot ${ov.config.enabled ? 'on' : 'paused'}${ov.lastDiscoverDay ? ` · last search ${ov.lastDiscoverDay}` : ''}`} />
      </div>

      <div className="sa-seg" style={{ width: 'fit-content', maxWidth: '100%', overflowX: 'auto' }}>
        {([['queue', `Approve (${ov.queue})`], ['whatsapp', `WhatsApp (${ov.waToSend})`], ['leads', 'Leads'], ['settings', 'Settings']] as [Tab, string][]).map(([k, n]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{n}</button>
        ))}
      </div>

      {tab === 'queue' && <QueueTab onChange={loadOv} fail={fail} />}
      {tab === 'whatsapp' && <WhatsappTab onChange={loadOv} fail={fail} />}
      {tab === 'leads' && <LeadsTab stages={s} onChange={loadOv} fail={fail} />}
      {tab === 'settings' && <SettingsTab cfg={ov.config} onSaved={loadOv} fail={fail} />}
    </div>
  );
}

function LeadFacts({ l }: { l: SalesLead }) {
  return (
    <div style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, display: 'inline-flex', gap: 5, alignItems: 'center' }}>
        {l.name || l.host} <ExternalLink size={12} />
      </a>
      <span className="sa-muted">{l.host} · score {l.score}/5</span>
      <span className="sa-muted">{l.reasons.join(' · ')}</span>
      {l.instagram && <span className="sa-muted">Instagram @{l.instagram}</span>}
    </div>
  );
}

function QueueTab({ onChange, fail }: { onChange: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<SalesMessage[] | null>(null);
  const [edit, setEdit] = useState<Record<number, { subject: string; body: string }>>({});
  const [working, setWorking] = useState(false);

  const load = useCallback(() => getSalesQueue().then(setRows).catch(fail), [fail]);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setWorking(true);
    try { await fn(); toast.success(msg); await load(); onChange(); } catch (e) { fail(e); } finally { setWorking(false); }
  };

  if (!rows) return <SaSpinner />;
  if (!rows.length) {
    return <SaCard><p className="sa-muted" style={{ margin: 0 }}>Nothing to approve. New drafts arrive after the next run.</p></SaCard>;
  }
  const saveEdit = async (m: SalesMessage) => {
    const e = edit[m.id];
    await editSalesMessage(m.id, { subject: e.subject, body: e.body });
    setEdit((x) => { const n = { ...x }; delete n[m.id]; return n; });
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard
        title={`${rows.length} first messages`}
        right={
          <button className="sa-btn primary" disabled={working} onClick={() => act(() => approveSales(rows.map((m) => m.id)), 'Approved. Emails go out in the send window; WhatsApp is in the WhatsApp tab.')}>
            <Check size={14} /> Approve all
          </button>
        }
      >
        <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
          Approved emails send within the daily cap, with an unsubscribe link. Follow-ups after that send automatically and stop on reply.
        </p>
      </SaCard>
      {rows.map((m) => {
        const e = edit[m.id];
        return (
          <SaCard key={m.id} bodyClassName="sa-card-body">
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1.6fr)', gap: 16 }} className="sales-msg">
              <div>
                <LeadFacts l={m.lead} />
                <p style={{ margin: '8px 0 0', fontSize: 12 }}>
                  <span className={`sa-pill ${m.channel === 'whatsapp' ? 'good' : 'info'}`}>{m.channel === 'whatsapp' ? 'WhatsApp' : 'Email'}</span>{' '}
                  <span className="sa-muted">to {m.channel === 'whatsapp' ? `+${m.to}` : m.to}</span>
                </p>
              </div>
              <div style={{ display: 'grid', gap: 8 }}>
                {e ? (
                  <>
                    {m.channel === 'email' && <input className="sa-input" value={e.subject} onChange={(ev) => setEdit({ ...edit, [m.id]: { ...e, subject: ev.target.value } })} />}
                    <textarea className="sa-input" rows={7} value={e.body} onChange={(ev) => setEdit({ ...edit, [m.id]: { ...e, body: ev.target.value } })} />
                  </>
                ) : (
                  <>
                    {m.subject && <b style={{ fontSize: 13 }}>{m.subject}</b>}
                    <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--sa-surface-2)', borderRadius: 10, padding: 12 }}>{m.body}</div>
                  </>
                )}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {e ? (
                    <>
                      <button className="sa-btn primary" disabled={working} onClick={() => act(async () => { await saveEdit(m); await approveSales([m.id]); }, 'Saved and approved')}><Check size={14} /> Save + approve</button>
                      <button className="sa-btn" onClick={() => setEdit((x) => { const n = { ...x }; delete n[m.id]; return n; })}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button className="sa-btn primary" disabled={working} onClick={() => act(() => approveSales([m.id]), 'Approved')}><Check size={14} /> Approve</button>
                      <button className="sa-btn" onClick={() => setEdit({ ...edit, [m.id]: { subject: m.subject ?? '', body: m.body } })}>Edit</button>
                      <button className="sa-btn" disabled={working} onClick={() => act(() => redraftSalesLead(m.lead.id), 'Rewritten')}><Sparkles size={14} /> Rewrite</button>
                      <button className="sa-btn danger" disabled={working} onClick={() => act(() => skipSales([m.id]), 'Skipped')}><X size={14} /> Skip</button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </SaCard>
        );
      })}
      <style>{`@media(max-width:760px){.sales-msg{grid-template-columns:minmax(0,1fr)!important}}`}</style>
    </div>
  );
}

function WhatsappTab({ onChange, fail }: { onChange: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [rows, setRows] = useState<SalesMessage[] | null>(null);
  const load = useCallback(() => getSalesWhatsapp().then(setRows).catch(fail), [fail]);
  useEffect(() => { void load(); }, [load]);
  if (!rows) return <SaSpinner />;
  if (!rows.length) return <SaCard><p className="sa-muted" style={{ margin: 0 }}>No WhatsApp messages to send. Approve some in the Approve tab.</p></SaCard>;
  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
        Open each one on your phone or WhatsApp Web, tap send, then mark it sent. Nothing is sent automatically.
      </p>
      {rows.map((m) => (
        <SaCard key={m.id}>
          <div style={{ display: 'grid', gap: 8 }}>
            <LeadFacts l={m.lead} />
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 13, background: 'var(--sa-surface-2)', borderRadius: 10, padding: 12 }}>{m.body}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <a className="sa-btn primary" href={m.waLink ?? '#'} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> Open in WhatsApp (+{m.to})</a>
              <button className="sa-btn" onClick={async () => { try { await markWhatsappSent(m.id); toast.success('Logged as contacted'); await load(); onChange(); } catch (e) { fail(e); } }}><Check size={14} /> I sent it</button>
            </div>
          </div>
        </SaCard>
      ))}
    </div>
  );
}

function LeadsTab({ stages, onChange, fail }: { stages: Record<LeadStage, number>; onChange: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [stage, setStage] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: SalesLead[]; total: number } | null>(null);
  const [urls, setUrls] = useState('');

  const load = useCallback(() => {
    listSalesLeads(stage, q, page).then((r) => setData({ items: r.items, total: r.meta.total })).catch(fail);
  }, [stage, q, page, fail]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const setLeadStage = async (l: SalesLead, st: LeadStage) => {
    try { await updateSalesLead(l.id, { stage: st }); toast.success(`${l.name || l.host}: ${STAGE_LABEL[st]}`); load(); onChange(); } catch (e) { fail(e); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard title="Add stores by hand">
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input className="sa-input" style={{ flex: '1 1 260px' }} placeholder="khayest.pk, another-store.pk" value={urls} onChange={(e) => setUrls(e.target.value)} />
          <button className="sa-btn" disabled={!urls.trim()} onClick={async () => { try { const r = await addSalesLeads(urls); toast.success(`${r.added} added. Checked on the next run.`); setUrls(''); load(); onChange(); } catch (e) { fail(e); } }}><Plus size={14} /> Add</button>
        </div>
      </SaCard>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 220px' }}>
          <Search size={14} style={{ position: 'absolute', left: 10, top: 11, opacity: .5 }} />
          <input className="sa-input" style={{ paddingLeft: 30 }} placeholder="Search store" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        </div>
        <select className="sa-select" style={{ width: 'auto' }} value={stage} onChange={(e) => { setStage(e.target.value); setPage(1); }}>
          <option value="">All stages</option>
          {STAGES.map((st) => <option key={st} value={st}>{STAGE_LABEL[st]} ({stages[st] ?? 0})</option>)}
        </select>
        <button className="sa-btn" onClick={load}><RefreshCw size={14} /></button>
      </div>
      <SaCard bodyClassName="">
        <div className="sa-table-wrap" style={{ overflowX: 'auto' }}>
          <table className="sa-table">
            <thead><tr><th>Store</th><th>Signals</th><th className="n">Score</th><th>Stage</th><th>Last sent</th></tr></thead>
            <tbody>
              {!data ? <tr><td colSpan={5}><SaSpinner pad={20} /></td></tr> : data.items.length === 0 ? (
                <tr><td colSpan={5} className="sa-muted">No leads match.</td></tr>
              ) : data.items.map((l) => (
                <tr key={l.id}>
                  <td>
                    <a href={l.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600 }}>{l.name || l.host}</a>
                    <div className="sub">{l.host}{l.emails[0] ? ` · ${l.emails[0]}` : ''}{l.whatsapp[0] ? ` · +${l.whatsapp[0]}` : ''}</div>
                  </td>
                  <td className="sub" style={{ maxWidth: 320 }}>{l.error ? <span>{l.error}</span> : l.reasons.join(' · ')}</td>
                  <td className="n">{l.score}</td>
                  <td>
                    <select className="sa-select" style={{ width: 'auto', padding: '4px 8px' }} value={l.stage} onChange={(e) => setLeadStage(l, e.target.value as LeadStage)}>
                      {STAGES.map((st) => <option key={st} value={st}>{STAGE_LABEL[st]}</option>)}
                    </select>
                    <span className={`sa-pill ${STAGE_TONE[l.stage] ?? 'slate'}`} style={{ marginLeft: 6 }}>{l.followupStep ? `follow-up ${l.followupStep}` : STAGE_LABEL[l.stage]}</span>
                  </td>
                  <td className="sub">{l.lastSentAt ? fmtDateTime(l.lastSentAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SaCard>
      {data && data.total > 50 && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
          <span className="sa-muted" style={{ fontSize: 13 }}>Page {page} of {Math.ceil(data.total / 50)}</span>
          <button className="sa-btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <button className="sa-btn" disabled={page * 50 >= data.total} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}
    </div>
  );
}

function SettingsTab({ cfg, onSaved, fail }: { cfg: SalesConfig; onSaved: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    queries: cfg.queries.join('\n'),
    queriesPerDay: String(cfg.queriesPerDay),
    ccPagesPerDay: String(cfg.ccPagesPerDay),
    dailyCap: String(cfg.dailyCap),
    minScore: String(cfg.minScore),
    followupDays: cfg.followupDays.join(', '),
    from: String(cfg.sendHours[0]),
    to: String(cfg.sendHours[1]),
    fromName: cfg.fromName,
    fromEmail: cfg.fromEmail,
    signature: cfg.signature,
  });
  const [saving, setSaving] = useState(false);
  const field = (label: string, el: React.ReactNode, hint?: string) => (
    <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>
      <span style={{ fontWeight: 600 }}>{label}</span>{el}{hint && <span className="sa-muted" style={{ fontSize: 12 }}>{hint}</span>}
    </label>
  );
  const save = async () => {
    setSaving(true);
    try {
      await saveSalesConfig({
        queries: f.queries.split('\n').map((x) => x.trim()).filter(Boolean),
        queriesPerDay: Number(f.queriesPerDay),
        ccPagesPerDay: Number(f.ccPagesPerDay),
        dailyCap: Number(f.dailyCap),
        minScore: Number(f.minScore),
        followupDays: f.followupDays.split(/[,\s]+/).map(Number).filter((n) => n > 0),
        sendHours: [Number(f.from), Number(f.to)],
        fromName: f.fromName,
        fromEmail: f.fromEmail,
        signature: f.signature,
      });
      toast.success('Saved');
      onSaved();
    } catch (e) { fail(e); } finally { setSaving(false); }
  };
  return (
    <SaCard title="Autopilot settings" right={<button className="sa-btn primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>}>
      <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))' }}>
        {field('Emails per day', <input className="sa-input" type="number" min={0} max={50} value={f.dailyCap} onChange={(e) => setF({ ...f, dailyCap: e.target.value })} />, 'Keep it at 20–30 so codentra.pk stays out of spam.')}
        {field('Web index pages per day', <input className="sa-input" type="number" min={0} max={96} value={f.ccPagesPerDay} onChange={(e) => setF({ ...f, ccPagesPerDay: e.target.value })} />, 'Free Common Crawl index. Each page finds about 10–15 Pakistani stores.')}
        {field('Brave searches per day (needs key)', <input className="sa-input" type="number" min={0} max={20} value={f.queriesPerDay} onChange={(e) => setF({ ...f, queriesPerDay: e.target.value })} />, 'Only used when BRAVE_SEARCH_API_KEY is set.')}
        {field('Minimum score to draft', <input className="sa-input" type="number" min={1} max={5} value={f.minScore} onChange={(e) => setF({ ...f, minScore: e.target.value })} />)}
        {field('Follow-up after (days)', <input className="sa-input" value={f.followupDays} onChange={(e) => setF({ ...f, followupDays: e.target.value })} />, 'e.g. 3, 7')}
        {field('Send from hour (PKT)', <input className="sa-input" type="number" min={0} max={23} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />)}
        {field('Send until hour (PKT)', <input className="sa-input" type="number" min={1} max={24} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />)}
        {field('From name', <input className="sa-input" value={f.fromName} onChange={(e) => setF({ ...f, fromName: e.target.value })} />)}
        {field('From email', <input className="sa-input" type="email" value={f.fromEmail} onChange={(e) => setF({ ...f, fromEmail: e.target.value })} />, 'Replies come here. The domain must be verified with your email provider.')}
      </div>
      <div style={{ display: 'grid', gap: 14, marginTop: 14 }}>
        {field('Signature', <textarea className="sa-input" rows={3} value={f.signature} onChange={(e) => setF({ ...f, signature: e.target.value })} />)}
        {field('Brave search queries (one per line)', <textarea className="sa-input" rows={10} value={f.queries} onChange={(e) => setF({ ...f, queries: e.target.value })} />, 'Rotated a few per day. Marketplaces and blogs are filtered out automatically.')}
      </div>
    </SaCard>
  );
}
