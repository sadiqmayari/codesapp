import { deliveryAddress } from './order-address';

const bill = { name: 'Munir', phone: '0312', city: 'Larkana', address1: 'House 13a' };

describe('deliveryAddress', () => {
  it('uses the billing address when there is no shipping address (non-physical product)', () => {
    expect(deliveryAddress(null, bill)).toEqual(bill);
    expect(deliveryAddress({ address1: ' ', city: null } as never, bill)).toEqual(bill);
  });
  it('never mixes billing into a real shipping address', () => {
    const ship = { name: 'Sara', phone: null, city: 'Lahore', address1: null };
    expect(deliveryAddress<object>(ship, bill)).toBe(ship);
  });
  it('keeps a corrected shipping name / phone over the billing one', () => {
    expect(deliveryAddress<object>({ phone: '0333', city: '' }, bill)).toEqual({ ...bill, phone: '0333' });
  });
  it('returns what there is when billing has no place either', () => {
    expect(deliveryAddress(null, null)).toBeNull();
    expect(deliveryAddress<object>(null, { phone: '0312' })).toBeNull();
  });
});
