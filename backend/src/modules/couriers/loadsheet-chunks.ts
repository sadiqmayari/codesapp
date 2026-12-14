/**
 * Chunked courier loadsheets (Leopards, Dec-2026).
 *
 * Leopards renders a loadsheet PDF at ~1 s per parcel and its gateway cuts the
 * request after 60–90 s, so a sheet above ~55 parcels can NEVER be downloaded
 * through the API (8208822, 214 parcels, 2026-12-14). A big manifest is
 * therefore split into several Leopards loadsheets of `size` parcels; their
 * numbers are stored comma-separated in `loadsheet_batches.courier_loadsheet_id`
 * and their PDFs (Leopards' own) are merged into ONE row/PDF.
 *
 * Pure + unit-tested (loadsheet-chunks.spec.ts).
 */

/** Deterministic chunks: tracking numbers sorted, then cut into `size` pieces.
 *  Sorting keeps the split identical across job retries, so a retry can skip
 *  the chunks it already created (their ids are stored in order). */
export function chunkTrackingNumbers(tns: string[], size: number): string[][] {
  const sorted = [...new Set(tns.filter(Boolean))].sort();
  if (!size || size <= 0 || sorted.length <= size) return sorted.length ? [sorted] : [];
  const out: string[][] = [];
  for (let i = 0; i < sorted.length; i += size) out.push(sorted.slice(i, i + size));
  return out;
}

/** "8208822, 8210173" → ['8208822','8210173']; null/'' → []. */
export function splitLoadsheetIds(value: string | null | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinLoadsheetIds(ids: string[]): string {
  return ids.filter(Boolean).join(',');
}

/** Prisma `where` fragments matching a batch whose id list contains `id`. */
export function loadsheetIdMatchers(id: string): Array<Record<string, unknown>> {
  return [
    { courier_loadsheet_id: id },
    { courier_loadsheet_id: { startsWith: `${id},` } },
    { courier_loadsheet_id: { endsWith: `,${id}` } },
    { courier_loadsheet_id: { contains: `,${id},` } },
  ];
}
