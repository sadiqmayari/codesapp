'use client';

import { useRef, useState } from 'react';
import { MapPin, Wifi } from 'lucide-react';
import { AnchoredPopover } from '@/components/ui/popover';
import { cn, fmtDateTime } from '@/lib/utils';
import { fmtClock, type CheckInLocation, type MyToday } from '@/lib/attendance';

const TILE = 256;
const ZOOM = 17;

function worldPx(lat: number, lng: number, z: number) {
  const scale = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale,
  };
}

/** Small OpenStreetMap view centred on a point, with a pin + accuracy ring. */
export function MiniMap({ lat, lng, accuracyM, className }: { lat: number; lng: number; accuracyM?: number | null; className?: string }) {
  const W = 288;
  const H = 150;
  const c = worldPx(lat, lng, ZOOM);
  const left = c.x - W / 2;
  const top = c.y - H / 2;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + W) / TILE); tx++)
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + H) / TILE); ty++) tiles.push({ x: tx, y: ty });
  const mPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** ZOOM;
  const ring = accuracyM ? Math.min(70, Math.max(6, accuracyM / mPerPx)) : 0;
  return (
    <div className={cn('relative overflow-hidden bg-[#E7ECE3]', className)} style={{ width: W, height: H }} aria-hidden>
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${t.x}-${t.y}`}
          src={`https://tile.openstreetmap.org/${ZOOM}/${t.x}/${t.y}.png`}
          alt=""
          width={TILE}
          height={TILE}
          loading="lazy"
          className="absolute max-w-none select-none"
          style={{ left: t.x * TILE - left, top: t.y * TILE - top }}
        />
      ))}
      {ring > 0 && (
        <span
          className="absolute rounded-full bg-cyan-400/25 ring-1 ring-cyan-500/50"
          style={{ width: ring * 2, height: ring * 2, left: W / 2 - ring, top: H / 2 - ring }}
        />
      )}
      <MapPin size={30} className="absolute fill-brand-500 text-white drop-shadow" style={{ left: W / 2 - 15, top: H / 2 - 28 }} />
      <span className="absolute bottom-0.5 right-1 rounded bg-white/80 px-1 text-[10px] text-gray-600">© OpenStreetMap</span>
    </div>
  );
}

const fmtM = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);

/** The "GPS stamp" card: map, place, address, coordinates, plus code, time. */
export function LocationCard({ loc, at, title, refused }: { loc: CheckInLocation; at?: string | null; title?: string; refused?: string | null }) {
  const hasFix = loc.lat != null && loc.lng != null;
  return (
    <div className="overflow-hidden rounded-xl bg-navy text-white">
      {hasFix && <MiniMap lat={loc.lat!} lng={loc.lng!} accuracyM={loc.accuracyM} />}
      <div className="space-y-1 p-3 text-xs leading-relaxed">
        {title && <p className="text-sm font-bold">{title}</p>}
        {refused && <p className="rounded-md bg-red-600/90 px-2 py-1 font-semibold">Refused · {refused}</p>}
        <p className="font-semibold">
          {loc.site ?? (hasFix ? 'Outside office sites' : 'Unknown place')}
          {loc.distanceM != null && loc.via !== 'wifi' ? ` · ${fmtM(loc.distanceM)} away` : ''}
        </p>
        {loc.address && <p className="text-white/70">{loc.address}</p>}
        {hasFix && (
          <p className="tabular-nums">
            Lat {loc.lat!.toFixed(6)}° · Long {loc.lng!.toFixed(6)}°{loc.accuracyM != null ? ` · ±${loc.accuracyM} m` : ''}
          </p>
        )}
        {loc.plusCode && <p>Plus code {loc.plusCode.slice(4)}</p>}
        {at && <p>{fmtDateTime(at)}</p>}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold',
              refused ? 'bg-red-600' : loc.via === 'wifi' ? 'bg-blue-600' : loc.via === 'gps' ? 'bg-brand-600' : 'bg-white/15',
            )}
          >
            {loc.via === 'wifi' ? <Wifi size={10} /> : <MapPin size={10} />}
            {refused ? 'Not checked in' : loc.via === 'wifi' ? 'Via office WiFi' : loc.via === 'gps' ? 'Via GPS' : 'Location recorded'}
          </span>
          <span className="flex-1" />
          {hasFix && (
            <a
              href={`https://www.google.com/maps?q=${loc.lat},${loc.lng}`}
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-accent hover:underline"
            >
              Open in Google Maps
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Pin button that opens the LocationCard (grids, history, Today card). */
export function LocationPin({
  loc,
  at,
  title,
  label,
  refused,
}: {
  loc: CheckInLocation;
  at?: string | null;
  title?: string;
  label?: string;
  /** Refusal message: red chip + red card. */
  refused?: string | null;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        ref={ref}
        type="button"
        data-no-row-open
        aria-label="Where this check-in happened"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] font-semibold',
          refused ? 'bg-red-50 text-red-700' : loc.via === 'wifi' ? 'bg-blue-50 text-blue-700' : 'bg-brand-50 text-brand-700',
        )}
      >
        {loc.via === 'wifi' ? <Wifi size={11} /> : <MapPin size={11} />}
        {label}
      </button>
      <AnchoredPopover open={open} onClose={() => setOpen(false)} anchorRef={ref} align="start" className="w-[288px] rounded-xl shadow-xl">
        <LocationCard loc={loc} at={at} title={title} refused={refused} />
      </AnchoredPopover>
    </>
  );
}

/** Short label for a pin: "Head office · 38 m" / "Office WiFi 2". */
export function locationLabel(loc: CheckInLocation): string {
  if (loc.via === 'wifi') return loc.site ?? 'Office WiFi';
  if (loc.site && loc.distanceM != null) return `${loc.site} · ${fmtM(loc.distanceM)}`;
  return loc.site ?? 'Location';
}

/** Where today's check-in must happen (GPS sites and/or office WiFi). */
export function PlaceHint({ t, checkedIn, open, className }: { t: MyToday; checkedIn: boolean; open: boolean; className?: string }) {
  const gps = !!t.requireLocation;
  const wifi = !!t.requireOfficeNetwork;
  if (!gps && !wifi) return null;
  // GPS members: only check-in is gated. WiFi-only: check-in and check-out.
  if (gps ? checkedIn : checkedIn && !open) return null;
  if (t.onOfficeNetwork) {
    return <p className={cn('rounded-lg bg-brand-50 px-2.5 py-1.5 text-xs text-brand-700', className)}>On {t.onOfficeNetwork}</p>;
  }
  if (gps) {
    const sites = (t.officeSites ?? []).map((s) => `${s.label} (${s.radiusM} m)`).join(', ');
    return (
      <p className={cn('flex items-start gap-1.5 rounded-lg bg-sunken px-2.5 py-1.5 text-xs text-ink', className)}>
        <MapPin size={13} className="mt-0.5 shrink-0 text-brand-600" />
        <span>
          Check in at {sites || 'the office'}
          {wifi ? ' or on office WiFi' : ''}. We ask for your location once, at check-in.
        </span>
      </p>
    );
  }
  return (
    <p className={cn('rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700', className)}>
      Not on office WiFi. Connect to an office network to check in or out.
    </p>
  );
}

/** Refused check-in chip: map popover when a GPS fix was sent, plain text otherwise. */
export function RefusedChip({ at, message, location, name, count }: { at: string; message: string | null; location: CheckInLocation | null; name?: string; count?: number }) {
  const label = `Refused ${fmtClock(at)}${location?.distanceM != null ? ` · ${fmtM(location.distanceM)}` : ''}${count && count > 1 ? ` (${count}×)` : ''}`;
  if (location) return <LocationPin loc={location} at={at} title={name} label={label} refused={message ?? 'outside the office'} />;
  return (
    <span title={message ?? undefined} className="inline-flex items-center gap-1 rounded-full bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700">
      <MapPin size={11} /> {label}
    </span>
  );
}
