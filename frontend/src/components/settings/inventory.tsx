'use client';

import { useEffect, useState } from 'react';
import { MapPin, Plus } from 'lucide-react';
import { useToast } from '@/components/toast';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import {
  createLocation,
  getInventorySettings,
  getLocations,
  saveInventorySettings,
  updateLocation,
  updateLocationLink,
  type InventoryLocation,
  type InventorySettings,
} from '@/lib/inventory';
import { Rows, SettingRow, SettingsCard, SettingsPage, SettingsSkeleton } from './shared';
import { SkuPushModal } from '@/components/inventory/sku-push-modal';
import { useDesign } from '@/lib/design';
import { StockSettingsNew } from '@/components/new/settings/stock-settings-new';

const inputCls =
  'h-10 rounded-lg border border-line bg-surface px-3 text-sm text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20';

/** Settings → Inventory: locations (and how each store maps onto them) + stock rules. */
export function InventorySection() {
  const toast = useToast();
  const [locs, setLocs] = useState<InventoryLocation[] | null>(null);
  const [s, setS] = useState<InventorySettings | null>(null);
  const [newName, setNewName] = useState('');
  const [skuAll, setSkuAll] = useState(false);
  const isNew = useDesign() === 'new';

  useEffect(() => {
    getLocations().then(setLocs).catch(() => setLocs([]));
    getInventorySettings().then(setS).catch(() => undefined);
  }, []);

  const save = async (patch: Partial<InventorySettings>) => {
    if (!s) return;
    const prev = s;
    setS({ ...s, ...patch });
    try {
      setS(await saveInventorySettings(patch));
    } catch (e) {
      setS(prev);
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    }
  };

  const wrap = async (p: Promise<InventoryLocation[]>, ok?: string) => {
    try {
      setLocs(await p);
      if (ok) toast.success(ok);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.userMessage : 'Could not save');
    }
  };

  if (!locs || !s) return <SettingsSkeleton cards={2} />;

  if (isNew)
    return (
      <SettingsPage title="Stock settings" description="Where your stock is kept, how stores share it, and the rules for selling and ordering again. Every change is saved as you make it.">
        <StockSettingsNew
          locs={locs}
          s={s}
          save={(patch) => void save(patch)}
          renameLoc={(id, name) => void wrap(updateLocation(id, { name }))}
          makeDefault={(id) => void wrap(updateLocation(id, { isDefault: true }), 'Default location changed')}
          setActive={(l, on) => void wrap(updateLocation(l.id, { isActive: on }))}
          moveLink={(linkId, locationId) => void wrap(updateLocationLink(linkId, { locationId }), 'Mapping saved — re-reading the store')}
          syncLink={(linkId, on) => void wrap(updateLocationLink(linkId, { syncEnabled: on }))}
          newName={newName}
          setNewName={setNewName}
          addLoc={() => {
            void wrap(createLocation({ name: newName.trim() }), 'Location added');
            setNewName('');
          }}
          onPushSkus={() => setSkuAll(true)}
        />
        <SkuPushModal open={skuAll} all onClose={() => setSkuAll(false)} />
      </SettingsPage>
    );

  const toggle = (key: keyof InventorySettings, title: string, description: string) => (
    <SettingRow title={title} description={description}>
      <Switch checked={!!s[key]} onChange={(v) => void save({ [key]: v } as Partial<InventorySettings>)} label={title} />
    </SettingRow>
  );
  const number = (key: keyof InventorySettings, title: string, description: string, unit: string) => (
    <SettingRow title={title} description={description}>
      <span className="flex items-center gap-2">
        <input
          aria-label={title}
          className={`${inputCls} w-20 text-right`}
          inputMode="numeric"
          defaultValue={String(s[key])}
          onBlur={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n !== s[key]) void save({ [key]: n } as Partial<InventorySettings>);
          }}
        />
        <span className="text-sm text-muted">{unit}</span>
      </span>
    </SettingRow>
  );

  return (
    <SettingsPage title="Inventory" description="Where your stock lives, how stores share it, and the rules for selling and reordering.">
      <SettingsCard
        title="Locations"
        description="Each store location is mapped onto one of your locations. Two stores fed from the same warehouse share its stock."
      >
        <div className="flex flex-col gap-3">
          {locs.map((l) => (
            <div key={l.id} className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-brand-600" aria-hidden="true" />
                  <input
                    aria-label="Location name"
                    className={`${inputCls} w-56 font-semibold`}
                    defaultValue={l.name}
                    onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && void wrap(updateLocation(l.id, { name: e.target.value }))}
                  />
                  {l.isDefault && <Badge tone="brand">Default</Badge>}
                  {!l.isActive && <Badge tone="neutral">Inactive</Badge>}
                </span>
                <span className="flex gap-2">
                  {!l.isDefault && (
                    <Button size="sm" variant="ghost" onClick={() => void wrap(updateLocation(l.id, { isDefault: true }), 'Default location changed')}>
                      Make default
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => void wrap(updateLocation(l.id, { isActive: !l.isActive }))}>
                    {l.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </span>
              </div>
              {l.links.length > 0 ? (
                <div className="flex flex-col gap-1.5">
                  {l.links.map((k) => (
                    <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sunken px-3 py-2 text-sm">
                      <span>
                        <b>{k.storeLabel}</b> · {k.externalName ?? 'store stock'}
                      </span>
                      <span className="flex items-center gap-2">
                        <label className="sr-only" htmlFor={`lk-${k.id}`}>Feeds location</label>
                        <select
                          id={`lk-${k.id}`}
                          className={`${inputCls} h-8`}
                          value={l.id}
                          onChange={(e) => void wrap(updateLocationLink(k.id, { locationId: Number(e.target.value) }), 'Mapping saved — re-reading the store')}
                        >
                          {locs.map((o) => (
                            <option key={o.id} value={o.id}>{o.name}</option>
                          ))}
                        </select>
                        <Switch
                          size="sm"
                          checked={k.syncEnabled}
                          onChange={(v) => void wrap(updateLocationLink(k.id, { syncEnabled: v }))}
                          label={`Sync ${k.storeLabel} ${k.externalName ?? ''}`}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">No store location feeds this one yet.</p>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <input
              aria-label="New location name"
              className={`${inputCls} flex-1`}
              placeholder="New location, e.g. Karachi warehouse"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <Button
              variant="secondary"
              disabled={!newName.trim()}
              onClick={() => {
                void wrap(createLocation({ name: newName.trim() }), 'Location added');
                setNewName('');
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" /> Add
            </Button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title="How CodesApp counts stock"
        description="CodesApp owns your stock: a booked parcel takes its items off the shelf (oldest batch first), a cancelled booking or a scanned return puts them back, and every store gets CodesApp’s number. Products start once they are counted (Counts → Opening count)."
      >
        <Rows>
          <SettingRow
            title="Hold stock for"
            description="Orders waiting to be booked hold their units so nobody sells them twice. Ready to sell = on the shelf − held."
          >
            <select
              aria-label="Hold stock for"
              className={`${inputCls} w-56`}
              value={s.holdFor}
              onChange={(e) => void save({ holdFor: e.target.value as InventorySettings['holdFor'] })}
            >
              <option value="all">Every open order</option>
              <option value="confirmed">Confirmed orders only</option>
            </select>
          </SettingRow>
        </Rows>
      </SettingsCard>

      <SettingsCard title="Selling">
        <Rows>
          {toggle('allowBackorder', 'Allow selling when out of stock', 'Agents and the AI agent may still order an item at 0. Per-item override in the item’s details.')}
          {toggle('warnOverAvailable', 'Warn when an order asks for more than is available', 'Shown in the create-order window.')}
          {toggle('restockReturns', 'Restock returns when they arrive', 'A scanned-in return parcel puts its items back in stock (once). Shopify is told not to restock again.')}
        </Rows>
      </SettingsCard>

      <SettingsCard title="Alerts">
        <Rows>
          {toggle('lowStockAlerts', 'Low-stock alerts', 'Owners and admins get a notice when a product will run out before a new delivery can arrive, is out, oversold or expiring.')}
          {number('safetyDays', 'Extra safety days', 'Low = days of stock left is less than the supplier’s lead time plus these days.', 'days')}
          {toggle('dailyDigest', 'Morning stock email', 'One email each morning: out, running low, expiring, purchase orders due, oversold.')}
          {toggle('adsOutOfStockAlert', 'Warn when ads sell products that are running out', 'Shown in Growth → Opportunities.')}
          {toggle('backInStockOffer', 'Back-in-stock messages', 'When an item comes back, message everyone on its waitlist with the template below.')}
          {s.backInStockOffer && (
            <SettingRow title="Back-in-stock template" description="An approved WhatsApp template; {{1}} becomes the product name. Leave empty to only show the list.">
              <input
                aria-label="Back-in-stock template id"
                className={`${inputCls} w-28 text-right`}
                inputMode="numeric"
                placeholder="Template id"
                defaultValue={s.backInStockTemplateId ?? ''}
                onBlur={(e) => {
                  const v = e.target.value.trim() === '' ? null : Number(e.target.value);
                  if (v !== s.backInStockTemplateId && (v == null || Number.isInteger(v))) void save({ backInStockTemplateId: v });
                }}
              />
            </SettingRow>
          )}
        </Rows>
      </SettingsCard>

      <SettingsCard title="Store SKUs">
        <Rows>
          {toggle('syncSkuFromItemCode', 'Keep store SKU = item code', 'When you save an item code, CodesApp writes it as the SKU of that item in every linked Shopify / WooCommerce store, replacing the SKU there. To update a few items, select them on the Inventory board → Push item code as SKU.')}
          <SettingRow title="Push every item code now" description="Writes each item's code as the SKU in all linked store listings. You'll see what changes before anything is written.">
            <Button size="sm" variant="secondary" onClick={() => setSkuAll(true)}>Check and push…</Button>
          </SettingRow>
        </Rows>
        <SkuPushModal open={skuAll} all onClose={() => setSkuAll(false)} />
      </SettingsCard>

      <SettingsCard title="Reordering and checks">
        <Rows>
          {number('targetCoverDays', 'Target stock cover', 'The planner orders enough for this many days of sales after the supplier delivers.', 'days')}
          {number('defaultLeadTimeDays', 'Default supplier lead time', 'Used when a product and its supplier have none.', 'days')}
          <SettingRow title="Safety stock level" description="Higher = more spare stock for sales spikes. 95% suits most stores.">
            <select
              aria-label="Safety stock level"
              className={`${inputCls} w-28`}
              value={s.serviceLevel}
              onChange={(e) => void save({ serviceLevel: Number(e.target.value) as InventorySettings['serviceLevel'] })}
            >
              <option value={90}>90%</option>
              <option value={95}>95%</option>
              <option value={98}>98%</option>
            </select>
          </SettingRow>
          {number('reorderBudget', 'Budget per planner run (0 = none)', 'The most urgent products are filled first when the budget is set.', '')}
          {toggle('autoDraftPOs', 'Draft purchase orders automatically', 'Every Monday (or sooner if something is urgent) the planner drafts one order per supplier. Nothing is sent without you.')}
          {number('countCadenceDays', 'Count best sellers every', 'Your top items get a stock-count reminder at this interval.', 'days')}
          {number('reconcileMinutes', 'Check stores for missed changes every', 'CodesApp compares each store with its stock and fixes anything a webhook missed.', 'minutes')}
        </Rows>
      </SettingsCard>
    </SettingsPage>
  );
}
