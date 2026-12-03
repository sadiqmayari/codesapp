import * as bwipjs from 'bwip-js';
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { pdfSafe } from './rapidxpk-slip.util';

/**
 * TCS "GOODS LOAD SHEET" in TCS's own portal format (TCS has no loadsheet API,
 * so CodesApp draws it from its own data — layout copied from a real
 * LoadSheetPrint.pdf): header (sheet no + Code128), customer / account /
 * booking date / run time, the parcel table (Sr · Flyer · Consignment ·
 * Cust.Ref · Destination · Weight · Pieces · COD), a COD total, the standard
 * disclaimer and the Customer / TCS pick-up staff sign-off block.
 */

export interface TcsLoadsheetRow {
  consignment: string;
  ref: string;
  destination: string;
  weight: number;
  pieces: number;
  cod: number;
}

export interface TcsLoadsheetData {
  sheetNo: string;
  customerName: string;
  accountNo: string;
  bookingDate: string; // "Nov 02, 2026"
  runTime: string; // "Dec 03, 2026 06:19 PM"
  rows: TcsLoadsheetRow[];
}

/** Destination column: TCS city code when it looks like one, else the city name. */
export function tcsDestination(code: string | null | undefined, city: string | null | undefined): string {
  const c = String(code ?? '').trim();
  if (c && c.length <= 5) return c.toUpperCase();
  return String(city ?? c).trim().toUpperCase() || '-';
}

/** Weight as TCS prints it: 0.5 / 1 / 1.25 (no trailing zeros). */
export function fmtWeight(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function totalCod(rows: TcsLoadsheetRow[]): number {
  return Math.round(rows.reduce((a, r) => a + (Number(r.cod) || 0), 0));
}

const A4 = { w: 595.28, h: 841.89 };
const M = 62;
const INK = rgb(0, 0, 0);
const RED = rgb(0.84, 0.07, 0.11);

const clip = (s: string, w: number, f: PDFFont, size: number): string => {
  let t = pdfSafe(s);
  while (t.length && f.widthOfTextAtSize(t, size) > w) t = t.slice(0, -1);
  return t;
};

function drawLogo(page: PDFPage, x: number, y: number, bold: PDFFont): void {
  // Red slanted "TCS" wordmark (no image dependency).
  page.drawText('TCS', { x, y, size: 26, font: bold, color: RED });
}

export async function buildTcsLoadsheetPdf(d: TcsLoadsheetData): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const boldItalic = await doc.embedFont(StandardFonts.HelveticaBoldOblique);
  const usable = A4.w - M * 2;

  let barcode: Awaited<ReturnType<PDFDocument['embedPng']>> | null = null;
  try {
    const png = await bwipjs.toBuffer({
      bcid: 'code128',
      text: d.sheetNo,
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
    { title: 'Sr. #', w: 0.07 },
    { title: 'Flyer #', w: 0.14 },
    { title: 'Consignment #', w: 0.175 },
    { title: 'Cust.Ref. #', w: 0.145 },
    { title: 'Destination', w: 0.135 },
    { title: 'Weight', w: 0.1 },
    { title: 'Pieces', w: 0.085 },
    { title: 'COD Amount', w: 0.15 },
  ].map((c) => ({ ...c, w: c.w * usable }));
  const xs: number[] = [];
  let acc = M;
  for (const c of cols) {
    xs.push(acc);
    acc += c.w;
  }
  const FS = 8.5;
  const ROW = 16.5;
  const PAD = 4;

  let page = doc.addPage([A4.w, A4.h]);
  let y = A4.h - 50;

  // ── Header ──
  drawLogo(page, M, y - 22, boldItalic);
  const title = 'GOODS LOAD SHEET';
  page.drawText(title, { x: A4.w / 2 - bold.widthOfTextAtSize(title, 11) / 2 + 10, y: y - 12, size: 11, font: bold, color: INK });
  const sn = pdfSafe(d.sheetNo);
  page.drawText(sn, { x: A4.w - M - font.widthOfTextAtSize(sn, 9), y: y - 10, size: 9, font, color: INK });
  if (barcode) {
    const bw = 140;
    const bh = 22;
    page.drawImage(barcode, { x: A4.w - M - bw, y: y - 40, width: bw, height: bh });
  }
  y -= 56;

  const info: Array<[string, string]> = [
    ['Customer Name:', d.customerName],
    ['TCS Account #:', d.accountNo],
    ['Booking Date :', d.bookingDate],
    ['Report Run Time:', d.runTime],
  ];
  for (const [k, v] of info) {
    page.drawText(k, { x: M, y, size: 8.5, font: bold, color: INK });
    page.drawText(clip(v || '-', usable / 2, font, 8.5), { x: M + usable * 0.415, y, size: 8.5, font, color: INK });
    y -= 11;
  }
  y -= 14;
  page.drawText('Following Goods/ Shipments have been received.', { x: M, y, size: 8.5, font, color: INK });
  y -= 4;

  const cell = (p: PDFPage, top: number, h: number) => {
    p.drawRectangle({ x: M, y: top - h, width: usable, height: h, borderColor: INK, borderWidth: 0.8 });
    for (let i = 1; i < xs.length; i++) {
      p.drawLine({ start: { x: xs[i], y: top }, end: { x: xs[i], y: top - h }, thickness: 0.8, color: INK });
    }
  };
  const head = () => {
    cell(page, y, ROW);
    cols.forEach((c, i) => page.drawText(c.title, { x: xs[i] + PAD, y: y - 11.5, size: FS, font: bold, color: INK }));
    y -= ROW;
  };
  head();

  d.rows.forEach((r, i) => {
    if (y - ROW < 60) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - 50;
      head();
    }
    cell(page, y, ROW);
    const vals = [
      String(i + 1),
      '',
      r.consignment,
      r.ref,
      r.destination,
      fmtWeight(r.weight),
      String(r.pieces),
      String(Math.round(r.cod)),
    ];
    vals.forEach((v, k) =>
      page.drawText(clip(v, cols[k].w - PAD * 2, font, FS), { x: xs[k] + PAD, y: y - 11.5, size: FS, font, color: INK }),
    );
    y -= ROW;
  });

  // Total (under Destination / Weight columns, like TCS).
  if (y - 20 < 60) {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - 50;
  }
  y -= 13;
  page.drawText('Total', { x: xs[4] + PAD, y, size: 9, font: bold, color: INK });
  page.drawText(String(totalCod(d.rows)), { x: xs[5] + PAD + 6, y, size: 9, font: bold, color: INK });
  y -= 20;

  // ── Disclaimer + sign-off (kept together on one page) ──
  const cust = pdfSafe(d.customerName) || 'The customer';
  const lines = [
    `${cust} is to ensure that the items being handed over to the TCS Pick-up staff are pasted with right address label.`,
    `${cust} will be responsible for the content packed inside the shipment.`,
    `${cust} will ensure the availability of receiver with the required COD amount for hassle free delivery.`,
    'TCS pick-up staff is responsible to ensure that the shipments he receives are properly packed and duly sealed.',
    'TCS pick-up staff is not responsible to pack the shipments and also not responsible for pasting address labels on the shipments.',
    'TCS pick-up staff is only responsible to collect the booked shipments after proper counting.',
    'TCS pick-up staff is also authorized to cross check the booked weight and update the correct weight in system.',
    'Booked weight may vary with invoice/billing weight as our manifested weight will be treated as final weight.',
  ];
  const blockH = 14 + lines.length * 10 + 6 + 160;
  if (y - blockH < 40) {
    page = doc.addPage([A4.w, A4.h]);
    y = A4.h - 50;
  }
  page.drawText('Disclaimer', { x: M, y, size: 9, font: bold, color: RED });
  y -= 12;
  for (const ln of lines) {
    page.drawText('•', { x: M, y, size: 7.5, font, color: INK });
    page.drawText(clip(ln, usable - 8, font, 7.5), { x: M + 7, y, size: 7.5, font, color: INK });
    y -= 10;
  }
  y -= 2;

  // Sign-off table: Customer | TCS PICK-UP STAFF.
  const half = usable / 2;
  const hdrH = 28;
  const rowH = 30;
  const topY = y;
  page.drawRectangle({ x: M, y: topY - hdrH, width: usable, height: hdrH, borderColor: INK, borderWidth: 0.8 });
  page.drawLine({ start: { x: M + half, y: topY }, end: { x: M + half, y: topY - hdrH }, thickness: 0.8, color: INK });
  const ch = (t: string, cx: number) =>
    page.drawText(t, { x: cx - bold.widthOfTextAtSize(t, 11) / 2, y: topY - 18, size: 11, font: bold, color: INK });
  ch('Customer', M + half / 2);
  ch('TCS PICK-UP STAFF', M + half + half / 2);
  const bodyTop = topY - hdrH;
  const bodyH = rowH * 4;
  page.drawRectangle({ x: M, y: bodyTop - bodyH, width: usable, height: bodyH, borderColor: INK, borderWidth: 0.8 });
  const labW = half / 2;
  for (const x of [M + labW, M + half, M + half + labW]) {
    page.drawLine({ start: { x, y: bodyTop }, end: { x, y: bodyTop - bodyH }, thickness: 0.8, color: INK });
  }
  // Left: two tall rows (Name, Sign and Stamp).
  page.drawLine({ start: { x: M, y: bodyTop - rowH * 2 }, end: { x: M + half, y: bodyTop - rowH * 2 }, thickness: 0.8, color: INK });
  page.drawText('Name', { x: M + PAD + 2, y: bodyTop - rowH - 3, size: 8.5, font, color: INK });
  page.drawText('Sign and Stamp', { x: M + PAD + 2, y: bodyTop - rowH * 3 - 3, size: 8.5, font, color: INK });
  // Right: four rows.
  ['Name', 'Courier', 'Signature', 'Date & Time'].forEach((t, i) => {
    if (i > 0) {
      page.drawLine({
        start: { x: M + half, y: bodyTop - rowH * i },
        end: { x: M + usable, y: bodyTop - rowH * i },
        thickness: 0.8,
        color: INK,
      });
    }
    page.drawText(t, { x: M + half + PAD + 2, y: bodyTop - rowH * i - 18, size: 8.5, font, color: INK });
  });

  return Buffer.from(await doc.save());
}
