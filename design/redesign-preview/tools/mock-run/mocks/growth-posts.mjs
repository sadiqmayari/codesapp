// Growth > Creatives library: invented posts. Set POSTS_IMG to a folder holding 0.jpg … 11.jpg to see photos.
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
// Category + product type per post, which ones came from Facebook, and what was saved in this run.
const L = [[0, 0], [1, 1], [2, 3], [3, 2], [0, 0], [1, 0], [0, 2], [2, 3], [0, 0], [1, 1], [2, 3], [1, 0]];
const FB = new Set([10, 11]);
const TT = new Set([7]);
const YT = new Set([5]);
// Post id → the apps its video is on.
const GROUPS = { 1: ['instagram', 'tiktok', 'youtube'], 9: ['instagram', 'tiktok'], 3: ['instagram', 'facebook', 'tiktok', 'youtube'] };
let asked = 0;
const LISTS = { categories: [['protein-bars', 'Protein bars'], ['granola-bars', 'Granola bars'], ['cereal', 'Cereal'], ['bundles', 'Bundles']].map(([id, name]) => ({ id, name, words: [] })), types: ['Single bar', '6 pack', 'Variety pack', 'Pouch'].map((name, i) => ({ id: `t${i}`, name, words: [] })) };
const label = (id, i) => ({ id, by: i % 3 ? 'person' : 'caption' });
const VIDEO = DIR && existsSync(`${DIR}/clip.mp4`) ? `data:video/mp4;base64,${readFileSync(`${DIR}/clip.mp4`).toString('base64')}` : null;
let made = false;
const ad = (i, on = true) => ({ id: `a${i}`, name: T[i][0], thumb: img(i), on, state: on ? 'live' : 'off', roas: AD[i]?.[2] || null, spend: AD[i]?.[3] || 0, postId: i + 1 });
const set = (id, name, bud, i, o = {}) => ({ id, name, on: true, dailyBudget: bud, website: true, roas: AD[i][2], spend: AD[i][3], orders: 40, tired: false, ads: [ad(i)], ...o });
const none = { saves: null, shares: null, reach: null, comments: null, likes: null };
const driveFiles = () => [['Eid gift box, final cut\nOrder before Friday for Eid.', 'video', 3, { picked: false, contentId: 12, approved: true }, 'bundles'], ['Peanut butter, close up', 'video', 0, { picked: true, contentId: null, approved: true }, 'protein-bars'], ['Lunchbox flat lay', 'photo', 9, { picked: false, contentId: 13, approved: false }, 'granola-bars']].map(([caption, kind, i, file, cat], k) => ({
  id: 101 + k, source: 'drive', file, alsoOnFacebook: false, instagram: true, track: 'none', category: { id: cat, by: 'caption' }, type: { id: null, by: null }, kind, caption, permalink: 'https://drive.google.com/file/d/x/view', thumb: img(i),
  postedAt: new Date(Date.now() - (k + 1) * 864e5).toISOString(), username: null, numbers: none, lift: none, best: null, boostable: null, skipped: false, state: 'none', ads: [], spend: 0, roas: null, copies: [] }));
const page = () => ({
  accounts: [{ id: 1, name: 'Meher Lane main' }, { id: 2, name: 'Meher Lane UAE' }],
  account: { id: 1, name: 'Meher Lane main', currency: 'PKR', username: 'meherlane', syncedAt: new Date(Date.now() - 6e5).toISOString(), error: null },
  currency: 'PKR', bestSetId: 's1', lists: process.env.NO_LISTS ? { categories: [], types: [] } : LISTS, fromStore: ['Protein bars', 'Granola', 'Gift boxes'],
  posts: [...driveFiles(), ...T.map((t, i) => {
    const a = AD[i];
    const n = { saves: 214 - i * 9, shares: 90 - i * 3, reach: 18400 - i * 700, comments: 41, likes: 960 - i * 31 };
    const lift = { saves: 1.4, shares: 1.2, reach: 1.1, comments: 1, likes: 1.1, [t[4]]: t[3] };
    const track = !a ? 'none' : i === 6 ? 'ended' : a[0] === 'rejected' ? 'error' : 'live';
    if (TT.has(i)) for (const k of Object.keys(n)) n[k] = null;
    if (YT.has(i)) { n.saves = null; n.shares = null; }
    if (FB.has(i)) { n.saves = null; n.reach = null; }
    return { id: i + 1, source: YT.has(i) ? 'youtube' : TT.has(i) ? 'tiktok' : FB.has(i) ? 'facebook' : 'instagram', alsoOnFacebook: i === 0, instagram: i !== 10, track, category: i === 9 ? { id: null, by: null } : label(LISTS.categories[L[i][0]].id, i), type: label(LISTS.types[L[i][1]].id, i), kind: t[1], caption: `${t[0]}\nMade in Lahore, in small batches.`, permalink: 'https://www.instagram.com/p/x/', thumb: img(i), postedAt: new Date(Date.now() - t[2] * 864e5).toISOString(), username: 'meherlane', numbers: n, lift,
      best: TT.has(i) ? null : { metric: t[4], times: t[3], on: 'instagram' }, boostable: i === 11 ? false : true, skipped: false, state: !a ? 'none' : i === 6 ? 'ended' : a[0],
      ads: a ? [{ id: `a${i}`, platform: 'meta', state: a[0], byPicture: i === 8, note: a[0] === 'rejected' ? 'Personal health: the ad must not promise a health result.' : null, adset: 'New people, big cities', campaign: 'Winter sales', spend: a[3], net: a[3] * a[2], orders: 30 }] : [], spend: a?.[3] || 0, roas: a?.[2] || null, copies: [] };
  }).map((p) => (GROUPS[p.id] ? { ...p, copies: GROUPS[p.id].map((source, k) => ({ ...p, id: k ? p.id * 1000 + k : p.id, source, alsoOnFacebook: !k && p.alsoOnFacebook, numbers: source === 'tiktok' ? none : source === 'youtube' ? { ...none, reach: 5200, likes: 88 } : p.numbers, lift: source === 'tiktok' ? none : source === 'youtube' ? { ...none, reach: 1.2, likes: 0.9 } : p.lift, copies: [] })) } : p))],
  defaultUrl: 'https://meherlane.pk',
  tiktok: { accounts: [{ id: 2, name: 'Meher Lane' }], account: { id: 2, name: 'Meher Lane', currency: 'PKR', syncedAt: new Date(Date.now() - 6e5).toISOString(), error: null },
    campaigns: [{ id: 't1', platform: 'tiktok', sales: true, name: 'TikTok winter', on: true, objective: 'WEB_CONVERSIONS', sharedBudget: false, dailyBudget: null, roas: 2.6, spend: 41000, canAddSet: true, isNew: false, sets: [set('g1', 'Snack time', 2000, 6, { ads: [] }), set('g2', 'Old group', 1500, 6, { ads: [] })] }] },
  youtube: { channels: 1, accounts: [{ id: 3, name: 'Meher Lane Google Ads' }], account: { id: 3, name: 'Meher Lane Google Ads', currency: 'PKR', syncedAt: new Date(Date.now() - 6e5).toISOString(), error: null },
    campaigns: [{ id: 'y1', platform: 'google', sales: false, name: 'YouTube always on', on: true, objective: 'DEMAND_GEN', sharedBudget: true, dailyBudget: 3000, roas: 2.2, spend: 38000, canAddSet: true, isNew: false, sets: [set('yg1', 'People in Pakistan', null, 6, { ads: [] })] }] },
  drive: { ready: true, connected: true },
  making: [],
  otherAds: { count: 6, spend: 184500 },
  campaigns: [
    { id: 'c1', name: 'Winter sales', on: true, objective: 'OUTCOME_SALES', sharedBudget: true, dailyBudget: 6000, roas: 4.6, spend: 57800, canAddSet: true, isNew: false, sets: [set('s1', 'New people, big cities', null, 8, made ? { ads: [ad(8), ad(0, false)] } : {}), set('s2', 'Bought before', null, 3)] },
    { id: 'c2', name: 'Bars all year', on: true, objective: 'OUTCOME_SALES', sharedBudget: false, dailyBudget: null, roas: 2.9, spend: 53400, canAddSet: true, isNew: false, sets: [set('s3', 'Gym and fitness', 3500, 4), set('s4', 'Similar to my buyers', 2500, 6, { tired: true })] },
    { id: 'c3', name: 'Chats from parents', on: true, objective: 'OUTCOME_ENGAGEMENT', sharedBudget: true, dailyBudget: 2000, roas: 3.3, spend: 14100, canAddSet: false, isNew: false, sets: [set('s5', 'Parents, Lahore and Karachi', null, 9, { website: false })] },
  ],
});

export default (u, ctx) => {
  if (/^\/api\/growth\/ads\/[^/]+\/play$/.test(u.pathname)) return { url: VIDEO, embed: null, preview: null };
  if (!u.pathname.startsWith('/api/growth/posts')) return undefined;
  if (/\/play$/.test(u.pathname)) return u.pathname.includes('/6/') ? { url: null, embed: 'https://www.youtube.com/embed/aqz-KE-bpKQ?autoplay=1&rel=0', preview: null } : { url: VIDEO, embed: null, preview: null };
  if (u.pathname === '/api/growth/posts/places') return u.searchParams.get('adsetId') === 's2' ? { facebook: false, instagram: true } : { facebook: true, instagram: true };
  if (u.pathname === '/api/growth/posts') return page();
  if (u.pathname === '/api/growth/posts/tiktok/options') return { pixels: [{ id: '5', name: 'Meher Lane TikTok pixel' }], identities: [{ id: 'i0', name: 'Hina M' }, { id: 'i1', name: 'Meher Lane' }], smartGroups: ['g1'], location: { id: '1168579', name: 'Pakistan' }, minDaily: 1000, warnings: [] };
  if (u.pathname === '/api/growth/posts/tiktok/run') return { logId: 9 };
  if (u.pathname === '/api/growth/posts/youtube/options') return { logos: [{ id: 'customers/1/assets/2', url: img(6) }], shopLogo: img(4), logo: 'customers/1/assets/2', businessName: 'Meher Lane', countsOrders: true, country: 'Pakistan', minDaily: 1410, warnings: [] };
  if (u.pathname === '/api/growth/posts/youtube/run') return { logId: 9 };
  if (u.pathname === '/api/growth/posts/run/9') return asked++ ? { result: 'ok', error: null, ads: [{ postId: 1, adId: 'x' }], failed: [] } : { result: 'pending', error: null, ads: [], failed: [] };
  if (u.pathname === '/api/growth/posts/options') return { pages: [{ id: '1', name: 'Meher Lane' }, { id: '2', name: 'Meher Lane Gifts' }], pixels: [{ id: '8', name: 'Other shop pixel' }, { id: '9', name: 'Meher Lane pixel' }], pixelId: '9', riskyCities: [{ key: '1', name: 'Quetta', rate: 0.38, lostMonthly: 1 }, { key: '2', name: 'Sukkur', rate: 0.33, lostMonthly: 1 }], audiences: [{ id: '5', name: 'Bought in 180 days', lookalike: false }, { id: '6', name: 'Lookalike 1% buyers', lookalike: true }], defaultUrl: 'https://meherlane.pk' };
  if (u.pathname === '/api/growth/posts/run') { made = true; return { logId: 1, campaignId: 'c1', adsetId: 's1', ads: [{ postId: 1, adId: 'a0' }], failed: [], watching: true }; }
  return ctx?.method ? { ok: true, started: true } : undefined;
};
