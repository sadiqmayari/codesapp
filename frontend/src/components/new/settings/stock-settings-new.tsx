'use client';

/**
 * Stock settings in the new design. Every change is saved at once by the
 * handlers passed in from components/settings/inventory.tsx (the same
 * requests as the old design), so there is no Save bar on this page.
 */
import { MapPin, Plus } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import type { InventoryLocation, InventorySettings } from '@/lib/inventory';

type BoolKey =
  | 'allowBackorder'
  | 'warnOverAvailable'
  | 'restockReturns'
  | 'lowStockAlerts'
  | 'dailyDigest'
  | 'adsOutOfStockAlert'
  | 'backInStockOffer'
  | 'autoDraftPOs'
  | 'syncSkuFromItemCode';
type NumKey = 'safetyDays' | 'targetCoverDays' | 'defaultLeadTimeDays' | 'reorderBudget' | 'countCadenceDays' | 'reconcileMinutes';

export interface StockSettingsView {
  locs: InventoryLocation[];
  s: InventorySettings;
  save: (patch: Partial<InventorySettings>) => void;
  renameLoc: (id: number, name: string) => void;
  makeDefault: (id: number) => void;
  setActive: (l: InventoryLocation, on: boolean) => void;
  moveLink: (linkId: number, locationId: number) => void;
  syncLink: (linkId: number, on: boolean) => void;
  newName: string;
  setNewName: (v: string) => void;
  addLoc: () => void;
  onPushSkus: () => void;
}

export function StockSettingsNew(v: StockSettingsView) {
  const { s, save, locs } = v;

  const toggle = (key: BoolKey, title: string, hint: string) => (
    <li>
      <span className="nks-right-t">
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
      <Switch checked={!!s[key]} onChange={(on) => save({ [key]: on } as Partial<InventorySettings>)} label={title} />
    </li>
  );
  const number = (key: NumKey, title: string, hint: string, unit: string) => (
    <li>
      <span className="nks-right-t">
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
      <span className="nks-numunit">
        <input
          key={`${key}:${s[key]}`}
          className="nks-inp"
          aria-label={title}
          inputMode="numeric"
          defaultValue={String(s[key])}
          onBlur={(e) => {
            const n = Number(e.target.value);
            if (Number.isFinite(n) && n !== s[key]) save({ [key]: n } as Partial<InventorySettings>);
          }}
        />
        {unit && <em>{unit}</em>}
      </span>
    </li>
  );

  return (
    <div className="nks-comp">
      <section className="nks-places">
        <h3>Places you keep stock</h3>
        <p className="nks-hint">
          Each store location feeds one of your places. Two stores fed from the same place share its stock.
        </p>
        <ul>
          {locs.map((l) => (
            <li key={l.id} className="nks-place" data-on={l.isActive ? '1' : '0'}>
              <div className="nks-place-h">
                <MapPin size={20} aria-hidden />
                <input
                  key={`${l.id}:${l.name}`}
                  className="nks-inp"
                  aria-label="Name of this place"
                  defaultValue={l.name}
                  onBlur={(e) => {
                    const n = e.target.value.trim();
                    if (n && n !== l.name) v.renameLoc(l.id, n);
                  }}
                />
              </div>
              <p className="nks-place-st">
                {l.isDefault ? <b>Default place</b> : null}
                {l.isDefault && !l.isActive ? ' · ' : ''}
                {!l.isActive ? 'Switched off' : !l.isDefault ? 'In use' : ''}
              </p>
              {l.links.length > 0 ? (
                <ul className="nks-links">
                  {l.links.map((k) => (
                    <li key={k.id}>
                      <span className="nks-right-t">
                        <strong>{k.storeLabel}</strong>
                        <small>{k.externalName ?? 'Store stock'}</small>
                      </span>
                      <span className="nks-link-c">
                        <select
                          className="nks-inp"
                          aria-label={`${k.storeLabel} ${k.externalName ?? ''} feeds`}
                          value={l.id}
                          onChange={(e) => v.moveLink(k.id, Number(e.target.value))}
                        >
                          {locs.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.name}
                            </option>
                          ))}
                        </select>
                        <Switch
                          checked={k.syncEnabled}
                          onChange={(on) => v.syncLink(k.id, on)}
                          label={`Keep ${k.storeLabel} ${k.externalName ?? ''} in step`}
                        />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="nks-hint">No store location feeds this place yet.</p>
              )}
              <div className="nks-place-acts">
                {!l.isDefault && (
                  <button type="button" className="nks-btn2" onClick={() => v.makeDefault(l.id)}>
                    Make default
                  </button>
                )}
                <button type="button" className="nks-btn2" onClick={() => v.setActive(l, !l.isActive)}>
                  {l.isActive ? 'Switch off' : 'Switch on'}
                </button>
              </div>
            </li>
          ))}
          <li className="nks-place nks-place-add">
            <label>
              <span>Add a place</span>
              <input
                className="nks-inp"
                placeholder="Karachi warehouse"
                value={v.newName}
                onChange={(e) => v.setNewName(e.target.value)}
              />
            </label>
            <button type="button" className="nks-btn-go" disabled={!v.newName.trim()} onClick={v.addLoc}>
              <Plus size={18} aria-hidden /> Add place
            </button>
          </li>
        </ul>
      </section>

      <section className="nks-pcard">
        <h3>Selling</h3>
        <ul className="nks-rows">
          <li>
            <span className="nks-right-t">
              <strong>Hold stock for</strong>
              <small>Orders waiting to be booked hold their units, so nobody sells them twice.</small>
            </span>
            <select
              className="nks-inp nks-sel"
              aria-label="Hold stock for"
              value={s.holdFor}
              onChange={(e) => save({ holdFor: e.target.value as InventorySettings['holdFor'] })}
            >
              <option value="all">Every open order</option>
              <option value="confirmed">Confirmed orders only</option>
            </select>
          </li>
          {toggle('allowBackorder', 'Sell when out of stock', 'Agents and the AI may still order an item at 0.')}
          {toggle('warnOverAvailable', 'Warn when an order asks for more than there is', 'Shown in the create-order window.')}
          {toggle('restockReturns', 'Put returns back when they arrive', 'A scanned return puts its items back once.')}
        </ul>
      </section>

      <section className="nks-pcard">
        <h3>Alerts</h3>
        <ul className="nks-rows">
          {toggle('lowStockAlerts', 'Low-stock alerts', 'A notice when a product will run out before a delivery can arrive, is out, oversold or expiring.')}
          {number('safetyDays', 'Extra safety days', 'Low = days of stock left is under the supplier time plus these days.', 'days')}
          {toggle('dailyDigest', 'Morning stock email', 'One email each morning: out, low, expiring, orders due, oversold.')}
          {toggle('adsOutOfStockAlert', 'Warn when ads sell products that are running out', 'Shown in Growth, Opportunities.')}
          {toggle('backInStockOffer', 'Back-in-stock messages', 'When an item comes back, message everyone waiting for it.')}
          {s.backInStockOffer && (
            <li>
              <span className="nks-right-t">
                <strong>Back-in-stock template</strong>
                <small>Number of an approved WhatsApp template. Leave empty to only show the list.</small>
              </span>
              <span className="nks-numunit">
                <input
                  key={`tpl:${s.backInStockTemplateId ?? ''}`}
                  className="nks-inp"
                  aria-label="Back-in-stock template number"
                  inputMode="numeric"
                  placeholder="None"
                  defaultValue={s.backInStockTemplateId ?? ''}
                  onBlur={(e) => {
                    const n = e.target.value.trim() === '' ? null : Number(e.target.value);
                    if (n !== s.backInStockTemplateId && (n == null || Number.isInteger(n))) save({ backInStockTemplateId: n });
                  }}
                />
              </span>
            </li>
          )}
        </ul>
      </section>

      <section className="nks-pcard">
        <h3>Ordering again</h3>
        <ul className="nks-rows">
          {number('targetCoverDays', 'Stock to keep', 'Enough for this many days of sales after a delivery.', 'days')}
          {number('defaultLeadTimeDays', 'Usual supplier time', 'Used when a product and its supplier have none.', 'days')}
          <li>
            <span className="nks-right-t">
              <strong>Spare stock level</strong>
              <small>Higher keeps more spare for busy days. 95% suits most shops.</small>
            </span>
            <select
              className="nks-inp nks-sel"
              aria-label="Spare stock level"
              value={s.serviceLevel}
              onChange={(e) => save({ serviceLevel: Number(e.target.value) as InventorySettings['serviceLevel'] })}
            >
              <option value={90}>90%</option>
              <option value={95}>95%</option>
              <option value={98}>98%</option>
            </select>
          </li>
          {number('reorderBudget', 'Budget for each plan', '0 = no budget. The most urgent products are filled first.', '')}
          {toggle('autoDraftPOs', 'Draft purchase orders for me', 'Each Monday, or sooner when something is urgent. Nothing is sent without you.')}
          {number('countCadenceDays', 'Count best sellers every', 'Your top items get a count reminder.', 'days')}
          {number('reconcileMinutes', 'Check stores for missed changes every', 'CodesApp compares each store with its stock.', 'minutes')}
        </ul>
      </section>

      <section className="nks-pcard">
        <h3>Store codes</h3>
        <ul className="nks-rows">
          {toggle('syncSkuFromItemCode', 'Keep the store SKU the same as the item code', 'Saving an item code writes it as the SKU in every linked store.')}
          <li>
            <span className="nks-right-t">
              <strong>Push every item code now</strong>
              <small>You see what changes before anything is written.</small>
            </span>
            <button type="button" className="nks-btn2" onClick={v.onPushSkus}>
              Check and push
            </button>
          </li>
        </ul>
      </section>
    </div>
  );
}
