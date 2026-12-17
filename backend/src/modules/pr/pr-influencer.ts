import type { PrismaService } from '../../prisma/prisma.service';
import { canonContactPhone } from '../../common/utils/contact-phone';
import { influencerKey } from './pr.util';

/** Shape the influencer upsert reads from (submission or send). */
export type InfluencerSeed = {
  influencer_name?: string;
  name?: string;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  address?: string | null;
  instagram?: string | null;
  tiktok?: string | null;
  follower_count?: number | null;
};

/**
 * Dedup keys for a seed: the canonical one (phone in international digits) and
 * the legacy one (raw digits) so profiles created before phones were
 * canonicalised still match.
 */
export function influencerKeys(seed: InfluencerSeed, iso = 'PK'): string[] {
  const legacy = influencerKey(seed);
  const canonPhone = canonContactPhone(seed.phone, iso);
  const canon = influencerKey({ ...seed, phone: canonPhone || seed.phone });
  return [...new Set([canon, legacy].filter(Boolean))];
}

/**
 * Create-or-link an influencer profile, deduped by phone → Instagram → email.
 * Fills blank profile fields but never overwrites manual edits. Shared by the
 * PR module and the WhatsApp verify hook (inbox module). Returns the id, or
 * null when the seed has no identity.
 */
export async function upsertInfluencerRow(
  prisma: PrismaService,
  companyId: number,
  seed: InfluencerSeed,
  opts: { bumpPackage?: boolean; iso?: string } = {},
): Promise<number | null> {
  const keys = influencerKeys(seed, opts.iso);
  if (!keys.length) return null;
  const name = (seed.name || seed.influencer_name || 'Influencer').trim();

  const existing = await prisma.prInfluencer.findFirst({
    where: { company_id: companyId, dedup_key: { in: keys } },
    orderBy: { id: 'asc' },
  });

  if (!existing) {
    try {
      const created = await prisma.prInfluencer.create({
        data: {
          company_id: companyId,
          dedup_key: keys[0],
          name,
          phone: seed.phone ?? null,
          email: seed.email ?? null,
          city: seed.city ?? null,
          address: seed.address ?? null,
          instagram: seed.instagram ?? null,
          tiktok: seed.tiktok ?? null,
          follower_count: seed.follower_count ?? null,
          packages_count: opts.bumpPackage ? 1 : 0,
          last_package_at: opts.bumpPackage ? new Date() : null,
        },
      });
      return created.id;
    } catch (e) {
      // Two submissions raced on the same key: link to the winner.
      if ((e as { code?: string })?.code !== 'P2002') throw e;
      const winner = await prisma.prInfluencer.findFirst({
        where: { company_id: companyId, dedup_key: { in: keys } },
        select: { id: true },
      });
      return winner?.id ?? null;
    }
  }

  const fill: Record<string, unknown> = {};
  const maybe = (field: keyof InfluencerSeed, col: string) => {
    const val = seed[field];
    if (val != null && val !== '' && (existing as Record<string, unknown>)[col] == null) fill[col] = val;
  };
  maybe('phone', 'phone');
  maybe('email', 'email');
  maybe('city', 'city');
  maybe('address', 'address');
  maybe('instagram', 'instagram');
  maybe('tiktok', 'tiktok');
  maybe('follower_count', 'follower_count');
  if (opts.bumpPackage) {
    fill.packages_count = { increment: 1 };
    fill.last_package_at = new Date();
  }
  if (Object.keys(fill).length) {
    await prisma.prInfluencer.update({ where: { id: existing.id }, data: fill });
  }
  return existing.id;
}
