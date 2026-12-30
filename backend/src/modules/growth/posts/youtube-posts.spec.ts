import { demandGenOps, freeName, gAdState, videoAdOp, videoTitle, YoutubeRunInput, youtubeRunProblems, ytDescription, ytHeadline } from './youtube-posts';

const item = { postId: 1, url: 'https://shop.pk/a', headline: 'Peanut butter crunch', description: 'Made in Lahore' };
const base: YoutubeRunInput = { accountId: 1, items: [item], mode: 'campaign', name: 'Jan', goal: 'sales', budget: 2000, businessName: 'Shop', logo: 'shop' };

describe('texts', () => {
  it('headline = first line, no emoji, no !, 40 characters', () => {
    expect(ytHeadline('🎉\nNew bar is here!!! 🍫\nmore')).toBe('New bar is here');
    expect(ytHeadline('word '.repeat(20)).length).toBeLessThanOrEqual(40);
    expect(ytHeadline(null)).toBe('');
    expect(ytDescription('a\nb 🎉')).toBe('a b');
  });
  it('video titles never carry < or > and are never empty', () => {
    expect(videoTitle('<b>Hi</b>')).toBe('bHi/b');
    expect(videoTitle('🎉')).toBe('Video');
  });
});

describe('checks', () => {
  it('a good request passes', () => {
    expect(youtubeRunProblems(base, 1400, 'PKR')).toEqual([]);
    expect(youtubeRunProblems({ ...base, logo: 'customers/12/assets/34', mode: 'existing', adsetId: '5' })).toEqual([]);
  });
  it('says what is wrong', () => {
    expect(youtubeRunProblems({ ...base, budget: 1000 }, 1400, 'PKR')).toEqual(['Google needs a daily budget of at least 1,400 PKR.']);
    expect(youtubeRunProblems({ ...base, items: [{ ...item, headline: 'Wow!' }] })).toHaveLength(1);
    expect(youtubeRunProblems({ ...base, items: [{ ...item, headline: 'x'.repeat(41) }] })).toHaveLength(1);
    expect(youtubeRunProblems({ ...base, items: [{ ...item, description: 'hi 🎉' }] })).toHaveLength(1);
    expect(youtubeRunProblems({ ...base, logo: 'https://x' })).toEqual(['Pick a square logo.']);
    expect(youtubeRunProblems({ ...base, businessName: ' ' })).toEqual(['Add the business name.']);
    expect(youtubeRunProblems({ ...base, mode: 'existing' })).toEqual(['Pick an ad group.']);
  });
});

describe('what a Google ad is doing', () => {
  const on = { ad: 'ENABLED', group: 'ENABLED', campaign: 'ENABLED', approval: 'APPROVED', review: 'REVIEWED' };
  it('needs all three switches and the review', () => {
    expect(gAdState(on)).toBe('live');
    expect(gAdState({ ...on, approval: 'APPROVED_LIMITED' })).toBe('live');
    expect(gAdState({ ...on, campaign: 'PAUSED' })).toBe('off');
    expect(gAdState({ ...on, approval: 'UNKNOWN', review: 'REVIEW_IN_PROGRESS' })).toBe('review');
    expect(gAdState({ ...on, approval: 'DISAPPROVED', campaign: 'PAUSED' })).toBe('rejected');
    expect(gAdState({ ...on, ended: true })).toBe('ended');
  });
});

describe('what is sent to Google', () => {
  const ops = demandGenOps('12', { name: 'Jan 🎉', budgetMicros: '2000000000', goal: 'sales', geoId: '2586', languageIds: ['1000', '1041'], stamp: 7 }) as Array<Record<string, { create: Record<string, unknown> }>>;
  it('is all switched off', () => {
    expect(ops[1].campaignOperation.create).toMatchObject({ status: 'PAUSED', advertisingChannelType: 'DEMAND_GEN', maximizeConversions: {}, name: 'Jan' });
    expect(ops[2].adGroupOperation.create.status).toBe('PAUSED');
    expect((videoAdOp('g', { name: 'a', url: 'u', headline: 'h', description: 'd', businessName: 'b', videoAsset: 'v', logoAsset: 'l' }) as { adGroupAdOperation: { create: { status: string } } }).adGroupAdOperation.create.status).toBe('PAUSED');
  });
  it('uses the name as typed, and a number only when it is taken', () => {
    expect(freeName('Winter sale 🎉', ['Other'])).toBe('Winter sale');
    expect(freeName('Winter sale', ['winter SALE '])).toBe('Winter sale (2)');
    expect(freeName('Winter sale', ['Winter sale', 'Winter sale (2)'])).toBe('Winter sale (3)');
  });
  it('puts country and languages on the ad group, never on the campaign', () => {
    expect(ops.filter((o) => o.adGroupCriterionOperation)).toHaveLength(3);
    expect(JSON.stringify(ops)).not.toContain('campaignCriterion');
  });
  it('visits = most clicks for the budget', () => {
    const t = demandGenOps('12', { name: 'x', budgetMicros: '1', goal: 'traffic', geoId: '1', languageIds: [], stamp: 1 }) as Array<Record<string, { create: Record<string, unknown> }>>;
    expect(t[1].campaignOperation.create).toHaveProperty('targetSpend');
    expect(t[1].campaignOperation.create).not.toHaveProperty('maximizeConversions');
  });
});
