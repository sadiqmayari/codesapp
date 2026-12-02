import { BadRequestException, Injectable } from '@nestjs/common';
import { CourierType } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { CourierInvoiceParser } from './courier-invoice-parser.interface';
import { ParsedInvoice, ParsedInvoiceLine } from './courier-invoice.types';
import { mapTcsStatus } from '../adapters/tcs.adapter';

/**
 * TCS weekly COD statement (.xlsx) — the file TCS emails a merchant each week
 * (verified against Bin Ali's "Bin Ali Perfume 8-14 Nov.xlsx": 53 parcels,
 * Total COD 31,850 − Total DC 10,165 − Fuel 1,016 − Govt tax 1,274 = Total
 * Payable 19,395). The API path (fetch by invoice number) stays; this is the
 * file alternative.
 *
 * ONE sheet. Header row (TCS spells "Consginment"):
 *   Sr# | Consginment Number | Customer Reference | Booking Date | Consginee |
 *   Origin | Destination | Weight | Payment Period | Delivery Status |
 *   COD Amount | Shipping Chg | Service | Zone | Already Charged | Customer Name
 * Below the parcels, a footer of label/value pairs in the Delivery Status / COD
 * columns: Total COD Amount · Govt tax · Total DC · Fuel Charges · Total Payable.
 *
 * Money model:
 *  - TCS charges delivery when a parcel is BOOKED. A parcel booked in an earlier
 *    week shows "Already Charged" with Shipping Chg 0; an "InProcess" parcel
 *    carries its charge now and its COD on a later week.
 *  - Fuel + Govt tax exist ONLY as week totals → spread over the charged parcels
 *    pro-rata to their delivery charge (2-dp, residual on the last charged
 *    parcel) so the per-parcel nets add up to Total Payable exactly.
 *  - `paid` = COD > 0 (the cash column is the truth); delivered with COD 0 →
 *    `needsPrepaidCheck` (reconcile settles it only if our order is prepaid).
 *  - The footer is checked against the rows; any mismatch rejects the upload.
 */
@Injectable()
export class TcsInvoiceParser implements CourierInvoiceParser {
  readonly courier: CourierType = 'tcs';
  readonly formatName = 'TCS weekly COD statement (.xlsx)';

  async parse(buffer: Buffer, meta?: { filename?: string }): Promise<ParsedInvoice> {
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException(
        'That file could not be read as an Excel workbook. Upload the TCS statement as .xlsx.',
      );
    }
    for (const ws of wb.worksheets) {
      const rows: Cell[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const vals = (row.values as unknown[]).slice(1).map(prim);
        rows.push(vals);
      });
      if (findHeader(rows) >= 0) return parseTcsStatementRows(rows, meta?.filename);
    }
    throw new BadRequestException(
      'This does not look like a TCS statement — no "Consignment Number" column was found.',
    );
  }
}

export type Cell = string | number | Date | null;

/** ExcelJS cell value → primitive (formula results, rich text, hyperlinks). */
function prim(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'boolean') return String(v);
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (o.result !== undefined) return prim(o.result);
    if (typeof o.text === 'string') return o.text;
    if (Array.isArray(o.richText)) {
      return (o.richText as Array<{ text?: string }>).map((r) => r.text ?? '').join('');
    }
  }
  return String(v);
}

const str = (v: Cell | undefined): string =>
  v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v).trim();
const num = (v: Cell | undefined): number => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = Number(str(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const r2 = (n: number) => Math.round(n * 100) / 100;

const CN_HEADER = /^cons[a-z]*(number|no)$/;

function findHeader(rows: Cell[][]): number {
  return rows.findIndex((r) => r.some((c) => CN_HEADER.test(norm(str(c)))));
}

/** Booking date: Excel serial (TCS ships a bare number), a Date, or dd/mm/yyyy. Anchored to noon UTC. */
function toDate(v: Cell | undefined): Date | null {
  if (v instanceof Date) return v;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
  }
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(str(v));
  return m ? new Date(Date.UTC(+m[3], +m[2] - 1, +m[1], 12)) : null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "08_Nov_to_14_Nov_2026" → { label "08Nov-14Nov-2026", end date }. */
export function parseTcsPeriod(raw: string): { label: string; end: Date | null } | null {
  const m = /(\d{1,2})[_\s-]*([a-z]{3})[a-z]*[_\s-]*to[_\s-]*(\d{1,2})[_\s-]*([a-z]{3})[a-z]*[_\s-]*(\d{4})/i.exec(
    raw,
  );
  if (!m) return null;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1, 3).toLowerCase();
  const dd = (s: string) => s.padStart(2, '0');
  const mi = MONTHS.indexOf(m[4].toLowerCase());
  return {
    label: `${dd(m[1])}${cap(m[2])}-${dd(m[3])}${cap(m[4])}-${m[5]}`,
    end: mi >= 0 ? new Date(Date.UTC(+m[5], mi, +m[3], 12)) : null,
  };
}

function isDelivered(status: string): boolean {
  if (!status) return false;
  try {
    return mapTcsStatus(status) === 'delivered';
  } catch {
    return /^delivered$/i.test(status.trim());
  }
}

/** Pure: sheet rows (already primitives) → ParsedInvoice. Unit-tested. */
export function parseTcsStatementRows(rows: Cell[][], filename?: string): ParsedInvoice {
  const h = findHeader(rows);
  if (h < 0) {
    throw new BadRequestException(
      'This does not look like a TCS statement — no "Consignment Number" column was found.',
    );
  }
  const header = rows[h].map((c) => norm(str(c)));
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = header.findIndex((x) => x === n || x.startsWith(n));
      if (i >= 0) return i;
    }
    return -1;
  };
  const cCn = header.findIndex((x) => CN_HEADER.test(x));
  const cRef = col('customerreference', 'reference', 'refno');
  const cDate = col('bookingdate');
  const cName = col('consginee', 'consignee');
  const cDest = col('destination');
  const cPeriod = col('paymentperiod');
  const cStatus = col('deliverystatus', 'status');
  const cCod = col('codamount', 'cod');
  const cShip = col('shippingchg', 'shippingcharges', 'shipping', 'dc');
  const cAccount = col('customername');
  for (const [label, i] of [
    ['Delivery Status', cStatus],
    ['COD Amount', cCod],
    ['Shipping Chg', cShip],
  ] as const) {
    if (i < 0) throw new BadRequestException(`The TCS statement has no "${label}" column.`);
  }

  type Raw = ParsedInvoiceLine & { charge: number };
  const lines: Raw[] = [];
  const footer = new Map<string, number>();
  const accounts = new Set<string>();
  let period = '';
  const seen = new Set<string>();

  for (const row of rows.slice(h + 1)) {
    const cn = str(row[cCn]);
    if (!cn) {
      // Footer: a label in the status column with its value in the COD column.
      const label = norm(str(row[cStatus]));
      if (label) footer.set(label, num(row[cCod]));
      continue;
    }
    if (seen.has(cn)) {
      throw new BadRequestException(`Consignment ${cn} appears twice in the TCS statement.`);
    }
    seen.add(cn);
    const status = str(row[cStatus]);
    const cod = num(row[cCod]);
    const charge = num(row[cShip]);
    const delivered = isDelivered(status);
    const paid = cod > 0;
    if (cAccount >= 0 && str(row[cAccount])) accounts.add(str(row[cAccount]));
    if (!period && cPeriod >= 0) period = str(row[cPeriod]);
    lines.push({
      trackingNumber: cn,
      clientOrderId: cRef >= 0 ? str(row[cRef]).replace(/^#/, '') || null : null,
      status: status || null,
      paid,
      ...(delivered && !paid ? { needsPrepaidCheck: true } : {}),
      codAmount: cod,
      shippingCharge: charge,
      fuelSurcharge: 0,
      gst: 0,
      sst: 0,
      wht: 0,
      netTotal: 0,
      city: cDest >= 0 ? str(row[cDest]) || null : null,
      customerName: cName >= 0 ? str(row[cName]).replace(/\s+/g, ' ') || null : null,
      qty: null,
      createdAt: cDate >= 0 ? toDate(row[cDate]) : null,
      charge,
    });
  }
  if (!lines.length) {
    throw new BadRequestException('No parcels were found in that TCS statement.');
  }
  if (accounts.size > 1) {
    throw new BadRequestException(
      `This TCS file has parcels for several businesses (${[...accounts].join(', ')}). ` +
        `Ask TCS for a statement of your business only.`,
    );
  }

  const foot = (re: RegExp): number | null => {
    for (const [k, v] of footer) if (re.test(k)) return v;
    return null;
  };
  const fTotalCod = foot(/^totalcod/);
  const fDc = foot(/^totaldc|deliverycharge/);
  const fFuel = foot(/fuel/) ?? 0;
  const fTax = foot(/tax/) ?? 0;
  const fPayable = foot(/payable/);

  const codCollected = r2(lines.reduce((s, l) => s + l.codAmount, 0));
  const shipping = r2(lines.reduce((s, l) => s + l.charge, 0));
  const mismatch = (what: string, rowsSum: number, printed: number) =>
    new BadRequestException(
      `The TCS statement doesn't add up: the parcels' ${what} is Rs ${rowsSum.toLocaleString('en-US')} ` +
        `but the sheet's total says Rs ${printed.toLocaleString('en-US')}. Nothing was saved — check the file with TCS.`,
    );
  if (fTotalCod !== null && Math.abs(fTotalCod - codCollected) > 1) {
    throw mismatch('COD', codCollected, fTotalCod);
  }
  if (fDc !== null && Math.abs(fDc - shipping) > 1) throw mismatch('delivery charges', shipping, fDc);

  // Spread the week-level fuel + Govt tax over the charged parcels.
  const spread = (total: number, set: (l: Raw, v: number) => void) => {
    const charged = lines.filter((l) => l.charge > 0);
    if (!total || !charged.length || shipping <= 0) return;
    let left = r2(total);
    charged.forEach((l, i) => {
      const v = i === charged.length - 1 ? left : r2((total * l.charge) / shipping);
      set(l, v);
      left = r2(left - v);
    });
  };
  spread(fFuel, (l, v) => (l.fuelSurcharge = v));
  spread(fTax, (l, v) => (l.gst = v));
  for (const l of lines) l.netTotal = r2(l.codAmount - l.shippingCharge - l.fuelSurcharge - l.gst);

  const fuel = r2(lines.reduce((s, l) => s + l.fuelSurcharge, 0));
  const tax = r2(lines.reduce((s, l) => s + l.gst, 0));
  // Fuel/tax with no charged parcel to carry them stay settlement-level.
  const unallocated = r2(fFuel + fTax - fuel - tax);
  const deductions = r2(shipping + fuel + tax + unallocated);
  const netPayable = r2(codCollected - deductions);
  if (fPayable !== null && Math.abs(fPayable - netPayable) > 1) {
    throw mismatch('net (COD − charges − fuel − tax)', netPayable, fPayable);
  }

  const p = parseTcsPeriod(period) ?? parseTcsPeriod(filename ?? '');
  const out: ParsedInvoiceLine[] = lines.map(({ charge: _c, ...l }) => l);
  return {
    invoiceNumber: p ? `TCS-${p.label}` : null,
    reportDate: p?.end ?? null,
    currency: 'PKR',
    lines: out,
    totals: {
      rows: out.length,
      paidRows: out.filter((l) => l.paid).length,
      codCollected,
      shipping,
      fuel,
      tax,
      deductions,
      netPayable,
    },
  };
}
