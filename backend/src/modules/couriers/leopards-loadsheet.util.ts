import * as bwipjs from 'bwip-js';
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { winAnsiSafe as pdfSafe } from './pdf.util';

/**
 * Leopards "Booked Packets Summary Report" (the loadsheet / challan), drawn by
 * CodesApp from Leopards' OWN loadsheet data (`downloadLoadSheet/format/json`).
 *
 * Why: Leopards' PDF for a loadsheet = one airway bill per parcel + this summary.
 * For a big sheet (214 parcels, Sois 2026-12-14) their server can't render it
 * inside its 90 s gateway and answers 502 every time — the sheet existed (number
 * allotted, parcels on it) but no PDF ever came. The JSON for the same sheet
 * answers in ~3 s, so we print the summary ourselves in Leopards' layout (copied
 * from a real Leopards PDF). Airway bills are printed separately (labels).
 */

export interface LeopardsLoadsheetRow {
  cn: string;
  destination: string;
  shipper: string;
  pieces: number;
  consignee: string;
  orderId: string;
  weight: number;
  cod: number;
}

export interface LeopardsLoadsheetData {
  challan: string;
  companyName: string;
  pickupDate: string; // "2026-12-14"
  printedOn: string; // "14/12/2026"
  handedOverCode: string;
  handedOverName: string;
  rows: LeopardsLoadsheetRow[];
}

const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Leopards loadsheet JSON (`data[]`) → table rows. Pure. */
export function leopardsRowsFromJson(data: unknown): LeopardsLoadsheetRow[] {
  if (!Array.isArray(data)) return [];
  return data
    .filter((r: any) => r && (r.track_number || r.track_number_short))
    .map((r: any) => ({
      cn: String(r.track_number ?? r.track_number_short),
      destination: String(r.destination_city_id ?? r.destination_city_name ?? '').trim(),
      shipper: String(r.shipment_name_eng ?? '').trim(),
      pieces: Math.max(1, Math.round(num(r.booked_packet_no_piece) || 1)),
      consignee: String(r.consignment_name_eng ?? '').trim(),
      orderId: String(r.booked_packet_order_id ?? '').trim(),
      weight: num(r.booked_packet_weight),
      cod: num(r.booked_packet_collect_amount),
    }));
}

export function leopardsTotals(rows: LeopardsLoadsheetRow[]): { pieces: number; packets: number; cod: number } {
  return {
    pieces: rows.reduce((a, r) => a + r.pieces, 0),
    packets: rows.length,
    cod: Math.round(rows.reduce((a, r) => a + r.cod, 0) * 100) / 100,
  };
}

const A4 = { w: 595.28, h: 841.89 };
const M = 22;
const INK = rgb(0, 0, 0);
const GREY = rgb(0.35, 0.35, 0.35);
const GOLD = rgb(0.85, 0.6, 0.05);

/** Wrap a cell value onto ≤2 lines that fit `w`. */
function wrap2(s: string, w: number, f: PDFFont, size: number): string[] {
  const words = pdfSafe(s).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const t = cur ? `${cur} ${word}` : word;
    if (f.widthOfTextAtSize(t, size) <= w) cur = t;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  const out = lines.slice(0, 2);
  // Hard-clip anything still too wide (a single long word).
  return out.map((l) => {
    let t = l;
    while (t.length && f.widthOfTextAtSize(t, size) > w) t = t.slice(0, -1);
    return t;
  });
}

const money = (n: number) => n.toFixed(2);

export async function buildLeopardsLoadsheetPdf(d: LeopardsLoadsheetData): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const boldItalic = await doc.embedFont(StandardFonts.HelveticaBoldOblique);
  const usable = A4.w - M * 2;

  let barcode: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  try {
    const png = await bwipjs.toBuffer({
      bcid: 'code128',
      text: d.challan,
      scale: 2,
      height: 9,
      includetext: false,
      backgroundcolor: 'FFFFFF',
    } as any);
    barcode = await doc.embedPng(png);
  } catch {
    barcode = null;
  }

  const cols = [
    { title: ['Sr.'], w: 0.05 },
    { title: ['CN #'], w: 0.13 },
    { title: ['Destination'], w: 0.135 },
    { title: ['Shipper Name'], w: 0.135 },
    { title: ['No. of', 'pieces'], w: 0.075 },
    { title: ['Consignee Name'], w: 0.17 },
    { title: ['Order Id'], w: 0.1 },
    { title: ['Weight'], w: 0.08 },
    { title: ['COD', 'Amount'], w: 0.125 },
  ].map((c) => ({ ...c, w: c.w * usable }));
  const xs: number[] = [];
  let acc = M;
  for (const c of cols) {
    xs.push(acc);
    acc += c.w;
  }
  const FS = 7.5;
  const ROW = 22;
  const HEAD = 24;
  const PAD = 3;

  const grid = (p: PDFPage, top: number, h: number) => {
    p.drawRectangle({ x: M, y: top - h, width: usable, height: h, borderColor: INK, borderWidth: 0.6 });
    for (let i = 1; i < xs.length; i++) {
      p.drawLine({ start: { x: xs[i], y: top }, end: { x: xs[i], y: top - h }, thickness: 0.6, color: INK });
    }
  };

  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - 34;

  // ── Header (first page) ──
  const cc = 'Customer Copy';
  page.drawText(cc, { x: A4.w / 2 - bold.widthOfTextAtSize(cc, 10) / 2, y, size: 10, font: bold, color: INK });
  page.drawLine({ start: { x: M, y: y + 14 }, end: { x: A4.w - M, y: y + 14 }, thickness: 0.4, color: GREY });
  y -= 26;
  page.drawText('Leopards', { x: M, y: y - 18, size: 24, font: boldItalic, color: GOLD });
  page.drawText('COURIER', { x: M + 2, y: y - 29, size: 7, font: bold, color: INK });

  const kx = A4.w / 2 + 10;
  const vx = kx + 105;
  page.drawText('Booked Packets Summary Report', { x: kx, y, size: 8.5, font: bold, color: INK });
  const info: Array<[string, string]> = [
    ['Pickup Date', d.pickupDate],
    ['Printed On', d.printedOn],
    ['Challan#', d.challan],
  ];
  let iy = y - 15;
  for (const [k, v] of info) {
    page.drawText(k, { x: kx, y: iy, size: 8, font, color: INK });
    page.drawText(pdfSafe(v), { x: vx, y: iy, size: 8, font, color: INK });
    iy -= 14;
  }
  if (barcode) page.drawImage(barcode, { x: vx, y: iy - 14, width: 120, height: 18 });
  y = iy - 34;

  page.drawText('Client', { x: M, y, size: 8, font, color: INK });
  page.drawText('Company Name:', { x: A4.w / 2 - 110, y, size: 8, font: bold, color: INK });
  page.drawText(pdfSafe(d.companyName), { x: A4.w / 2 - 110 + 64, y, size: 8, font, color: INK });
  y -= 26;
  page.drawText('Handed Over To:', { x: M, y, size: 8, font, color: INK });
  page.drawText('Code:', { x: A4.w / 2 - 110, y: y + 6, size: 8, font: bold, color: INK });
  page.drawText(pdfSafe(d.handedOverCode || '-'), { x: A4.w / 2 - 82, y: y + 6, size: 8, font, color: INK });
  page.drawText('Name:', { x: A4.w / 2 - 110, y: y - 5, size: 8, font: bold, color: INK });
  page.drawText(pdfSafe(d.handedOverName || '-'), { x: A4.w / 2 - 82, y: y - 5, size: 8, font, color: INK });
  y -= 20;

  const head = () => {
    grid(page, y, HEAD);
    cols.forEach((c, i) => {
      c.title.forEach((t, k) =>
        page.drawText(t, { x: xs[i] + PAD, y: y - 10 - k * 9 + (c.title.length === 1 ? -4 : 0), size: FS, font: bold, color: INK }),
      );
    });
    y -= HEAD;
  };
  head();

  d.rows.forEach((r, i) => {
    if (y - ROW < 40) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - 34;
      head();
    }
    grid(page, y, ROW);
    const vals = [
      String(i + 1),
      r.cn,
      r.destination,
      r.shipper,
      String(r.pieces),
      r.consignee,
      r.orderId,
      money(r.weight),
      money(r.cod),
    ];
    vals.forEach((v, k) => {
      const lines = wrap2(v, cols[k].w - PAD * 2, font, FS);
      const off = lines.length > 1 ? -7 : -13;
      lines.forEach((ln, j) =>
        page.drawText(ln, { x: xs[k] + PAD, y: y + off - j * 8.5, size: FS, font, color: INK }),
      );
    });
    y -= ROW;
  });

  const t = leopardsTotals(d.rows);
  const tail: string[] = [
    `Total No. Of Pieces: ${t.pieces}`,
    `Total No. Of Packets: ${t.packets}`,
    `Total COD Amount: ${Math.round(t.cod)}`,
  ];
  for (const line of tail) {
    if (y - 16 < 40) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - 34;
    }
    page.drawRectangle({ x: M, y: y - 16, width: usable, height: 16, borderColor: INK, borderWidth: 0.6 });
    page.drawText(line, { x: M + PAD, y: y - 11, size: 8, font: bold, color: INK });
    y -= 16;
  }

  if (y - 70 < 30) {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - 34;
  }
  y -= 30;
  page.drawText('Client Signature: ____________________________', { x: M, y, size: 8.5, font: bold, color: INK });
  y -= 22;
  page.drawText('Booking Staff Signature: ____________________________', { x: M, y, size: 8.5, font: bold, color: INK });
  y -= 24;
  page.drawText(
    "Printed by CodesApp from Leopards' own loadsheet data (Leopards' server could not render this sheet's PDF).",
    { x: M, y, size: 6.5, font, color: GREY },
  );

  return Buffer.from(await doc.save());
}
