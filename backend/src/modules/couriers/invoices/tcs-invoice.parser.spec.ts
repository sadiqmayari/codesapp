import { Cell, parseTcsPeriod, parseTcsStatementRows } from './tcs-invoice.parser';

const HEADER: Cell[] = [
  'Sr#', 'Consginment Number', 'Customer Reference', 'Booking Date', 'Consginee', 'Origin',
  'Destination', 'Weight', 'Payment Period', 'Delivery Status', 'COD Amount', 'Shipping Chg',
  'Service', 'Zone', 'Already Charged', 'Customer Name',
];
const P = '08_Nov_to_14_Nov_2026';
const row = (cn: string, ref: string, status: string, cod: number, dc: number, already = ''): Cell[] =>
  [1, cn, ref, 46336, 'Ali Khan', 'KHI', 'LHE', 1, P, status, cod, dc, 'Express', 'ZONE A,B,C', already, 'Bin Ali Perfume'];
const foot = (label: string, v: number): Cell[] => ['', '', '', '', '', '', '', '', '', label, v, '', '', '', '', ''];

// Same shape as the real 8-14 Nov file, scaled down: COD 3,140; DC 745; fuel 74; tax 93.
function sheet(payable = 2228): Cell[][] {
  return [
    HEADER,
    row('772845323770', 'BRF-1854', 'Delivered', 1260, 0, 'Already Charged'),
    row('772845324304', 'BRF-1889', 'Delivered', 940, 275),
    row('772845324306', 'BRF-1901', 'Delivered', 940, 275),
    row('772845324301', 'BRF-1876', 'InProcess', 0, 195),
    row('772845323766', 'BRF-1648', 'Return To Origin', 0, 0, 'Already Charged'),
    row('772845324999', 'BRF-1999', 'Delivered', 0, 0, 'Already Charged'),
    foot('Total COD Amount', 3140),
    foot('Govt tax', 93),
    foot('Total DC', 745),
    foot('Fuel Charges', 74),
    foot('Total Payable', payable),
  ];
}

describe('TCS weekly statement parser', () => {
  it('reads parcels, spreads fuel + tax, and matches Total Payable', () => {
    const p = parseTcsStatementRows(sheet());
    expect(p.invoiceNumber).toBe('TCS-08Nov-14Nov-2026');
    expect(p.lines).toHaveLength(6);
    expect(p.totals).toMatchObject({
      rows: 6, paidRows: 3, codCollected: 3140, shipping: 745, fuel: 74, tax: 93, deductions: 912, netPayable: 2228,
    });
    const net = p.lines.reduce((s, l) => s + l.netTotal, 0);
    expect(Math.round(net * 100) / 100).toBe(2228);
    const inProcess = p.lines.find((l) => l.trackingNumber === '772845324301')!;
    expect(inProcess.paid).toBe(false);
    expect(inProcess.netTotal).toBeLessThan(0);
    expect(p.lines[0]).toMatchObject({ clientOrderId: 'BRF-1854', paid: true, netTotal: 1260, city: 'LHE' });
    expect(p.lines[0].createdAt?.toISOString().slice(0, 10)).toBe('2026-11-10');
  });

  it('flags delivered-without-COD for the prepaid check, not returns', () => {
    const p = parseTcsStatementRows(sheet());
    expect(p.lines.find((l) => l.trackingNumber === '772845324999')?.needsPrepaidCheck).toBe(true);
    expect(p.lines.find((l) => l.trackingNumber === '772845323766')?.needsPrepaidCheck).toBeUndefined();
  });

  it('rejects a sheet whose totals do not add up', () => {
    expect(() => parseTcsStatementRows(sheet(2500))).toThrow(/doesn't add up/);
  });

  it('rejects a file mixing several businesses', () => {
    const rows = sheet();
    rows[2] = [...rows[2]];
    rows[2][15] = 'Other Shop';
    expect(() => parseTcsStatementRows(rows)).toThrow(/several businesses/);
  });

  it('rejects a non-TCS sheet', () => {
    expect(() => parseTcsStatementRows([['Tracking', 'COD']])).toThrow(/TCS statement/);
  });

  it('parses the payment period', () => {
    expect(parseTcsPeriod('08_Nov_to_14_Nov_2026')?.label).toBe('08Nov-14Nov-2026');
    expect(parseTcsPeriod('Bin Ali Perfume 8-14 Nov.xlsx')).toBeNull();
  });
});
