'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Pencil, Star, Archive, ArchiveRestore } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { Modal } from '@/components/ui/modal';
import type { Plan } from '@/lib/crm-types';
import { PLAN_CURRENCIES, currencySymbol, formatMoney, perPeriod } from '@/lib/money';
import { SaCard, SaPageHeader, SaSpinner } from '../_components/sa-ui';

interface ModuleDef {
  key: string;
  label: string;
  description: string;
  group: string;
  parent: string | null;
}

interface PlanForm {
  id?: number;
  plan_name: string;
  contact_limit: number;
  template_limit: number;
  user_limit: number;
  monthly_price: number;
  setup_fee: number;
  webhook_enabled: boolean;
  ai_enabled: boolean;
  proactive_notifications: boolean;
  broadcasts_enabled: boolean;
  shopify_store_limit: number;
  whatsapp_number_limit: number;
  extra_store_price: number;
  extra_number_price: number;
  is_public: boolean;
  display_order: number;
  is_highlighted: boolean;
  tagline: string;
  features: string;
  cta_label: string;
  currency: string;
  billing_period: string;
  modules: string[];
}

const EMPTY: PlanForm = {
  plan_name: '', contact_limit: 0, template_limit: 0, user_limit: 0,
  monthly_price: 0, setup_fee: 0, webhook_enabled: true, ai_enabled: false,
  proactive_notifications: false, broadcasts_enabled: false, shopify_store_limit: 1,
  whatsapp_number_limit: 1, extra_store_price: 0, extra_number_price: 0, is_public: false,
  display_order: 0, is_highlighted: false, tagline: '', features: '', cta_label: '',
  currency: 'PKR', billing_period: 'month', modules: [],
};

function num(v: string | number | null | undefined) {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function limitText(n: number) {
  return n > 0 ? n.toLocaleString() : 'Unlimited';
}

function toForm(p: Plan): PlanForm {
  return {
    id: p.id, plan_name: p.plan_name, contact_limit: p.contact_limit,
    template_limit: p.template_limit, user_limit: p.user_limit,
    monthly_price: num(p.monthly_price), setup_fee: num(p.setup_fee),
    webhook_enabled: p.webhook_enabled, ai_enabled: p.ai_enabled ?? false,
    proactive_notifications: p.proactive_notifications ?? false,
    broadcasts_enabled: p.broadcasts_enabled ?? false,
    shopify_store_limit: p.shopify_store_limit ?? 1,
    whatsapp_number_limit: p.whatsapp_number_limit ?? 1,
    extra_store_price: num(p.extra_store_price), extra_number_price: num(p.extra_number_price),
    is_public: p.is_public ?? false, display_order: p.display_order ?? 0,
    is_highlighted: p.is_highlighted ?? false, tagline: p.tagline ?? '',
    features: (p.features ?? []).join('\n'), cta_label: p.cta_label ?? '',
    currency: (p.currency || 'PKR').toUpperCase(), billing_period: p.billing_period || 'month',
    modules: p.modules ?? [],
  };
}

export default function SuperAdminPlansPage() {
  const router = useRouter();
  const toast = useToast();
  const [rows, setRows] = useState<Plan[]>([]);
  const [registry, setRegistry] = useState<ModuleDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<PlanForm | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [plans, reg] = await Promise.all([
        apiFetch<Plan[]>('/super-admin/plans'),
        apiFetch<ModuleDef[]>('/super-admin/module-registry').catch(() => [] as ModuleDef[]),
      ]);
      setRows(plans);
      setRegistry(reg);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
        router.replace('/super-admin/login');
        return;
      }
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed to load plans');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = (f: PlanForm) => {
    setErrors([]);
    setForm(f);
  };

  // Mirrors the server validator (plan-input.ts) so most mistakes show before Save.
  const localErrors = useMemo(() => {
    if (!form) return [] as string[];
    const e: string[] = [];
    if (!form.plan_name.trim()) e.push('Plan name is required');
    const ints: [keyof PlanForm, string][] = [
      ['contact_limit', 'Contact limit'], ['template_limit', 'Template limit'], ['user_limit', 'User limit'],
      ['shopify_store_limit', 'Store limit'], ['whatsapp_number_limit', 'WhatsApp number limit'],
    ];
    for (const [k, label] of ints) {
      const v = Number(form[k]);
      if (!Number.isInteger(v) || v < 0) e.push(`${label} must be a whole number, 0 or more`);
    }
    const money: [keyof PlanForm, string][] = [
      ['monthly_price', 'Monthly price'], ['setup_fee', 'Setup fee'],
      ['extra_store_price', 'Extra store price'], ['extra_number_price', 'Extra number price'],
    ];
    for (const [k, label] of money) {
      const v = Number(form[k]);
      if (!Number.isFinite(v)) e.push(`${label} must be a number`);
      else if (v < 0) e.push(`${label} can't be below 0`);
    }
    return e;
  }, [form]);

  const save = async () => {
    if (!form) return;
    if (localErrors.length) {
      setErrors(localErrors);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      const body = {
        plan_name: form.plan_name.trim(),
        contact_limit: Number(form.contact_limit),
        template_limit: Number(form.template_limit),
        user_limit: Number(form.user_limit),
        monthly_price: Number(form.monthly_price),
        setup_fee: Number(form.setup_fee),
        webhook_enabled: form.webhook_enabled,
        ai_enabled: form.ai_enabled,
        proactive_notifications: form.proactive_notifications,
        broadcasts_enabled: form.broadcasts_enabled,
        shopify_store_limit: Number(form.shopify_store_limit),
        whatsapp_number_limit: Number(form.whatsapp_number_limit),
        extra_store_price: Number(form.extra_store_price),
        extra_number_price: Number(form.extra_number_price),
        is_public: form.is_public,
        display_order: Number(form.display_order),
        is_highlighted: form.is_highlighted,
        tagline: form.tagline.trim() || null,
        cta_label: form.cta_label.trim() || null,
        currency: form.currency,
        billing_period: form.billing_period,
        features: form.features.split('\n').map((f) => f.trim()).filter((f) => f.length > 0),
        modules: form.modules,
      };
      if (form.id) {
        await apiFetch(`/super-admin/plans/${form.id}`, { method: 'PATCH', body });
        toast.success('Plan updated — applies to every workspace on it now');
      } else {
        await apiFetch('/super-admin/plans', { method: 'POST', body });
        toast.success('Plan created');
      }
      setForm(null);
      load();
    } catch (e) {
      const msg = e instanceof ApiError ? e.userMessage : 'Save failed';
      setErrors(msg.split(' · '));
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (p: Plan) => {
    setBusyId(p.id);
    try {
      setRows(await apiFetch<Plan[]>(`/super-admin/plans/${p.id}/default`, { method: 'POST' }));
      toast.success(`New signups now start on ${p.plan_name}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed');
    } finally {
      setBusyId(null);
    }
  };

  const setArchived = async (p: Plan, archived: boolean) => {
    setBusyId(p.id);
    try {
      setRows(await apiFetch<Plan[]>(`/super-admin/plans/${p.id}/archive`, { method: 'POST', body: { archived } }));
      toast.success(archived ? `${p.plan_name} archived` : `${p.plan_name} restored`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Failed');
    } finally {
      setBusyId(null);
    }
  };

  const toggleModule = (key: string) => {
    if (!form) return;
    const on = form.modules.includes(key);
    let next = on ? form.modules.filter((k) => k !== key) : [...form.modules, key];
    // Turning a parent off also drops its sub-switches.
    if (on) next = next.filter((k) => registry.find((m) => m.key === k)?.parent !== key);
    setForm({ ...form, modules: next });
  };

  const groups = useMemo(() => {
    const g = new Map<string, ModuleDef[]>();
    for (const m of registry) g.set(m.group, [...(g.get(m.group) ?? []), m]);
    return Array.from(g.entries());
  }, [registry]);

  const sym = currencySymbol(form?.currency);

  return (
    <div className="sa-content">
      <SaPageHeader
        title="Plans"
        subtitle="Limits, prices and included modules. A change applies to every workspace on the plan straight away; past invoices keep their own snapshot."
        actions={
          <button className="sa-btn primary" onClick={() => open({ ...EMPTY })}>
            <Plus size={16} /> New plan
          </button>
        }
      />

      <SaCard bodyClassName="">
        <div className="sa-table-wrap">
          <table className="sa-table" style={{ minWidth: 980 }}>
            <thead>
              <tr>
                <th>Plan</th><th className="n">Workspaces</th><th className="n">Contacts</th>
                <th className="n">Templates</th><th className="n">Users</th><th className="n">Stores · Numbers</th>
                <th className="n">Price</th><th className="n">Setup</th><th>Includes</th><th>Status</th><th />
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={11}><SaSpinner /></td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={11} className="sa-faint" style={{ textAlign: 'center', padding: 40 }}>No plans yet.</td></tr>
              ) : (
                rows.map((p) => (
                  <tr key={p.id} style={p.archived_at ? { opacity: 0.6 } : undefined}>
                    <td style={{ fontWeight: 600 }}>{p.plan_name}</td>
                    <td className="n">{(p.client_count ?? 0).toLocaleString()}</td>
                    <td className="n">{limitText(p.contact_limit)}</td>
                    <td className="n">{limitText(p.template_limit)}</td>
                    <td className="n">{limitText(p.user_limit)}</td>
                    <td className="n">{p.shopify_store_limit ?? 1} · {p.whatsapp_number_limit ?? 1}</td>
                    <td className="n" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {formatMoney(p.monthly_price, p.currency)} <span className="sa-faint" style={{ fontWeight: 400 }}>{perPeriod(p.billing_period)}</span>
                    </td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>{formatMoney(p.setup_fee, p.currency)}</td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {p.broadcasts_enabled && <span className="sa-pill info">Broadcasts</span>}
                        {p.ai_enabled && <span className="sa-pill info">AI</span>}
                        {p.webhook_enabled && <span className="sa-pill slate">Webhooks</span>}
                        {p.proactive_notifications && <span className="sa-pill slate">Delivery updates</span>}
                        {(p.modules?.length ?? 0) > 0 && (
                          <span className="sa-pill good" title={(p.modules ?? []).map((k) => registry.find((m) => m.key === k)?.label ?? k).join(', ')}>
                            {p.modules!.length} module{p.modules!.length > 1 ? 's' : ''}
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {p.is_default && <span className="sa-pill good">Default signup</span>}
                        {p.archived_at ? (
                          <span className="sa-pill warn">Archived</span>
                        ) : p.is_public ? (
                          <span className="sa-pill good">Public{p.is_highlighted && ' ★'}</span>
                        ) : (
                          <span className="sa-faint" style={{ fontSize: 12 }}>Hidden</span>
                        )}
                      </div>
                    </td>
                    <td className="n" style={{ whiteSpace: 'nowrap' }}>
                      {!p.is_default && !p.archived_at && (
                        <button className="sa-iconbtn" title="Make the default plan for new signups" aria-label={`Make ${p.plan_name} the default signup plan`}
                          disabled={busyId === p.id} onClick={() => makeDefault(p)}>
                          <Star size={15} />
                        </button>
                      )}
                      {!p.is_default && (
                        <button className="sa-iconbtn" title={p.archived_at ? 'Restore' : 'Archive (hide from pricing + requests)'}
                          aria-label={p.archived_at ? `Restore ${p.plan_name}` : `Archive ${p.plan_name}`}
                          disabled={busyId === p.id} onClick={() => setArchived(p, !p.archived_at)}>
                          {p.archived_at ? <ArchiveRestore size={15} /> : <Archive size={15} />}
                        </button>
                      )}
                      <button className="sa-iconbtn" title="Edit" aria-label={`Edit ${p.plan_name}`} onClick={() => open(toForm(p))}>
                        <Pencil size={15} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SaCard>

      <Modal
        open={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit plan' : 'New plan'}
        footer={
          <>
            <button className="sa-btn" onClick={() => setForm(null)}>Cancel</button>
            <button className="sa-btn primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save plan'}</button>
          </>
        }
      >
        {form && (
          <div className="sa-root" data-sa-theme="codesapp" style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: 0, background: 'transparent' }}>
            {form.id && (
              <p className="sa-faint" style={{ fontSize: 13, margin: 0 }}>
                {(rows.find((r) => r.id === form.id)?.client_count ?? 0).toLocaleString()} workspaces are on this plan. Changes apply to them straight away.
              </p>
            )}
            {errors.length > 0 && (
              <div role="alert" style={{ border: '1px solid var(--sa-bad, #e5484d)', borderRadius: 10, padding: '10px 12px', fontSize: 13 }}>
                {errors.map((e) => <div key={e}>{e}</div>)}
              </div>
            )}
            <Inp label="Plan name" value={form.plan_name} onChange={(v) => setForm({ ...form, plan_name: v })} />

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 16 }}>
              <div>
                <label className="sa-muted" htmlFor="plan-currency" style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Currency</label>
                <select id="plan-currency" className="sa-input" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
                  {PLAN_CURRENCIES.map((c) => <option key={c} value={c}>{c} · {currencySymbol(c)}</option>)}
                </select>
              </div>
              <NumInp label={`Price (${sym})`} value={form.monthly_price} step="0.01" onChange={(v) => setForm({ ...form, monthly_price: v })} />
              <NumInp label={`Setup fee (${sym}, first invoice)`} value={form.setup_fee} step="0.01" onChange={(v) => setForm({ ...form, setup_fee: v })} />
              <div>
                <label className="sa-muted" htmlFor="plan-period" style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Billing period</label>
                <select id="plan-period" className="sa-input" value={form.billing_period} onChange={(e) => setForm({ ...form, billing_period: e.target.value })}>
                  <option value="month">Month</option>
                  <option value="year">Year</option>
                </select>
              </div>
            </div>

            <p className="sa-faint" style={{ fontSize: 12, margin: 0 }}>Limits: 0 means unlimited.</p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 16 }}>
              <NumInp label="Contacts" value={form.contact_limit} onChange={(v) => setForm({ ...form, contact_limit: v })} />
              <NumInp label="Templates" value={form.template_limit} onChange={(v) => setForm({ ...form, template_limit: v })} />
              <NumInp label="Team members" value={form.user_limit} onChange={(v) => setForm({ ...form, user_limit: v })} />
              <NumInp label="Stores included" value={form.shopify_store_limit} onChange={(v) => setForm({ ...form, shopify_store_limit: v })} />
              <NumInp label="WhatsApp numbers included" value={form.whatsapp_number_limit} onChange={(v) => setForm({ ...form, whatsapp_number_limit: v })} />
              <NumInp label={`Per extra store (${sym}/cycle)`} value={form.extra_store_price} step="0.01" onChange={(v) => setForm({ ...form, extra_store_price: v })} />
              <NumInp label={`Per extra number (${sym}/cycle)`} value={form.extra_number_price} step="0.01" onChange={(v) => setForm({ ...form, extra_number_price: v })} />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <Chk label="Broadcasts" checked={form.broadcasts_enabled} onChange={(c) => setForm({ ...form, broadcasts_enabled: c })} />
              <Chk label="AI assistant" checked={form.ai_enabled} onChange={(c) => setForm({ ...form, ai_enabled: c })} />
              <Chk label="Webhooks" checked={form.webhook_enabled} onChange={(c) => setForm({ ...form, webhook_enabled: c })} />
              <Chk label="Automatic delivery updates" checked={form.proactive_notifications} onChange={(c) => setForm({ ...form, proactive_notifications: c })} />
            </div>

            <div style={{ paddingTop: 12, borderTop: '1px solid var(--sa-border)' }}>
              <p className="sa-faint" style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Included modules</p>
              <p className="sa-faint" style={{ fontSize: 12, margin: '0 0 10px' }}>
                Switched on for every workspace on this plan. A per-workspace setting on the client page still wins.
              </p>
              {groups.length === 0 ? (
                <p className="sa-faint" style={{ fontSize: 13 }}>Couldn&apos;t load the module list.</p>
              ) : (
                groups.map(([group, mods]) => (
                  <div key={group} style={{ marginBottom: 10 }}>
                    <div className="sa-muted" style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>{group}</div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 6 }}>
                      {mods.map((m) => {
                        const parentOff = !!m.parent && !form.modules.includes(m.parent);
                        return (
                          <label key={m.key} title={m.description} className="sa-muted"
                            style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, opacity: parentOff ? 0.5 : 1 }}>
                            <input type="checkbox" style={{ accentColor: 'var(--sa-accent)' }}
                              disabled={parentOff}
                              checked={form.modules.includes(m.key) && !parentOff}
                              onChange={() => toggleModule(m.key)} />
                            {m.label}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div style={{ paddingTop: 12, borderTop: '1px solid var(--sa-border)' }}>
              <p className="sa-faint" style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>Public pricing card</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <Chk label="Show on the pricing page (apps.codentra.pk and codentra.pk)" checked={form.is_public} onChange={(c) => setForm({ ...form, is_public: c })} />
                <Chk label="Highlight as “Most picked”" checked={form.is_highlighted} onChange={(c) => setForm({ ...form, is_highlighted: c })} />
                <Inp label="Tagline (short subtitle)" value={form.tagline} onChange={(v) => setForm({ ...form, tagline: v })} />
                <div>
                  <label className="sa-muted" htmlFor="plan-features" style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>
                    Extra bullet lines (one per line — limits and included modules are listed automatically)
                  </label>
                  <textarea
                    id="plan-features"
                    className="sa-input"
                    value={form.features}
                    onChange={(e) => setForm({ ...form, features: e.target.value })}
                    rows={3}
                    placeholder={'Priority support\nOnboarding call'}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                  <Inp label="Button label (default “Choose plan”)" value={form.cta_label} onChange={(v) => setForm({ ...form, cta_label: v })} />
                  <NumInp label="Display order" value={form.display_order} min={-1000} onChange={(v) => setForm({ ...form, display_order: v })} />
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Inp({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="sa-muted" style={{ display: 'block', fontSize: 13 }}>
      <span style={{ display: 'block', marginBottom: 4 }}>{label}</span>
      <input className="sa-input" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

function NumInp({ label, value, onChange, step, min = 0 }: { label: string; value: number; onChange: (v: number) => void; step?: string; min?: number }) {
  return (
    <label className="sa-muted" style={{ display: 'block', fontSize: 13 }}>
      <span style={{ display: 'block', marginBottom: 4 }}>{label}</span>
      <input className="sa-input" type="number" min={min} step={step ?? '1'} value={Number.isNaN(value) ? '' : value}
        onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))} />
    </label>
  );
}

function Chk({ label, checked, onChange }: { label: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }} className="sa-muted">
      <input type="checkbox" style={{ accentColor: 'var(--sa-accent)' }} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
