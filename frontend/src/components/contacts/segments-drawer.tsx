'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Copy, Megaphone, Pencil, Plus, RefreshCw, Settings2, Sparkles, Trash2, Users } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useToast } from '@/components/toast';
import { ConfirmDialog, Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { SkeletonRows } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { ContactStatus, Segment, SegmentFilter } from '@/lib/crm-types';
import { TagEditor } from './tag-editor';
import { Switch } from '@/components/ui/switch';
import { SegmentPurchaseFields, purchaseSummary } from './segment-purchase-fields';
import type { SmartSettings, ThresholdKey } from '@/lib/segments';

const THRESHOLD_FIELDS: Array<{ key: ThresholdKey; label: string; suffix: string }> = [
  { key: 'vipLtv', label: 'VIP: net spent at least', suffix: '' },
  { key: 'atRiskDays', label: 'At risk after no order for', suffix: 'days' },
  { key: 'lostDays', label: 'Lost after no order for', suffix: 'days' },
  { key: 'newDays', label: 'New customer: first order within', suffix: 'days' },
  { key: 'highReturnRate', label: 'High returns: return rate at least', suffix: '%' },
];

const inputCls =
  'w-full h-9 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink focus:border-brand-500 focus:outline-none';

function summary(f: SegmentFilter): string {
  const parts: string[] = [];
  if (f.status) parts.push(f.status);
  if (f.tags?.length) parts.push(`${f.tagMode === 'any' ? 'any of' : 'tags'}: ${f.tags.join(', ')}`);
  if (f.excludeTags?.length) parts.push(`not: ${f.excludeTags.join(', ')}`);
  if (f.city) parts.push(`city: ${f.city}`);
  if (f.hasEmail === true) parts.push('has email');
  if (f.hasEmail === false) parts.push('no email');
  if (f.optedOut === false) parts.push('subscribed');
  if (f.optedOut === true) parts.push('opted out');
  if (f.lastMessageAfter) parts.push(`active after ${f.lastMessageAfter.slice(0, 10)}`);
  if (f.lastMessageBefore) parts.push(`active before ${f.lastMessageBefore.slice(0, 10)}`);
  parts.push(...purchaseSummary(f));
  return parts.join(' · ') || 'All contacts';
}

/**
 * Segment manager (Contacts 360): list with live member counts, create/edit
 * with tag suggestions and include/exclude tags, delete behind a confirm, and
 * a "Use in broadcast" deep link. Built on the shared `Modal` (dialog a11y).
 * Editing is owner/admin (`canManage`); everyone can view + use.
 */
export function SegmentsDrawer({
  open,
  onClose,
  onChanged,
  canManage = true,
  tagSuggestions = [],
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  canManage?: boolean;
  tagSuggestions?: string[];
  /** Filter the contacts list by this segment. */
  onApply?: (segmentId: number) => void;
}) {
  const toast = useToast();
  const [segments, setSegments] = useState<Segment[]>([]);
  const [counts, setCounts] = useState<Record<number, { total: number; sendable: number }>>({});
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<Segment | 'new' | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<SmartSettings | null>(null);
  const [ovDraft, setOvDraft] = useState<Record<string, string>>({});
  const [autoTag, setAutoTag] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [confirmDel, setConfirmDel] = useState<Segment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState('');
  const [f, setF] = useState<SegmentFilter>({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch<Segment[]>('/contacts/segments');
      setSegments(list);
      apiFetch<SmartSettings>('/contacts/segments/settings')
        .then((st) => {
          setSettings(st);
          setOvDraft(Object.fromEntries(Object.entries(st.overrides).map(([k, v]) => [k, String(v)])));
        })
        .catch(() => undefined);
      // Counts load per segment (custom only — smart ones carry last_count).
      list.filter((s) => s.kind !== 'system').forEach((s) => {
        apiFetch<{ total: number; sendable: number }>(`/contacts/segments/${s.id}/count`)
          .then((c) => setCounts((cur) => ({ ...cur, [s.id]: c })))
          .catch(() => undefined);
      });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not load segments');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    if (open) {
      setEditing(null);
      setShowSettings(false);
      void load();
    }
  }, [open, load]);

  const startEdit = (s: Segment | 'new') => {
    setEditing(s);
    setFormError('');
    setName(s === 'new' ? '' : s.name);
    setF(s === 'new' ? { status: 'active', optedOut: false } : { ...s.filter });
    setAutoTag(s === 'new' ? false : !!s.auto_tag);
  };

  /** Smart segments can't be edited — copy one into your own segment instead. */
  const copySegment = (s: Segment) => {
    setEditing('new');
    setFormError('');
    setName(`${s.name} (copy)`.slice(0, 128));
    setF({ ...s.filter });
    setAutoTag(false);
  };

  const patchSegment = async (s: Segment, body: Record<string, unknown>) => {
    setSegments((cur) => cur.map((x) => (x.id === s.id ? { ...x, ...(body.enabled !== undefined ? { enabled: !!body.enabled } : {}), ...(body.autoTag !== undefined ? { auto_tag: !!body.autoTag } : {}) } : x)));
    try {
      await apiFetch(`/contacts/segments/${s.id}`, { method: 'PATCH', body });
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not update the segment');
      void load();
    }
  };

  const saveSettings = async (body: Record<string, unknown>) => {
    try {
      const st = await apiFetch<SmartSettings>('/contacts/segments/settings', { method: 'PATCH', body });
      setSettings(st);
      toast.success('Saved — segments will refresh in a minute');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    }
  };

  const refreshNow = async () => {
    try {
      await apiFetch('/contacts/segments/refresh', { method: 'POST' });
      toast.info('Refreshing smart segments — counts update in a minute or two');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not refresh');
    }
  };

  const smart = segments.filter((s) => s.kind === 'system' && !s.stale);
  const oldSmart = segments.filter((s) => s.kind === 'system' && s.stale);
  const mine = segments.filter((s) => s.kind !== 'system');

  const save = async () => {
    if (!name.trim()) return setFormError('Give the segment a name');
    if (f.lastMessageAfter && f.lastMessageBefore && f.lastMessageAfter > f.lastMessageBefore) {
      return setFormError('"Active after" must be before "Active before"');
    }
    setFormError('');
    setSaving(true);
    // Drop empty values so the stored filter stays clean.
    const filter = Object.fromEntries(
      Object.entries(f).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)),
    );
    try {
      if (editing === 'new') {
        await apiFetch('/contacts/segments', { method: 'POST', body: { name: name.trim(), filter, autoTag } });
        toast.success('Segment created');
      } else if (editing) {
        await apiFetch(`/contacts/segments/${editing.id}`, {
          method: 'PATCH',
          body: { name: name.trim(), filter, autoTag },
        });
        toast.success('Segment saved');
      }
      setEditing(null);
      await load();
      onChanged();
    } catch (e) {
      setFormError(e instanceof ApiError ? e.userMessage : 'Could not save the segment');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!confirmDel) return;
    setDeleting(true);
    try {
      await apiFetch(`/contacts/segments/${confirmDel.id}`, { method: 'DELETE' });
      toast.success('Segment deleted');
      setConfirmDel(null);
      await load();
      onChanged();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not delete');
    } finally {
      setDeleting(false);
    }
  };

  const set = (patch: Partial<SegmentFilter>) => setF((cur) => ({ ...cur, ...patch }));
  const triState = (v: boolean | undefined) => (v === true ? 'yes' : v === false ? 'no' : '');
  const fromTri = (v: string) => (v === 'yes' ? true : v === 'no' ? false : undefined);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={
          editing
            ? editing === 'new'
              ? 'New segment'
              : `Edit “${editing.name}”`
            : showSettings
              ? 'Smart segment settings'
              : 'Segments'
        }
        size="lg"
        footer={
          editing ? (
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
                Back
              </Button>
              <Button onClick={save} loading={saving}>
                Save segment
              </Button>
            </div>
          ) : undefined
        }
      >
        {!editing && showSettings && settings && (
          <div className="space-y-4" data-nkx-segform="">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-sm font-semibold text-ink">Smart segments</p>
                <p className="text-xs text-muted">CodesApp builds and updates customer groups from your orders.</p>
              </div>
              <Switch label="Smart segments on" checked={settings.enabled} onChange={(v) => void saveSettings({ enabled: v })} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-sm font-semibold text-ink">Tag contacts</p>
                <p className="text-xs text-muted">Adds a violet tag (e.g. “VIP customers”) to each member, so agents see it in the chat.</p>
              </div>
              <Switch label="Tag contacts" checked={settings.autoTags} onChange={(v) => void saveSettings({ autoTags: v })} />
            </div>
            <div className="rounded-xl border border-line p-3 space-y-3">
              <div>
                <p className="text-sm font-semibold text-ink">Rules</p>
                <p className="text-xs text-muted">
                  Left blank = worked out from your own customers
                  {settings.computed ? ` (${settings.computed.buyers.toLocaleString()} buyers)` : ''}. Type a number to set your own.
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {THRESHOLD_FIELDS.map((t) => (
                  <div key={t.key}>
                    <label htmlFor={`thr-${t.key}`} className="block text-xs font-semibold text-ink mb-1">
                      {t.label}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id={`thr-${t.key}`}
                        type="number"
                        min={0}
                        value={ovDraft[t.key] ?? ''}
                        placeholder={
                          settings.computed?.[t.key] != null ? `Auto: ${Number(settings.computed[t.key]).toLocaleString()}` : 'Auto'
                        }
                        onChange={(e) => setOvDraft((d) => ({ ...d, [t.key]: e.target.value }))}
                        className={inputCls}
                      />
                      {t.suffix && <span className="text-xs text-muted">{t.suffix}</span>}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setOvDraft({})}>
                  All automatic
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    void saveSettings({
                      overrides: Object.fromEntries(
                        THRESHOLD_FIELDS.map((t) => [t.key, ovDraft[t.key] ? Number(ovDraft[t.key]) : null]),
                      ),
                    })
                  }
                >
                  Save rules
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <Button size="sm" variant="ghost" onClick={() => setShowSettings(false)}>
                Back
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void refreshNow()}>
                <RefreshCw size={14} /> Refresh now
              </Button>
            </div>
          </div>
        )}

        {!editing && !showSettings && (
          <div className="space-y-5">
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles size={15} className="text-violet-600" />
                  <h3 className="text-sm font-semibold text-ink">Smart segments</h3>
                  <span className="text-xs text-muted">update themselves from your orders</span>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    aria-label="Smart segment settings"
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-sunken"
                  >
                    <Settings2 size={15} />
                  </button>
                )}
              </div>
              {loading && !segments.length ? (
                <SkeletonRows rows={3} />
              ) : settings && !settings.enabled ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">Smart segments are off.</p>
              ) : smart.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-muted">
                  Building your smart segments from your orders — check back in a few minutes.
                </p>
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-violet-200 dark:border-violet-900" data-nkx-segs="smart">
                  {smart.map((s) => (
                    <li key={s.id} className={cn('flex flex-wrap items-center gap-3 px-4 py-3', s.enabled === false && 'opacity-60')}>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-ink truncate">{s.name}</span>
                          {s.last_count != null && <Badge tone="neutral">{s.last_count.toLocaleString()} contacts</Badge>}
                        </div>
                        <p className="text-xs text-muted">{s.description ?? summary(s.filter)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        {onApply && s.enabled !== false && (
                          <Button size="sm" variant="secondary" onClick={() => onApply(s.id)}>
                            Show contacts
                          </Button>
                        )}
                        {s.enabled !== false && (
                          <Link
                            href={`/broadcasts/new?segment=${s.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-ink hover:bg-sunken"
                          >
                            <Megaphone size={13} /> Broadcast
                          </Link>
                        )}
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => copySegment(s)}
                              aria-label={`Copy ${s.name} into your own segment`}
                              title="Copy into your own segment to change the rules"
                              className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-sunken"
                            >
                              <Copy size={14} />
                            </button>
                            <label className="flex items-center gap-1 text-xs text-muted" title="Tag members with this segment">
                              Tag
                              <Switch size="sm" label={`Tag members of ${s.name}`} checked={!!s.auto_tag} onChange={(v) => void patchSegment(s, { autoTag: v })} />
                            </label>
                            <Switch size="sm" label={`${s.name} on`} checked={s.enabled !== false} onChange={(v) => void patchSegment(s, { enabled: v })} />
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {oldSmart.length > 0 && (
                <button type="button" onClick={() => setShowOld((v) => !v)} className="text-xs text-muted hover:text-ink">
                  {showOld ? 'Hide' : 'Show'} {oldSmart.length} older smart segment{oldSmart.length > 1 ? 's' : ''}
                </button>
              )}
              {showOld && (
                <ul className="divide-y divide-line rounded-xl border border-line text-sm text-muted">
                  {oldSmart.map((s) => (
                    <li key={s.id} className="px-4 py-2">
                      {s.name} — no longer a top product; kept for past broadcasts.
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">My segments</h3>
                {canManage && (
                  <Button size="sm" onClick={() => startEdit('new')}>
                    <Plus size={14} /> New segment
                  </Button>
                )}
              </div>
              {loading && !segments.length ? (
                <SkeletonRows rows={2} />
              ) : mine.length === 0 ? (
                <EmptyState
                  compact
                  icon={Users}
                  title="No segments of your own yet"
                  description="Group contacts by tag, city, orders, spend or products — e.g. “bought Oud, spent 10,000+, no order in 60 days”."
                />
              ) : (
                <ul className="divide-y divide-line rounded-xl border border-line" data-nkx-segs="">
                  {mine.map((s) => {
                    const c = counts[s.id];
                    return (
                      <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-ink truncate">{s.name}</span>
                            {c && (
                              <Badge tone="neutral" title={`${c.sendable.toLocaleString()} can receive broadcasts`}>
                                {c.total.toLocaleString()} contacts
                              </Badge>
                            )}
                            {s.auto_tag && <Badge tone="neutral">tags members</Badge>}
                          </div>
                          <p className="text-xs text-muted truncate">{summary(s.filter)}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          {onApply && (
                            <Button size="sm" variant="secondary" onClick={() => onApply(s.id)}>
                              Show contacts
                            </Button>
                          )}
                          <Link
                            href={`/broadcasts/new?segment=${s.id}`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-ink hover:bg-sunken"
                          >
                            <Megaphone size={13} /> Broadcast
                          </Link>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => startEdit(s)}
                                aria-label={`Edit segment ${s.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted hover:text-ink hover:bg-sunken"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDel(s)}
                                aria-label={`Delete segment ${s.name}`}
                                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-muted hover:text-red-600 hover:bg-sunken"
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {editing && (
          <div className="space-y-4" data-nkx-segform="">
            {formError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div>
              <label htmlFor="seg-name" className="block text-xs font-semibold text-ink mb-1">
                Name
              </label>
              <input id="seg-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={128} className={inputCls} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="seg-status" className="block text-xs font-semibold text-ink mb-1">
                  Status
                </label>
                <select
                  id="seg-status"
                  value={f.status ?? ''}
                  onChange={(e) => set({ status: (e.target.value || undefined) as ContactStatus | undefined })}
                  className={inputCls}
                >
                  <option value="">Any status</option>
                  <option value="active">Active</option>
                  <option value="blocked">Blocked</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div>
                <label htmlFor="seg-city" className="block text-xs font-semibold text-ink mb-1">
                  City
                </label>
                <input
                  id="seg-city"
                  value={f.city ?? ''}
                  onChange={(e) => set({ city: e.target.value || undefined })}
                  placeholder="Any city"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-ink">Has tags</span>
                <div className="inline-flex rounded-lg border border-line overflow-hidden text-xs" role="group" aria-label="Tag match">
                  {(['all', 'any'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={(f.tagMode ?? 'all') === m}
                      onClick={() => set({ tagMode: m })}
                      className={cn(
                        'px-2.5 py-1 font-semibold',
                        (f.tagMode ?? 'all') === m ? 'bg-ink text-surface' : 'text-muted hover:bg-sunken',
                      )}
                    >
                      {m === 'all' ? 'All of' : 'Any of'}
                    </button>
                  ))}
                </div>
              </div>
              <TagEditor tags={f.tags ?? []} onChange={(t) => set({ tags: t })} suggestions={tagSuggestions} label="Add required tag" />
            </div>
            <div>
              <span className="block text-xs font-semibold text-ink mb-1">Doesn’t have tags</span>
              <TagEditor
                tags={f.excludeTags ?? []}
                onChange={(t) => set({ excludeTags: t })}
                suggestions={tagSuggestions}
                label="Add excluded tag"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="seg-after" className="block text-xs font-semibold text-ink mb-1">
                  Last message on or after
                </label>
                <input
                  id="seg-after"
                  type="date"
                  value={f.lastMessageAfter?.slice(0, 10) ?? ''}
                  onChange={(e) => set({ lastMessageAfter: e.target.value || undefined })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="seg-before" className="block text-xs font-semibold text-ink mb-1">
                  Last message on or before
                </label>
                <input
                  id="seg-before"
                  type="date"
                  value={f.lastMessageBefore?.slice(0, 10) ?? ''}
                  onChange={(e) => set({ lastMessageBefore: e.target.value || undefined })}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="seg-email" className="block text-xs font-semibold text-ink mb-1">
                  Email
                </label>
                <select
                  id="seg-email"
                  value={triState(f.hasEmail)}
                  onChange={(e) => set({ hasEmail: fromTri(e.target.value) })}
                  className={inputCls}
                >
                  <option value="">Any</option>
                  <option value="yes">Has email</option>
                  <option value="no">No email</option>
                </select>
              </div>
              <div>
                <label htmlFor="seg-consent" className="block text-xs font-semibold text-ink mb-1">
                  Marketing consent
                </label>
                <select
                  id="seg-consent"
                  value={triState(f.optedOut === undefined ? undefined : !f.optedOut)}
                  onChange={(e) => {
                    const v = fromTri(e.target.value);
                    set({ optedOut: v === undefined ? undefined : !v });
                  }}
                  className={inputCls}
                >
                  <option value="">Any</option>
                  <option value="yes">Subscribed</option>
                  <option value="no">Opted out</option>
                </select>
              </div>
            </div>
            <SegmentPurchaseFields f={f} set={set} />
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-sm font-semibold text-ink">Tag members</p>
                <p className="text-xs text-muted">Adds “{name.trim() || 'this segment'}” as a violet tag on every member, updated daily.</p>
              </div>
              <Switch label="Tag members" checked={autoTag} onChange={setAutoTag} />
            </div>
            <p className="text-xs text-muted">
              Broadcasts always skip blocked and opted-out contacts, whatever the segment says.
            </p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={!!confirmDel}
        title="Delete segment?"
        message={`“${confirmDel?.name ?? ''}” will be removed. Contacts are not affected. Scheduled broadcasts that use it will have no audience.`}
        confirmLabel="Delete"
        danger
        busy={deleting}
        onConfirm={remove}
        onCancel={() => setConfirmDel(null)}
      />
    </>
  );
}
