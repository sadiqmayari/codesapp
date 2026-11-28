/**
 * What an approved WhatsApp template needs at send time, read from the
 * template's stored Meta `content` (components array). Pure + unit-tested
 * (template-components.spec.ts). Used by the inbox template send so a template
 * with a media header, header variables or a dynamic URL button is not
 * rejected by Meta (132000 / 132012 / 131008).
 */
type Comp = Record<string, unknown>;

export type HeaderFormat = 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'LOCATION' | null;

export interface TemplateNeeds {
  /** Highest {{n}} in the BODY (the number of body values Meta expects). */
  bodyCount: number;
  headerFormat: HeaderFormat;
  /** Highest {{n}} in a TEXT header. */
  headerTextCount: number;
  /** Meta's sample media URL for a media header (often still fetchable). */
  headerExample: string | null;
}

function comps(content: unknown): Comp[] {
  const c = (content as { components?: unknown })?.components;
  return Array.isArray(c) ? (c as Comp[]) : [];
}

function find(list: Comp[], type: string): Comp | undefined {
  return list.find((c) => String(c?.type ?? '').toUpperCase() === type);
}

function maxPlaceholder(text: unknown): number {
  if (typeof text !== 'string') return 0;
  let max = 0;
  for (const m of text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)) max = Math.max(max, Number(m[1]));
  return max;
}

export function templateNeeds(content: unknown): TemplateNeeds {
  const list = comps(content);
  const header = find(list, 'HEADER');
  const fmt = header ? String(header.format ?? 'TEXT').toUpperCase() : null;
  const example = (header?.example as { header_handle?: unknown; header_url?: unknown } | undefined) ?? {};
  const handle = Array.isArray(example.header_handle) ? example.header_handle[0] : example.header_url;
  return {
    bodyCount: maxPlaceholder(find(list, 'BODY')?.text),
    headerFormat: (fmt as HeaderFormat) ?? null,
    headerTextCount: fmt === 'TEXT' ? maxPlaceholder(header?.text) : 0,
    headerExample: typeof handle === 'string' && /^https:\/\//.test(handle) ? handle : null,
  };
}

export interface BuildInput {
  /** Body values keyed "1", "2", … */
  variables: Record<string, string>;
  /** Text-header values keyed "1", … */
  headerVariables?: Record<string, string>;
  /** Public https link for an IMAGE / VIDEO / DOCUMENT header. */
  headerMediaUrl?: string | null;
}

export interface BuildResult {
  components: unknown[];
  /** Human list of what is still missing (empty = ready to send). */
  missing: string[];
}

/** Header + body components for a send (URL buttons are added by the caller). */
export function buildHeaderBody(content: unknown, input: BuildInput): BuildResult {
  const needs = templateNeeds(content);
  const components: unknown[] = [];
  const missing: string[] = [];

  if (needs.headerFormat === 'TEXT' && needs.headerTextCount > 0) {
    const params: unknown[] = [];
    for (let i = 1; i <= needs.headerTextCount; i++) {
      const v = (input.headerVariables?.[String(i)] ?? '').trim();
      if (!v) missing.push(`header {{${i}}}`);
      params.push({ type: 'text', text: v });
    }
    components.push({ type: 'header', parameters: params });
  } else if (
    needs.headerFormat === 'IMAGE' ||
    needs.headerFormat === 'VIDEO' ||
    needs.headerFormat === 'DOCUMENT'
  ) {
    const link = (input.headerMediaUrl ?? '').trim() || needs.headerExample;
    if (!link) {
      missing.push(`header ${needs.headerFormat.toLowerCase()}`);
    } else {
      const kind = needs.headerFormat.toLowerCase();
      components.push({ type: 'header', parameters: [{ type: kind, [kind]: { link } }] });
    }
  }

  // Body: exactly the placeholders the template has, in order. Extra keys are
  // ignored (a mismatch is rejected by Meta as 132000).
  const bodyCount = Math.max(
    needs.bodyCount,
    // Templates stored without component text: fall back to what was given.
    needs.bodyCount === 0 ? Object.keys(input.variables).filter((k) => /^\d+$/.test(k)).length : 0,
  );
  if (bodyCount > 0) {
    const params: unknown[] = [];
    for (let i = 1; i <= bodyCount; i++) {
      const v = (input.variables[String(i)] ?? '').trim();
      if (!v) missing.push(`body {{${i}}}`);
      params.push({ type: 'text', text: v });
    }
    components.push({ type: 'body', parameters: params });
  }
  return { components, missing };
}
