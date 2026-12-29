// Growth > Posts: invented posts. Set POSTS_IMG to a folder holding 0.jpg … 11.jpg to see photos.
import { existsSync, readFileSync } from 'node:fs';

const DIR = process.env.POSTS_IMG;
const img = (i) => (DIR && existsSync(`${DIR}/${i}.jpg`) ? `data:image/jpeg;base64,${readFileSync(`${DIR}/${i}.jpg`).toString('base64')}` : null);
const T = [
  ['Peanut butter crunch, 20g protein', 'reel', 1, 3.4, 'saves'], ['Three bars. Zero nonsense.', 'photo', 4, 1.3, 'saves'], ['Breakfast sorted in 30 seconds', 'reel', 5, 2.2, 'saves'],
  ['Build your own box', 'photo', 14, 1.6, 'saves'], ['What is in your gym bag?', 'photo', 12, 1.9, 'saves'], ['Honey and almond, baked today', 'reel', 2, 2.9, 'shares'],
  ['Six flavours. Pick one.', 'carousel', 17, 2.2, 'shares'], ['Five minute parfait', 'reel', 3, 2.7, 'saves'], ['4 pm slump, meet dark chocolate', 'reel', 9, 3.1, 'reach'],
  ['Lunchbox swaps kids say yes to', 'photo', 8, 2.5, 'saves'], ['60g for the bag, 200g for home', 'photo', 11, 0.9, 'reach'], ['Road trip snack check', 'reel', 6, 1.7, 'shares'],
];
const AD = { 3: ['live', 's2', 5.1, 9200], 4: ['live', 's3', 4.2, 31000], 6: ['live', 's4', 1.4, 22400], 8: ['live', 's1', 4.4, 48600], 9: ['live', 's5', 3.3, 14100], 2: ['rejected', 's1', 0, 0] };
let made = false;
const ad = (i, on = true) => ({ id: `a${i}`, name: T[i][0], thumb: img(i), on, state: on ? 'live' : 'off', roas: AD[i]?.[2] || null, spend: AD[i]?.[3] || 0, postId: i + 1 });
const set = (id, name, bud, i, o = {}) => ({ id, name, on: true, dailyBudget: bud, website: true, roas: AD[i][2], spend: AD[i][3], orders: 40, tired: false, ads: [ad(i)], ...o });
const page = () => ({
  accounts: [{ id: 1, name: 'Meher Lane main' }, { id: 2, name: 'Meher Lane UAE' }],
  account: { id: 1, name: 'Meher Lane main', currency: 'PKR', username: 'meherlane', syncedAt: new Date(Date.now() - 6e5).toISOString(), error: null },
  currency: 'PKR', bestSetId: 's1',
  posts: T.map((t, i) => {
    const a = AD[i];
    const n = { saves: 214 - i * 9, shares: 90 - i * 3, reach: 18400 - i * 700, comments: 41, likes: 960 - i * 31 };
    const lift = { saves: 1.4, shares: 1.2, reach: 1.1, comments: 1, likes: 1.1, [t[4]]: t[3] };
    return { id: i + 1, kind: t[1], caption: `${t[0]}\nMade in Lahore, in small batches.`, permalink: 'https://www.instagram.com/p/x/', thumb: img(i), postedAt: new Date(Date.now() - t[2] * 864e5).toISOString(), numbers: n, lift,
      best: { metric: t[4], times: t[3] }, boostable: i === 11 ? false : true, skipped: false, state: a ? a[0] : 'none',
      ads: a ? [{ id: `a${i}`, state: a[0], note: a[0] === 'rejected' ? 'Personal health: the ad must not promise a health result.' : null, adset: 'New people, big cities', campaign: 'Winter sales', spend: a[3], net: a[3] * a[2], orders: 30 }] : [], spend: a?.[3] || 0, roas: a?.[2] || null };
  }),
  campaigns: [
    { id: 'c1', name: 'Winter sales', on: true, objective: 'OUTCOME_SALES', sharedBudget: true, dailyBudget: 6000, roas: 4.6, spend: 57800, canAddSet: true, isNew: false, sets: [set('s1', 'New people, big cities', null, 8, made ? { ads: [ad(8), ad(0, false)] } : {}), set('s2', 'Bought before', null, 3)] },
    { id: 'c2', name: 'Bars all year', on: true, objective: 'OUTCOME_SALES', sharedBudget: false, dailyBudget: null, roas: 2.9, spend: 53400, canAddSet: true, isNew: false, sets: [set('s3', 'Gym and fitness', 3500, 4), set('s4', 'Similar to my buyers', 2500, 6, { tired: true })] },
    { id: 'c3', name: 'Chats from parents', on: true, objective: 'OUTCOME_ENGAGEMENT', sharedBudget: true, dailyBudget: 2000, roas: 3.3, spend: 14100, canAddSet: false, isNew: false, sets: [set('s5', 'Parents, Lahore and Karachi', null, 9, { website: false })] },
  ],
});

export default (u, ctx) => {
  if (!u.pathname.startsWith('/api/growth/posts')) return undefined;
  if (u.pathname === '/api/growth/posts') return page();
  if (u.pathname === '/api/growth/posts/options') return { pixels: [{ id: '9', name: 'Meher Lane pixel' }], riskyCities: [{ key: '1', name: 'Quetta', rate: 0.38, lostMonthly: 1 }, { key: '2', name: 'Sukkur', rate: 0.33, lostMonthly: 1 }], audiences: [{ id: '5', name: 'Bought in 180 days', lookalike: false }, { id: '6', name: 'Lookalike 1% buyers', lookalike: true }], defaultUrl: 'https://meherlane.pk' };
  if (u.pathname === '/api/growth/posts/run') { made = true; return { logId: 1, campaignId: 'c1', adsetId: 's1', ads: [{ postId: 1, adId: 'a0' }], failed: [], watching: true }; }
  return ctx?.method ? { ok: true, started: true } : undefined;
};
