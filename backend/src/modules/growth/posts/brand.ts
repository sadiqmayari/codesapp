/** The value used most, or null when nothing was used. Ties go to the first seen. */
export function mostUsed(ids: Array<string | null | undefined>): string | null {
  const n = new Map<string, number>();
  for (const id of ids) if (id) n.set(id, (n.get(id) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
