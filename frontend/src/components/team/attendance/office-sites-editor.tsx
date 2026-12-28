'use client';

import { useState } from 'react';
import { Crosshair, Plus, Trash2 } from 'lucide-react';
import { useToast } from '@/components/toast';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getGpsFix, type OfficeSite } from '@/lib/attendance';
import { MiniMap } from './check-in-location';
import { inputCls } from './shared';

/** Same shape the server accepts (`^[a-z0-9-]{4,24}$`). */
const newId = () => `s${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;

const numOr = (v: string) => (v.trim() === '' ? NaN : Number(v));
const validLatLng = (s: OfficeSite) =>
  Number.isFinite(s.lat) && Number.isFinite(s.lng) && Math.abs(s.lat) <= 90 && Math.abs(s.lng) <= 180 && !(s.lat === 0 && s.lng === 0);

/** Office GPS sites (point + radius). "Use my current location" adds one. */
export function OfficeSitesEditor({
  value,
  onChange,
  assigned,
}: {
  value: OfficeSite[];
  onChange: (v: OfficeSite[]) => void;
  /** site id → names of members tied to it. */
  assigned?: Map<string, string[]>;
}) {
  const toast = useToast();
  const [locating, setLocating] = useState(false);
  const [preview, setPreview] = useState<number | null>(value.length ? 0 : null);
  const setAt = (i: number, x: Partial<OfficeSite>) => onChange(value.map((s, j) => (j === i ? { ...s, ...x } : s)));

  const addHere = async () => {
    setLocating(true);
    try {
      const fix = await getGpsFix();
      if (fix.accuracy > 200) toast.info(`GPS is rough here (±${Math.round(fix.accuracy)} m). Check the pin on the map.`);
      const next = [
        ...value,
        {
          id: newId(),
          label: value.length ? `Office ${value.length + 1}` : 'Head office',
          lat: Math.round(fix.lat * 1e6) / 1e6,
          lng: Math.round(fix.lng * 1e6) / 1e6,
          radiusM: 100,
        },
      ];
      onChange(next);
      setPreview(next.length - 1);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not get your location');
    } finally {
      setLocating(false);
    }
  };

  const shown = preview != null ? value[preview] : undefined;
  return (
    <div className="space-y-3" data-nkp="places">
      <div data-nkp="places-head" className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">Office locations</p>
          <p className="text-xs text-muted">
            Members set to &quot;Must be at office location&quot; can check in only inside one of these circles (or on office WiFi, if set).
            Stand inside the office and press the button.
          </p>
        </div>
        {value.length < 10 && (
          <div className="flex shrink-0 gap-2">
            <Button size="sm" loading={locating} onClick={addHere}>
              <Crosshair size={14} /> Use my current location
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                onChange([...value, { id: newId(), label: `Office ${value.length + 1}`, lat: NaN, lng: NaN, radiusM: 100 }]);
                setPreview(value.length);
              }}
            >
              <Plus size={14} /> Add by hand
            </Button>
          </div>
        )}
      </div>

      {value.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
          No office locations yet.
        </p>
      ) : (
        <div className="flex flex-col gap-3" data-nkp="sites">
          {shown && validLatLng(shown) && (
            <div data-nkp="map" className="w-fit max-w-full overflow-hidden rounded-xl border border-line">
              <MiniMap lat={shown.lat} lng={shown.lng} />
              <p className="px-2 py-1 text-xs text-muted">{shown.label}</p>
            </div>
          )}
          <ul data-nkp="place-list" className="min-w-0 divide-y divide-line rounded-xl border border-line">
            {value.map((s, i) => {
              const bad = !validLatLng(s);
              const lbl = 'mb-1 block text-xs font-medium text-muted';
              return (
                <li
                  key={s.id ?? `${i}-${value.length}`}
                  data-nkp="site"
                  data-on={preview === i ? '' : undefined}
                  className={cn('space-y-2 p-3', preview === i && 'bg-brand-50/40')}
                  onFocus={() => setPreview(i)}
                >
                  <div className="flex items-end gap-2">
                    <label className="min-w-0 flex-1">
                      <span className={lbl}>Name</span>
                      <input
                        className={inputCls}
                        value={s.label}
                        maxLength={40}
                        placeholder="Head office"
                        onChange={(e) => setAt(i, { label: e.target.value })}
                      />
                    </label>
                    {!bad && (
                      <a
                        className="mb-2 text-xs font-semibold text-brand-700 hover:underline"
                        href={`https://www.google.com/maps?q=${s.lat},${s.lng}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open map
                      </a>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${s.label || 'site'}`}
                      onClick={() => {
                        onChange(value.filter((_, j) => j !== i));
                        setPreview(null);
                      }}
                    >
                      <Trash2 size={14} />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem]">
                    <label className="min-w-0">
                      <span className={lbl}>Latitude</span>
                      <input
                        className={cn(inputCls, 'tabular-nums', bad && 'border-red-400')}
                        inputMode="decimal"
                        placeholder="24.942114"
                        defaultValue={Number.isFinite(s.lat) ? String(s.lat) : ''}
                        onChange={(e) => setAt(i, { lat: numOr(e.target.value) })}
                      />
                    </label>
                    <label className="min-w-0">
                      <span className={lbl}>Longitude</span>
                      <input
                        className={cn(inputCls, 'tabular-nums', bad && 'border-red-400')}
                        inputMode="decimal"
                        placeholder="67.071186"
                        defaultValue={Number.isFinite(s.lng) ? String(s.lng) : ''}
                        onChange={(e) => setAt(i, { lng: numOr(e.target.value) })}
                      />
                    </label>
                    <label className="col-span-2 min-w-0 sm:col-span-1">
                      <span className={lbl}>Allowed within (m)</span>
                      <input
                        type="number"
                        min={25}
                        max={2000}
                        className={cn(inputCls, 'tabular-nums')}
                        value={s.radiusM}
                        onChange={(e) => setAt(i, { radiusM: Math.max(0, Number(e.target.value) || 0) })}
                      />
                    </label>
                  </div>
                  {s.id && (assigned?.get(s.id)?.length ?? 0) > 0 && (
                    <p className="text-xs text-muted">Only for: {assigned!.get(s.id)!.join(', ')}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="text-xs text-muted">
        Allowed distance: 25–2000 m. 100 m suits most offices; weak indoor GPS is forgiven up to 100 m more. Pick each
        person&apos;s locations in their profile (default: all). If you remove someone&apos;s only location, they can check in at all of them.
      </p>
    </div>
  );
}

export const sitesValid = (v: OfficeSite[]) => v.every(validLatLng);
