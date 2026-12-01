import * as crypto from 'crypto';
import { matchShopifyHmac } from './webhook-hmac';

const sign = (body: Buffer, secret: string) => crypto.createHmac('sha256', secret).update(body).digest('base64');

describe('matchShopifyHmac', () => {
  const body = Buffer.from('{"inventory_item_id":1}');
  it('matches the secret that signed the body', () => {
    expect(matchShopifyHmac(body, sign(body, 'app'), ['notify', 'app'])).toBe(1);
    expect(matchShopifyHmac(body, sign(body, 'notify'), ['notify', 'app'])).toBe(0);
  });
  it('rejects a wrong or missing signature', () => {
    expect(matchShopifyHmac(body, sign(body, 'other'), ['notify', 'app'])).toBe(-1);
    expect(matchShopifyHmac(body, '', ['notify'])).toBe(-1);
    expect(matchShopifyHmac(body, sign(body, 'x'), [null, undefined, ''])).toBe(-1);
  });
});
