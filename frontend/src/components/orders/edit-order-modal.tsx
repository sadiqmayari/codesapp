'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Tag, X } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { Modal, ConfirmDialog } from '@/components/ui/modal';
import { CityAutocomplete } from '@/components/ui/city-autocomplete';
import { useToast } from '@/components/toast';
import { cn } from '@/lib/utils';
import { updateOrderAddress } from '@/lib/couriers';
import { setOrderTags, updateOrderNote } from '@/lib/orders';
import { COUNTRIES } from '@/lib/countries';
import { isWooGid, platformOf } from '@/lib/platform';
import { useItemEdit } from './edit/use-item-edit';
import { ItemsTab, fmtNum } from './edit/items-tab';

/**
 * "Edit order": items, customer & address, note & tags. ONE Save for all tabs,
 * with the new total and the list of changes always in view. Also opened by the
 * Orders board with items only (edit-items-modal).
 */

type Tab = 'items' | 'addr' | 'note';

export interface EditOrderInitial {
  name: string | null;
  phone: string | null;
  email: string | null;
  address1: string | null;
  address2: string | null;
  city: string | null;
  countryCode: string | null;
  note: string | null;
}
type Form = Record<keyof EditOrderInitial, string>;
const formOf = (i?: EditOrderInitial): Form => ({
  name: i?.name ?? '',
  phone: i?.phone ?? '',
  email: i?.email ?? '',
  address1: i?.address1 ?? '',
  address2: i?.address2 ?? '',
  city: i?.city ?? '',
  countryCode: (i?.countryCode ?? 'PK').toUpperCase().slice(0, 2) || 'PK',
  note: i?.note ?? '',
});
const LABELS: Record<keyof Form, string> = {
  name: 'Customer name',
  phone: 'Phone',
  email: 'Email',
  address1: 'Address',
  address2: 'Address line 2',
  city: 'City',
  countryCode: 'Country',
  note: 'Note',
};
const ADDRESS: Array<keyof Form> = ['name', 'phone', 'email', 'address1', 'address2', 'city', 'countryCode'];
const inputCls = 'min-h-[44px] w-full rounded-lg border bg-surface px-3 py-2 text-base text-ink outline-none focus:border-brand-600 disabled:opacity-60';

export function EditOrderModal({
  orderGid,
  orderName,
  currency = 'Rs',
  canEditItems,
  canEditAddress,
  lockedReason = null,
  prepaid = false,
  initial,
  tags,
  itemsOnly = false,
  onClose,
  onSaved,
}: {
  orderGid: string;
  orderName: string | null;
  currency?: string;
  canEditItems: boolean;
  canEditAddress: boolean;
  /** Set when a courier already holds the order — items + address are read-only. */
  lockedReason?: string | null;
  /** Order already paid (outstanding 0) — item edits create a balance/refund. */
  prepaid?: boolean;
  initial?: EditOrderInitial;
  /** Current Shopify tags from the live fetch; undefined = live not available. */
  tags?: string[];
  itemsOnly?: boolean;
  onClose: () => void;
  /** addressChanged lets the drawer clear an address_issue flag after a fix. */
  onSaved: (opts?: { addressChanged?: boolean }) => void;
}) {
  const platform = platformOf(orderGid);
  const woo = isWooGid(orderGid); // Woo orders have no tags
  const toast = useToast();
  const itemsOn = canEditItems && !lockedReason;
  const edit = useItemEdit(orderGid, itemsOn);
  const cur = edit.order?.currency || currency;

  // Booked → items/address locked; open on Note & tags (still editable).
  const [tab, setTab] = useState<Tab>(lockedReason ? 'note' : canEditItems ? 'items' : canEditAddress ? 'addr' : 'note');
  const [showList, setShowList] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  const saved = useMemo(() => formOf(initial), [initial]);
  const [form, setForm] = useState<Form>(saved);
  const set = (k: keyof Form) => (v: string) => setForm((p) => ({ ...p, [k]: v }));
  const changed = (k: keyof Form) => form[k].trim() !== saved[k].trim();
  const addrDirty = !lockedReason && canEditAddress && ADDRESS.some(changed);
  const noteDirty = !itemsOnly && changed('note');

  const initialTags = useMemo(() => (Array.isArray(tags) ? tags.filter(Boolean) : []), [tags]);
  const [tagList, setTagList] = useState<string[]>(initialTags);
  const [tagDraft, setTagDraft] = useState('');
  // Live tags can arrive after the form opened.
  useEffect(() => setTagList(initialTags), [initialTags]);
  const tagAdds = tags === undefined ? [] : tagList.filter((t) => !initialTags.includes(t));
  const tagRemoves = tags === undefined ? [] : initialTags.filter((t) => !tagList.includes(t));
  const tagsDirty = tagAdds.length + tagRemoves.length > 0;
  const addTag = () => {
    const t = tagDraft.trim();
    if (t && !tagList.some((x) => x.toLowerCase() === t.toLowerCase())) setTagList((p) => [...p, t]);
    setTagDraft('');
  };

  /* ── what will change ── */
  const list: Array<{ text: string; tab: Tab; undo: () => void }> = [
    ...(itemsOn
      ? edit.describe((n) => `${cur} ${fmtNum(n)}`).map((x) => ({
          text: x.text,
          tab: 'items' as Tab,
          undo: () => {
            if (x.undo.card) edit.restore(x.undo.card);
            if (x.undo.orderDisc) edit.setOrderDisc({ value: '', type: 'percentage' });
            if (x.undo.shipping) edit.setShipping(null);
          },
        }))
      : []),
    ...(addrDirty ? ADDRESS.filter(changed) : []).map((k) => ({
      text: `${LABELS[k]} changed`,
      tab: 'addr' as Tab,
      undo: () => set(k)(saved[k]),
    })),
    ...(noteDirty ? [{ text: 'Note changed', tab: 'note' as Tab, undo: () => set('note')(saved.note) }] : []),
    ...(tagsDirty ? [{ text: 'Tags changed', tab: 'note' as Tab, undo: () => setTagList(initialTags) }] : []),
  ];
  const itemsDirty = itemsOn && edit.dirty;
  const dirty = itemsDirty || addrDirty || noteDirty || tagsDirty;

  const problems = itemsOn ? Object.keys(edit.problems).length + edit.general.length : 0;
  const addressGap = addrDirty && (!form.address1.trim() || !form.city.trim());
  const blocked = itemsDirty && edit.empty
    ? 'An order needs at least one item. To stop it, cancel the order.'
    : problems > 0
      ? `${problems} ${problems > 1 ? 'things need' : 'thing needs'} fixing (marked red)`
      : addressGap
        ? 'Address and city are required'
        : null;
  const waiting = itemsDirty && edit.checking;

  const goToProblem = () => {
    setTab(addressGap && !problems ? 'addr' : 'items');
    setTimeout(
      () => wrap.current?.querySelector('[data-edit-card="problem"],[role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
      30,
    );
  };

  /* ── one Save ── */
  const save = async () => {
    setSaving(true);
    let step = 'items';
    let any = false;
    try {
      if (itemsDirty) {
        await edit.save();
        any = true;
      }
      if (addrDirty) {
        step = 'address';
        await updateOrderAddress({
          orderGid,
          name: form.name.trim() || undefined,
          phone: form.phone.trim() || undefined,
          email: form.email.trim() || undefined,
          address1: form.address1.trim(),
          // '' clears line 2 in the store (undefined would leave the old one).
          address2: form.address2.trim(),
          city: form.city.trim(),
          countryCode: form.countryCode,
        });
        any = true;
      }
      step = 'note and tags';
      if (noteDirty) await updateOrderNote(orderGid, form.note);
      if (tagsDirty) await setOrderTags(orderGid, tagAdds, tagRemoves);
      toast.success(`${orderName ?? 'Order'} saved`);
      onSaved({ addressChanged: addrDirty });
      onClose();
    } catch (e) {
      const why = e instanceof ApiError ? e.userMessage : 'Please try again.';
      toast.error(any ? `The ${step} did not save. What came before it did. ${why}` : why);
      if (any) {
        // Fresh start from the store: a second Save must never add items twice.
        onSaved({ addressChanged: addrDirty && step === 'note and tags' });
        if (itemsDirty) void edit.load();
      }
    } finally {
      setSaving(false);
    }
  };

  const requestClose = () => {
    if (saving || confirmDiscard) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  /* ── footer ── */
  const m = edit.money;
  const showMoney = itemsOn && !edit.loading && !edit.loadError && edit.canEdit;
  const collecting = (m.collect ?? 0) > 0 || (m.collectNow ?? 0) > 0;
  const before = collecting ? m.collectNow ?? 0 : m.totalNow;
  const after = collecting ? m.collect ?? 0 : m.total;
  const footer = (
    <div className="w-full">
      {showList && list.length > 0 && (
        <ul className="mb-2 max-h-44 overflow-y-auto border-b border-line pb-1">
          {list.map((x, i) => (
            <li key={`${x.text}-${i}`} className="flex items-center gap-3 text-sm text-ink">
              <span className="min-w-0 flex-1 break-words">{x.text}</span>
              <button type="button" onClick={x.undo} className="min-h-[40px] px-1 font-semibold text-muted underline underline-offset-4">
                Undo
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="min-w-0 flex-1">
          {showMoney && (
            <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              {Math.abs(after - before) > 0.009 && <s className="nf-code text-base text-muted">{fmtNum(before)}</s>}
              <b className="nf-code text-2xl leading-none text-ink">
                {cur} {fmtNum(after)}
              </b>
              <span className="text-sm text-muted">{collecting ? 'to collect' : 'order total'}</span>
            </p>
          )}
          <div className="mt-0.5 min-h-[20px] text-sm text-muted" aria-live="polite">
            {blocked ? (
              <button type="button" onClick={goToProblem} className="text-left font-semibold text-red-700 underline underline-offset-4">
                {blocked}
              </button>
            ) : waiting ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 size={13} className="animate-spin" /> Checking with {platform}…
              </span>
            ) : list.length > 0 ? (
              <>
                <button type="button" onClick={() => setShowList(!showList)} aria-expanded={showList} className="font-semibold text-brand-700 underline underline-offset-4">
                  {list.length} {list.length > 1 ? 'changes' : 'change'}, {showList ? 'hide list' : 'see list'}
                </button>
                {itemsDirty && edit.offline && ` · estimate, ${platform} checks again when you save`}
              </>
            ) : (
              'No changes yet'
            )}
          </div>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={requestClose} className="hidden h-11 rounded-lg border border-line bg-surface px-4 text-sm font-semibold text-ink hover:bg-sunken sm:block">
            Close
          </button>
          <button
            type="button"
            data-ui="btn"
            data-variant="primary"
            onClick={() => void save()}
            disabled={saving || !dirty || waiting || !!blocked}
            className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50 sm:h-11 sm:flex-none"
          >
            {saving && <Loader2 size={15} className="animate-spin" />}
            Save changes
          </button>
        </div>
      </div>
    </div>
  );

  const tabs: Array<{ id: Tab; short: string; long: string }> = [
    ...(canEditItems ? [{ id: 'items' as Tab, short: 'Items', long: 'Items' }] : []),
    ...(canEditAddress ? [{ id: 'addr' as Tab, short: 'Address', long: 'Customer & address' }] : []),
    ...(itemsOnly ? [] : [{ id: 'note' as Tab, short: 'Note', long: woo ? 'Note' : 'Note & tags' }]),
  ];
  const cls = (k: keyof Form) => cn(inputCls, changed(k) ? 'border-amber-500' : 'border-line');

  return (
    <Modal open onClose={requestClose} title={`Edit order ${orderName ?? ''}`.trim()} size="lg" footer={footer}>
      <div ref={wrap}>
        {tabs.length > 1 && (
          <div role="tablist" className="sticky -top-4 z-30 -mx-5 -mt-4 mb-3 flex gap-1 border-b border-line bg-surface px-5 pt-1">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  'min-h-[44px] flex-1 whitespace-nowrap border-b-[3px] px-2 text-sm font-semibold sm:flex-none sm:px-3',
                  tab === t.id ? 'border-brand-600 text-ink' : 'border-transparent text-muted hover:text-ink',
                )}
              >
                <span className="sm:hidden">{t.short}</span>
                <span className="hidden sm:inline">{t.long}</span>
                {list.some((x) => x.tab === t.id) && (
                  <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-amber-500 align-[2px]" title="Not saved yet" />
                )}
              </button>
            ))}
          </div>
        )}

        {lockedReason && tab !== 'note' && (
          <p className="mb-3 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">{lockedReason}</p>
        )}

        {/* Kept mounted so switching tabs keeps what is open. */}
        {itemsOn && (
          <div className={tab === 'items' ? undefined : 'hidden'}>
            <ItemsTab edit={edit} currency={cur} prepaid={prepaid} />
          </div>
        )}

        {tab === 'addr' && !lockedReason && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer name" wide>
              <input value={form.name} onChange={(e) => set('name')(e.target.value)} className={cls('name')} />
            </Field>
            <Field label="Phone">
              <input value={form.phone} onChange={(e) => set('phone')(e.target.value)} placeholder="+92…" inputMode="tel" className={cls('phone')} />
            </Field>
            <Field label="Email">
              <input value={form.email} onChange={(e) => set('email')(e.target.value)} type="email" className={cls('email')} />
            </Field>
            <Field label="Address" wide>
              <textarea value={form.address1} onChange={(e) => set('address1')(e.target.value)} rows={2} className={cls('address1')} />
            </Field>
            <Field label="Address line 2 (area, landmark)" wide>
              <input value={form.address2} onChange={(e) => set('address2')(e.target.value)} className={cls('address2')} />
            </Field>
            <Field label="City">
              <CityAutocomplete value={form.city} onChange={set('city')} inputClassName="text-base" />
            </Field>
            <Field label="Country">
              <select value={form.countryCode} onChange={(e) => set('countryCode')(e.target.value)} className={cls('countryCode')}>
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}

        {tab === 'note' && (
          <div className="space-y-4">
            <Field label="Note for your team (the customer never sees it)">
              <textarea value={form.note} onChange={(e) => set('note')(e.target.value)} rows={3} className={cls('note')} />
            </Field>
            {!woo && (
              <div>
                <p className="mb-1.5 text-sm font-semibold text-ink">{platform} tags</p>
                {tags === undefined ? (
                  <p className="text-sm text-muted">Tags are still loading from {platform}. Close the form and open it again in a moment.</p>
                ) : (
                  <>
                    <div className="flex flex-wrap gap-2">
                      {tagList.length === 0 && <span className="text-sm text-muted">No tags yet.</span>}
                      {tagList.map((t) => (
                        <span key={t} className="inline-flex items-center gap-1 rounded-lg bg-sunken pl-2.5 text-sm font-semibold text-ink">
                          <Tag size={12} className="text-muted" /> {t}
                          <button type="button" onClick={() => setTagList((p) => p.filter((x) => x !== t))} className="grid h-9 w-8 place-items-center" aria-label={`Remove tag ${t}`}>
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="mt-2 flex gap-2">
                      <input
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTag();
                          }
                        }}
                        placeholder="Add a tag"
                        aria-label="Add a tag"
                        className={cn(inputCls, 'flex-1 border-line')}
                      />
                      <button type="button" onClick={addTag} disabled={!tagDraft.trim()} className="h-11 rounded-lg border border-line px-4 text-sm font-semibold text-ink hover:bg-sunken disabled:opacity-50">
                        Add
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {confirmDiscard && (
        <ConfirmDialog
          open
          danger
          title="You have unsaved changes"
          message={list.map((x) => x.text).join(' · ')}
          confirmLabel="Discard changes"
          cancelLabel="Keep editing"
          onConfirm={() => {
            setConfirmDiscard(false);
            onClose();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      )}
    </Modal>
  );
}

function Field({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <span className="mb-1 block text-sm font-semibold text-ink">{label}</span>
      {children}
    </div>
  );
}
