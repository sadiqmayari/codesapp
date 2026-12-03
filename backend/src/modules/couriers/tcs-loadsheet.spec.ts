import { buildTcsLoadsheetPdf, fmtWeight, tcsDestination, totalCod } from './tcs-loadsheet.util';

describe('TCS loadsheet', () => {
  it('prints the TCS city code, else the city name', () => {
    expect(tcsDestination('khi', 'Karachi')).toBe('KHI');
    expect(tcsDestination(null, 'Sialkot')).toBe('SIALKOT');
    expect(tcsDestination('', '')).toBe('-');
  });

  it('formats weight like TCS and totals COD', () => {
    expect(fmtWeight(0.5)).toBe('0.5');
    expect(fmtWeight(1)).toBe('1');
    const rows = [940, 2600, 1200].map((cod, i) => ({
      consignment: `77284532376${i}`, ref: `BRF-${i}`, destination: 'KHI', weight: 0.5, pieces: 1, cod,
    }));
    expect(totalCod(rows)).toBe(4740);
  });

  it('builds a multi-page PDF for a big batch', async () => {
    const rows = Array.from({ length: 80 }, (_, i) => ({
      consignment: String(772845323700 + i), ref: `#${1000 + i}`, destination: 'LHE', weight: 0.5, pieces: 1, cod: 1000,
    }));
    const buf = await buildTcsLoadsheetPdf({
      sheetNo: 'KHI/LDS/12', customerName: 'TEST', accountNo: 'KGC917',
      bookingDate: 'Nov 02, 2026', runTime: 'Dec 03, 2026 06:19 PM', rows,
    });
    expect(buf.subarray(0, 4).toString()).toBe('%PDF');
  });
});
