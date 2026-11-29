import { currencySymbol, formatMoney } from './money';
import { escapeHtml } from './escape-html';

describe('money', () => {
  it('formats per currency', () => {
    expect(formatMoney(14999, 'PKR')).toBe('Rs 14,999');
    expect(formatMoney(12.5, 'USD')).toBe('$12.50');
    expect(formatMoney('0', 'PKR')).toBe('Rs 0');
    expect(formatMoney(null, null)).toBe('Rs 0');
    expect(currencySymbol('xyz')).toBe('XYZ');
  });
  it('escapes html', () => {
    expect(escapeHtml('<b>"A&B"</b>')).toBe('&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;');
  });
});
