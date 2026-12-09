import {
  haversineM,
  locationDecision,
  matchSite,
  parseOfficeSites,
  plusCode,
  shortPlusCode,
  sitesForMember,
} from './geo-fence';

const office = { id: 'head', label: 'Head office', lat: 24.942114, lng: 67.071186, radiusM: 100 };

describe('geo-fence', () => {
  it('parses sites, clamps radius, drops bad rows', () => {
    const s = parseOfficeSites(
      JSON.stringify([
        { label: ' Head office ', lat: 24.942114, lng: 67.071186, radiusM: 5 },
        { label: 'x', lat: 200, lng: 1 },
        { label: '', lat: '24.95', lng: '67.05', radiusM: 99999 },
        { lat: 0, lng: 0 },
      ]),
    );
    expect(s.map(({ id: _id, ...x }) => x)).toEqual([
      { label: 'Head office', lat: 24.942114, lng: 67.071186, radiusM: 25 },
      { label: 'Site 2', lat: 24.95, lng: 67.05, radiusM: 2000 },
    ]);
    // Old rows (no id) get a stable id from their coordinates.
    expect(parseOfficeSites(JSON.stringify([{ lat: 24.95, lng: 67.05 }]))[0].id).toBe(s[1].id);
    expect(parseOfficeSites([{ id: 'head-office', lat: 24.95, lng: 67.05 }])[0].id).toBe('head-office');
    expect(parseOfficeSites(null)).toEqual([]);
    expect(parseOfficeSites('nope')).toEqual([]);
  });

  it('measures distance', () => {
    // ~111 m per 0.001° latitude
    const d = haversineM(office, { lat: office.lat + 0.001, lng: office.lng });
    expect(d).toBeGreaterThan(110);
    expect(d).toBeLessThan(112);
  });

  it('matches with accuracy slack capped at 100 m', () => {
    const near = { lat: office.lat + 0.0011, lng: office.lng, accuracy: 30 }; // ~122 m
    expect(matchSite(near, [office])!.inside).toBe(true);
    const vague = { lat: office.lat + 0.003, lng: office.lng, accuracy: 400 }; // ~333 m, slack 100
    expect(matchSite(vague, [office])!.inside).toBe(false);
  });

  it('prefers the site you are inside', () => {
    const wh = { id: 'wh01', label: 'Warehouse', lat: 24.950402, lng: 67.05887, radiusM: 150 };
    const m = matchSite({ lat: 24.9504, lng: 67.0589, accuracy: 10 }, [office, wh]);
    expect(m!.site.label).toBe('Warehouse');
    expect(m!.inside).toBe(true);
  });

  const base = { requireWifi: false, requireGps: true, wifiMatch: null, fix: null, sites: [office] };

  it('needs a fix when GPS is required', () => {
    const d = locationDecision(base);
    expect(d.ok).toBe(false);
    expect(d.code).toBe('LOCATION_REQUIRED');
  });

  it('passes inside, fails outside with distance', () => {
    expect(locationDecision({ ...base, fix: { lat: office.lat, lng: office.lng, accuracy: 10 } })).toMatchObject({
      ok: true,
      via: 'gps',
    });
    const far = locationDecision({ ...base, fix: { lat: office.lat + 0.0127, lng: office.lng, accuracy: 15 } });
    expect(far.ok).toBe(false);
    expect(far.code).toBe('OUTSIDE_OFFICE');
    expect(far.message).toMatch(/1\.4 km from Head office/);
  });

  it('refuses a weak fix', () => {
    const d = locationDecision({ ...base, fix: { lat: office.lat, lng: office.lng, accuracy: 900 } });
    expect(d.code).toBe('GPS_WEAK');
  });

  it('either WiFi or GPS is enough', () => {
    expect(locationDecision({ ...base, requireWifi: true, wifiMatch: 'WiFi 2' })).toMatchObject({ ok: true, via: 'wifi' });
    const d = locationDecision({ ...base, requireWifi: true });
    expect(d.ok).toBe(false);
    expect(d.message).toMatch(/office WiFi/);
  });

  it('WiFi-only lock keeps the old message', () => {
    const d = locationDecision({ ...base, requireGps: false, requireWifi: true, ip: '1.2.3.4', networkNames: ['WiFi 1'] });
    expect(d.code).toBe('OFFICE_WIFI');
    expect(d.message).toContain('1.2.3.4');
  });

  it('no lock always passes', () => {
    expect(locationDecision({ ...base, requireGps: false }).ok).toBe(true);
  });

  it('limits a member to their own sites', () => {
    const wh = { id: 'wh01', label: 'Warehouse', lat: 24.950402, lng: 67.05887, radiusM: 150 };
    expect(sitesForMember([office, wh], null)).toHaveLength(2);
    expect(sitesForMember([office, wh], ['wh01']).map((x) => x.label)).toEqual(['Warehouse']);
    // All assigned sites deleted → every site (never locked out).
    expect(sitesForMember([office, wh], ['gone'])).toHaveLength(2);
    // At the warehouse but tied to Head office → refused, distance to Head office.
    const d = locationDecision({
      requireWifi: false,
      requireGps: true,
      wifiMatch: null,
      fix: { lat: 24.950402, lng: 67.05887, accuracy: 10 },
      sites: sitesForMember([office, wh], ['head']),
    });
    expect(d.ok).toBe(false);
    expect(d.message).toMatch(/from Head office/);
  });

  it('plus code matches Google', () => {
    const full = plusCode(24.942114, 67.071186);
    // The photo app showed W3RC+RFP (its own, more precise fix); the 10-digit part matches.
    expect(shortPlusCode(full).startsWith('W3RC+RF')).toBe(true);
    expect(full).toHaveLength(12);
    // Open Location Code spec example (Zurich).
    expect(plusCode(47.36559, 8.524997).startsWith('8FVC9G8F+6X')).toBe(true);
  });
});
