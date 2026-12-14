import { buildLeopardsLoadsheetPdf, leopardsRowsFromJson, leopardsTotals } from './leopards-loadsheet.util';

const sample = (i: number) => ({
  booking_date: '2026-12-14',
  track_number: `KI75514773${String(i).padStart(2, '0')}`,
  booked_packet_weight: '250.00',
  booked_packet_no_piece: 1,
  booked_packet_collect_amount: '3199.00',
  booked_packet_order_id: `#62${i}`,
  destination_city_id: i % 3 ? 'Sialkot' : 'Dera Ghazi Khan Cantt',
  shipment_name_eng: 'SOIS LIFE SCIENCES',
  consignment_name_eng: i === 2 ? 'Āhmed Ţariq ممد' : 'MUHAMMAD YASIN KHAN BALOCH',
});

describe('leopards loadsheet', () => {
  it('maps Leopards JSON rows', () => {
    const rows = leopardsRowsFromJson([sample(1), { foo: 1 }, sample(2)]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ cn: 'KI7551477301', orderId: '#621', cod: 3199, weight: 250, pieces: 1 });
    expect(leopardsTotals(rows)).toEqual({ pieces: 2, packets: 2, cod: 6398 });
    expect(leopardsRowsFromJson(null)).toEqual([]);
  });

  it('builds a multi-page PDF without throwing on non-Latin text', async () => {
    const rows = leopardsRowsFromJson(Array.from({ length: 214 }, (_, i) => sample(i)));
    const pdf = await buildLeopardsLoadsheetPdf({
      challan: '8208822',
      companyName: 'SOIS LIFE SCIENCES',
      pickupDate: '2026-12-14',
      printedOn: '14/12/2026',
      handedOverCode: 'Noman',
      handedOverName: '8048',
      rows,
    });
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.LP_OUT) require('fs').writeFileSync(process.env.LP_OUT, pdf);
  });
});
