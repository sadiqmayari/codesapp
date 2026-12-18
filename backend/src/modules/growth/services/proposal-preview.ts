import { AdManageService } from './ad-manage.service';
import { ProposedChange, startsSpend } from '../explore/proposal';

export type PreviewItem = Awaited<ReturnType<AdManageService['preview']>>['items'][number];

export interface AskProposal {
  reason: string;
  changes: ProposedChange[];
  startsSpend: boolean;
  /** AdManageService.preview items (before/after, impact, warnings, per-item error). */
  preview: PreviewItem[];
  /** Changes the platform rules refused (not in `changes`). */
  refused: Array<{ change: ProposedChange; error: string }>;
}

/**
 * Preview each change ON ITS OWN (publish refuses a whole batch when one item
 * is invalid), keep the ones that pass and list the rest as refused. Shared by
 * Ask Growth and Growth rules. Returns null when nothing can be made.
 */
export async function buildProposal(
  manage: AdManageService,
  companyId: number,
  changes: ProposedChange[],
  reason: string,
): Promise<{ proposal: AskProposal | null; refused: AskProposal['refused'] }> {
  const kept: ProposedChange[] = [];
  const items: PreviewItem[] = [];
  const refused: AskProposal['refused'] = [];
  for (const c of changes) {
    try {
      const p = await manage.preview(companyId, [c]);
      const err = p.items.find((i) => i.error)?.error;
      if (err) refused.push({ change: c, error: err });
      else {
        kept.push(c);
        items.push(...p.items);
      }
    } catch (e) {
      refused.push({ change: c, error: (e as Error).message });
    }
  }
  if (!kept.length) return { proposal: null, refused };
  return { proposal: { reason: reason.slice(0, 600), changes: kept, startsSpend: startsSpend(kept), preview: items, refused }, refused };
}
