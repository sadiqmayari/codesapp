'use client';

import { useEffect, useState } from 'react';
import { Check, Link2, Loader2, Plus, Trash2, Unplug } from 'lucide-react';
import { useToast } from '@/components/toast';
import { SaCard, SaSpinner } from '../../_components/sa-ui';
import {
  CHANNELS, CHANNEL_COLOR, CHANNEL_LABEL, CHANNEL_PROVIDER, KIND_LABEL, disconnectStudioAccount, getStudioConfig,
  saveStudioConfig, studioConnect, studioMetaPick, studioOAuthUrl, updateStudioAccount,
  type Channel, type Kind, type PickResult, type Providers, type StudioAccount, type StudioConfig,
} from '@/lib/admin-creative';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ENV_HINT: Record<'linkedin' | 'x' | 'tiktok', string> = {
  linkedin: 'LINKEDIN_CLIENT_ID / LINKEDIN_CLIENT_SECRET',
  x: 'X_CLIENT_ID / X_CLIENT_SECRET',
  tiktok: 'TIKTOK_DEV_CLIENT_KEY / TIKTOK_DEV_CLIENT_SECRET',
};

/** Pick which accounts of a sign-in to post as. Used here (Meta) and on the callback page. */
export function AccountPicker({ pick, onDone, fail }: { pick: PickResult; onDone: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  // Default: the first option of each channel.
  const [chosen, setChosen] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const o of pick.options) if (!out[o.channel]) out[o.channel] = o.externalId;
    return out;
  });
  const [busy, setBusy] = useState(false);
  const channels = pick.options.map((o) => o.channel).filter((c, i, a) => a.indexOf(c) === i) as Channel[];

  const save = async () => {
    const accounts = Object.entries(chosen).filter(([, id]) => id).map(([channel, externalId]) => ({ channel: channel as Channel, externalId }));
    setBusy(true);
    try {
      const r = await studioConnect(pick.pickId, accounts);
      toast.success(`Connected: ${r.connected.map((c) => CHANNEL_LABEL[c]).join(', ')}`);
      onDone();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  return (
    <SaCard title="Choose the accounts to post as">
      <div style={{ display: 'grid', gap: 12 }}>
        {channels.map((c) => (
          <div key={c} style={{ display: 'grid', gap: 6 }}>
            <b style={{ fontSize: 13 }}>{CHANNEL_LABEL[c]}</b>
            {[{ externalId: '', name: "Don't connect", avatarUrl: null }, ...pick.options.filter((o) => o.channel === c)].map((o) => (
              <label key={o.externalId || 'none'} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="radio" name={`pick-${c}`} checked={(chosen[c] ?? '') === o.externalId} onChange={() => setChosen({ ...chosen, [c]: o.externalId })} />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {o.avatarUrl && <img src={o.avatarUrl} alt="" width={22} height={22} style={{ borderRadius: 11 }} />}
                {o.name}
              </label>
            ))}
          </div>
        ))}
        <div><button className="sa-btn primary" disabled={busy} onClick={save}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Connect</button></div>
      </div>
    </SaCard>
  );
}

function AccountsCard({ accounts, available, onChanged, fail }: { accounts: StudioAccount[]; available: Providers; onChanged: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [metaToken, setMetaToken] = useState('');
  const [metaOpen, setMetaOpen] = useState(false);
  const [pick, setPick] = useState<PickResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const byChannel = new Map(accounts.map((a) => [a.channel, a]));

  const connect = async (c: Channel) => {
    const p = CHANNEL_PROVIDER[c];
    if (p === 'meta') { setMetaOpen(true); return; }
    setBusy(c);
    try {
      const r = await studioOAuthUrl(p);
      window.location.href = r.url;
    } catch (e) { fail(e); setBusy(null); }
  };

  const metaPick = async () => {
    setBusy('meta');
    try {
      setPick(await studioMetaPick(metaToken));
      setMetaToken('');
      setMetaOpen(false);
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <SaCard title="Accounts">
        <div className="sa-table-wrap">
          <table className="sa-table">
            <tbody>
              {CHANNELS.map((c) => {
                const a = byChannel.get(c);
                const prov = CHANNEL_PROVIDER[c];
                const ready = available[prov];
                return (
                  <tr key={c}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 4, background: CHANNEL_COLOR[c], display: 'inline-block', marginRight: 6 }} />
                      <b>{CHANNEL_LABEL[c]}</b>
                    </td>
                    <td>
                      {a ? (
                        <div style={{ display: 'grid', gap: 2 }}>
                          <span>{a.name}</span>
                          {a.needsReconnect ? <span className="sa-pill crit" style={{ width: 'fit-content' }}>Reconnect</span>
                            : a.expiresSoon ? <span className="sa-pill warn" style={{ width: 'fit-content' }}>Sign-in ends soon — reconnect</span>
                              : <span className="sa-pill good" style={{ width: 'fit-content' }}>Connected</span>}
                          {a.lastError && <span className="sa-muted" style={{ fontSize: 11 }}>{a.lastError}</span>}
                        </div>
                      ) : ready ? <span className="sa-muted">Not connected</span>
                        : <span className="sa-muted" style={{ fontSize: 12 }}>Needs {ENV_HINT[prov as 'linkedin' | 'x' | 'tiktok']} on the server</span>}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {a && c === 'tiktok' && (
                          <select className="sa-select" style={{ width: 'auto' }} value={a.mode ?? 'inbox'} onChange={(e) => updateStudioAccount(c, { mode: e.target.value }).then(onChanged).catch(fail)}>
                            <option value="inbox">Send to TikTok drafts</option>
                            <option value="direct">Post directly (after TikTok audit)</option>
                          </select>
                        )}
                        {a && (
                          <label className="sa-btn" style={{ padding: '5px 10px' }}>
                            <input type="checkbox" checked={a.enabled} onChange={(e) => updateStudioAccount(c, { enabled: e.target.checked }).then(onChanged).catch(fail)} /> On
                          </label>
                        )}
                        <button className="sa-btn" disabled={!ready || busy === c} onClick={() => connect(c)}>
                          {busy === c ? <Loader2 size={14} className="animate-spin" /> : <Link2 size={14} />} {a ? 'Reconnect' : 'Connect'}
                        </button>
                        {a && (
                          <button className="sa-btn danger" aria-label="Disconnect" onClick={() => disconnectStudioAccount(c).then(() => { toast.success('Disconnected'); onChanged(); }).catch(fail)}>
                            <Unplug size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="sa-muted" style={{ fontSize: 12, margin: '10px 0 0' }}>
          LinkedIn connects the page and your profile in one sign-in. Facebook + Instagram use a Meta token with pages_manage_posts and instagram_content_publish.
          Redirect URL to register in each developer app: <code>{typeof window !== 'undefined' ? window.location.origin : ''}/super-admin/creative/callback</code>
        </p>
      </SaCard>

      {metaOpen && (
        <SaCard title="Connect Facebook + Instagram">
          <div style={{ display: 'grid', gap: 8 }}>
            <p className="sa-muted" style={{ margin: 0, fontSize: 13 }}>
              Meta Business Suite → Business settings → System users → Generate token for the Codentra app with <b>pages_show_list, pages_manage_posts, pages_read_engagement, instagram_basic, instagram_content_publish</b>. Paste it here; it is stored encrypted.
            </p>
            <textarea className="sa-input" rows={3} value={metaToken} onChange={(e) => setMetaToken(e.target.value)} placeholder="EAAG…" />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="sa-btn primary" disabled={metaToken.trim().length < 20 || busy === 'meta'} onClick={metaPick}>
                {busy === 'meta' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Find my pages
              </button>
              <button className="sa-btn" onClick={() => setMetaOpen(false)}>Cancel</button>
            </div>
          </div>
        </SaCard>
      )}
      {pick && <AccountPicker pick={pick} fail={fail} onDone={() => { setPick(null); onChanged(); }} />}
    </div>
  );
}

export function SettingsTab({ accounts, available, onChanged, fail }: { accounts: StudioAccount[]; available: Providers; onChanged: () => void; fail: (e: unknown) => void }) {
  const toast = useToast();
  const [cfg, setCfg] = useState<StudioConfig | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { getStudioConfig().then(setCfg).catch(fail); }, [fail]);

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      setCfg(await saveStudioConfig(cfg));
      toast.success('Saved');
      onChanged();
    } catch (e) { fail(e); } finally { setSaving(false); }
  };

  const setSlot = (i: number, patch: Partial<StudioConfig['slots'][number]>) =>
    setCfg((c) => (c ? { ...c, slots: c.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)) } : c));

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <AccountsCard accounts={accounts} available={available} onChanged={onChanged} fail={fail} />
      {!cfg ? <SaSpinner /> : (
        <>
          <SaCard title="Schedule" right={<button className="sa-btn" onClick={() => setCfg({ ...cfg, slots: [...cfg.slots, { id: `slot-${Date.now()}`, days: [1, 2, 3, 4, 5], time: '11:00', channels: ['linkedin_page'] }] })}><Plus size={14} /> Add a time</button>}>
            <div style={{ display: 'grid', gap: 12 }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
                <b>Draft posts ahead automatically</b> <span className="sa-muted">— nothing posts until you approve it</span>
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                Draft
                <input type="number" min={1} max={7} className="sa-input" style={{ width: 70 }} value={cfg.horizonDays} onChange={(e) => setCfg({ ...cfg, horizonDays: Number(e.target.value) })} />
                days ahead
              </label>
              {cfg.slots.map((s, i) => (
                <div key={s.id} style={{ display: 'grid', gap: 6, border: '1px solid var(--sa-border)', borderRadius: 10, padding: 10 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <input type="time" className="sa-input" style={{ width: 'auto' }} value={s.time} onChange={(e) => setSlot(i, { time: e.target.value })} />
                    <span className="sa-muted" style={{ fontSize: 12 }}>PKT</span>
                    {DAYS.map((d, n) => (
                      <label key={d} className="sa-btn" style={{ padding: '4px 8px', fontSize: 12 }}>
                        <input type="checkbox" checked={s.days.includes(n)} onChange={(e) => setSlot(i, { days: e.target.checked ? [...s.days, n] : s.days.filter((x) => x !== n) })} /> {d}
                      </label>
                    ))}
                    <button className="sa-btn danger" style={{ marginLeft: 'auto' }} aria-label="Remove time" onClick={() => setCfg({ ...cfg, slots: cfg.slots.filter((_, j) => j !== i) })}><Trash2 size={14} /></button>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {CHANNELS.map((c) => (
                      <label key={c} className="sa-btn" style={{ padding: '4px 8px', fontSize: 12 }}>
                        <input type="checkbox" checked={s.channels.includes(c)} onChange={(e) => setSlot(i, { channels: e.target.checked ? [...s.channels, c] : s.channels.filter((x) => x !== c) })} /> {CHANNEL_LABEL[c]}
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </SaCard>

          <SaCard title="Content">
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
                  <label key={k} style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                    <span className="sa-muted">{KIND_LABEL[k]} share</span>
                    <input type="number" min={0} max={100} className="sa-input" value={cfg.mix[k]} onChange={(e) => setCfg({ ...cfg, mix: { ...cfg.mix, [k]: Number(e.target.value) } })} />
                  </label>
                ))}
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">Posts built on a saying (%)</span>
                  <input type="number" min={0} max={100} className="sa-input" value={cfg.sayingShare} onChange={(e) => setCfg({ ...cfg, sayingShare: Number(e.target.value) })} />
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">Your name (quote cards, voice)</span>
                  <input className="sa-input" value={cfg.ownerName} onChange={(e) => setCfg({ ...cfg, ownerName: e.target.value })} />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">Your role</span>
                  <input className="sa-input" value={cfg.ownerRole} onChange={(e) => setCfg({ ...cfg, ownerRole: e.target.value })} />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">Default image</span>
                  <select className="sa-select" value={cfg.imageMode} onChange={(e) => setCfg({ ...cfg, imageMode: e.target.value as StudioConfig['imageMode'] })}>
                    <option value="auto">Pick for me (cards for data, AI for stories)</option>
                    <option value="card">Always branded cards</option>
                    <option value="ai">Always AI images</option>
                    <option value="none">No image</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">AI image model (OpenAI)</span>
                  <input className="sa-input" value={cfg.imageModel} onChange={(e) => setCfg({ ...cfg, imageModel: e.target.value })} />
                </label>
                <label style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">Daily email to</span>
                  <input className="sa-input" value={cfg.digestEmail} onChange={(e) => setCfg({ ...cfg, digestEmail: e.target.value })} />
                </label>
              </div>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={cfg.nameCouriers} onChange={(e) => setCfg({ ...cfg, nameCouriers: e.target.checked })} />
                Name couriers in data posts <span className="sa-muted">(off = &quot;Courier A, B, C&quot;)</span>
              </label>
            </div>
          </SaCard>

          <SaCard title="Voice per channel">
            <div style={{ display: 'grid', gap: 8 }}>
              <p className="sa-muted" style={{ margin: 0, fontSize: 12 }}>Leave blank for the default. Example: &quot;First person, direct, a strong opening line, no hashtags in the middle.&quot;</p>
              {CHANNELS.map((c) => (
                <label key={c} style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                  <span className="sa-muted">{CHANNEL_LABEL[c]}</span>
                  <input className="sa-input" value={cfg.voices[c] ?? ''} onChange={(e) => setCfg({ ...cfg, voices: { ...cfg.voices, [c]: e.target.value } })} />
                </label>
              ))}
            </div>
          </SaCard>

          <div>
            <button className="sa-btn primary" disabled={saving} onClick={save}>{saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save settings</button>
          </div>
        </>
      )}
    </div>
  );
}
