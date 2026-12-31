import { resolveAccess, defaultTemplateKey, TEMPLATES, ALL_PERMS, parseOverrides } from './access';

describe('roles & access v2', () => {
  it('every legacy role maps to a template of the same base', () => {
    for (const r of ['admin', 'agent', 'fulfillment', 'member', 'finance', 'hr_manager', 'content_manager', 'pr_manager', 'creative_executive', 'videographer', 'employee', 'marketer']) {
      const a = resolveAccess({ role: r });
      expect(a.baseRole).toBe(r);
      expect(a.templateKey).toBe(defaultTemplateKey(r));
    }
  });
  it('owner always gets everything, overrides ignored', () => {
    const a = resolveAccess({ role: 'owner', overrides: { remove: ['money.view'] } });
    expect(a.permissions).toEqual(ALL_PERMS);
    expect(a.settings.tracked).toBe(false);
  });
  it('extras add and removals take away', () => {
    const a = resolveAccess({ role: 'agent', overrides: { add: ['orders.book', 'orders.dispatch'], remove: ['tickets.work'] } });
    expect(a.permissions).toContain('orders.book');
    expect(a.permissions).not.toContain('tickets.work');
    expect(a.added).toEqual(['orders.book', 'orders.dispatch']);
    expect(a.removed).toEqual(['tickets.work']);
  });
  it('billing can never be added', () => {
    expect(resolveAccess({ role: 'agent', overrides: { add: ['billing.manage'] } }).permissions).not.toContain('billing.manage');
  });
  it('template from another role family falls back', () => {
    const a = resolveAccess({ role: 'agent', roleTemplate: 'admin' });
    expect(a.templateKey).toBe('sales_agent');
  });
  it('manager is view-only on the admin base', () => {
    const a = resolveAccess({ role: 'admin', roleTemplate: 'manager' });
    expect(a.settings.viewOnly).toBe(true);
    expect(a.settings.ranked).toBe(false);
    expect(a.permissions).toContain('money.view');
  });
  it('order desk on agent base can book', () => {
    expect(resolveAccess({ role: 'agent', roleTemplate: 'order_desk' }).permissions).toContain('orders.book');
  });
  it('custom role copies base settings and filters unknown perms', () => {
    const a = resolveAccess({ role: 'agent', custom: { id: 3, name: 'Night agent', base_template: 'sales_agent', permissions: JSON.stringify(['chats.pool', 'nope', 'billing.manage']), settings: { discountMax: 5 } } });
    expect(a.templateKey).toBe('custom:3');
    expect(a.permissions).toEqual(['chats.pool']);
    expect(a.settings.discountMax).toBe(5);
    expect(a.settings.board).toBe('sales');
  });
  it('parses overrides stored as a string', () => {
    expect(parseOverrides('{"add":["orders.book"],"settings":{"board":"ops"}}')).toEqual({ add: ['orders.book'], remove: [], settings: { board: 'ops' } });
  });
  it('employee has no rights; marketer runs ads without profit', () => {
    expect(resolveAccess({ role: 'employee' }).permissions).toEqual([]);
    expect(resolveAccess({ role: 'marketer' }).permissions).toEqual(['growth.view', 'growth.manage']);
    expect(resolveAccess({ role: 'marketer', roleTemplate: 'admin' }).templateKey).toBe('marketer');
    expect(resolveAccess({ role: 'admin', roleTemplate: 'manager' }).permissions).toContain('growth.profit');
  });
  it('template keys are unique', () => {
    expect(new Set(TEMPLATES.map((t) => t.key)).size).toBe(TEMPLATES.length);
  });
});
