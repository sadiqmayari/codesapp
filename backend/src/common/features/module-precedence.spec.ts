import { planModuleKeys, resolveModules } from './resolve-modules';

describe('module precedence', () => {
  it('plan grants a module', () => {
    const r = resolveModules({ feature_overrides: null, planModules: ['couriers', 'tickets'] });
    expect(r.modules.couriers).toBe(true);
    expect(r.source.couriers).toBe('plan');
    expect(r.modules.growth).toBe(false);
  });
  it('override beats plan both ways', () => {
    const r = resolveModules({ feature_overrides: { couriers: 'off', growth: 'on' }, planModules: ['couriers'] });
    expect(r.modules.couriers).toBe(false);
    expect(r.modules.growth).toBe(true);
    expect(r.source.couriers).toBe('override');
  });
  it('legacy column still grants', () => {
    const r = resolveModules({ feature_overrides: {}, content_enabled: true });
    expect(r.modules.content).toBe(true);
    expect(r.source.content).toBe('legacy');
  });
  it('child needs parent', () => {
    const r = resolveModules({ feature_overrides: null, planModules: ['growth_publish'] });
    expect(r.modules.growth_publish).toBe(false);
  });
  it('ignores junk plan keys', () => {
    expect(planModuleKeys(['couriers', 'nope', 3, 'couriers'])).toEqual(['couriers']);
    expect(planModuleKeys('x')).toEqual([]);
  });
});
