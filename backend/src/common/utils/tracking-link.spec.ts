import { gidOfTrackingRef, slugFromName, trackingRef } from './tracking-link';

describe('tracking links', () => {
  it('round-trips both platforms', () => {
    for (const gid of ['gid://shopify/Order/6123456789012', 'woo://4/61']) expect(gidOfTrackingRef(trackingRef(gid))).toBe(gid);
    expect(trackingRef('woo://4/61')).toBe('4-61');
  });
  it('refuses anything else', () => {
    for (const bad of ['', null, 'abc', '4-61-2', '../1', '4-']) expect(gidOfTrackingRef(bad)).toBeNull();
    expect(trackingRef('ticket:9')).toBeNull();
    expect(trackingRef('gid://shopify/Order/12-R1')).toBeNull();
  });
  it('makes a shop address from a name', () => {
    expect(slugFromName('Bin Ali Perfume')).toBe('bin-ali-perfume');
    expect(slugFromName(' Café & Co. ')).toBe('cafe-co');
    expect(slugFromName('دکان')).toBe('shop');
  });
});
