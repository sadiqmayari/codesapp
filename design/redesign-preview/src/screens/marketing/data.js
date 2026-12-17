/* Marketing: messages, posts, pictures, creators. All invented. One offer to
   one person costs about Rs 13.20 at Meta, so every cost below follows from it. */
export const MAIL = [
  { id: 'b3', t: 'The rust throw is back', p: 'throw', to: 'People who asked for it', st: 'run', n: 118, done: 74, at: 'Started 12:36' },
  { id: 'b4', t: 'Thank you, 10% for you', p: 'candle', to: 'Best customers', st: 'plan', n: 214, cost: 2800, at: 'Fri 18 Dec, 11:00', seg: 'vip' },
  { id: 'b5', t: 'Wedding gifts', p: 'wallet', to: 'Wedding season', st: 'draft', n: 312, at: 'Picture is missing', seg: 'wedding' },
  { id: 'b1', t: 'Winter sale starts Friday', p: 'shawl', to: 'Bought since June', st: 'out', at: 'Fri 11 Dec, 20:00', n: 2180, got: 2064, read: 1512, ans: 188, orders: 61, net: 214300, cost: 28800, stop: 9, why: [['Not on WhatsApp any more', 71], ['Meta held it back: too many offers this week', 33], ['Wrong number', 12]] },
  { id: 'b2', t: 'Kids: the winter set is here', p: 'pyjama', to: 'New this month', st: 'out', at: 'Wed 2 Dec, 19:30', n: 640, got: 612, read: 431, ans: 54, orders: 22, net: 43800, cost: 8450, stop: 2, why: [['Not on WhatsApp any more', 19], ['Meta held it back: too many offers this week', 6], ['Wrong number', 3]] },
  { id: 'b6', t: 'Winter week, 15% off', p: 'cushion', to: 'Everyone who bought', st: 'out', at: 'Sun 8 Nov, 20:00', n: 4310, got: 4070, read: 2988, ans: 402, orders: 164, net: 486000, cost: 56900, stop: 21, old: true, why: [['Not on WhatsApp any more', 148], ['Meta held it back: too many offers this week', 70], ['Wrong number', 22]] },
];

/* {1} is a blank. st: ok · wait · no. Twenty in all. */
export const MSGS = [
  { id: 'wedding', job: 'offer', t: 'Wedding season', b: '{First name}, the wedding season starts. New gifts from Rs 1,690, wrapped for free.', k: ['See the gifts'], st: 'no', pic: 'wallet', why: 'It starts with a blank. Meta wants a word before the first blank and after the last one.', fix: 'Salam {First name}, the wedding season starts. New gifts from Rs 1,690, wrapped for free.' },
  { id: 'arrival', job: 'offer', t: 'New in the shop', b: 'Salam {First name}, {Product} is new in our shop. Only a few pieces this week.', k: ['Look at it'], st: 'wait', pic: 'kurta', at: 'Sent to Meta 2 h ago' },
  { id: 'confirm', job: 'order', t: 'Please confirm', b: 'Salam {First name}! Please confirm your order {Order}: {Products}. You pay Rs {Amount} to the rider.', k: ['Confirm order', 'Change it', 'Cancel order'], st: 'ok', use: 'Sent by itself after every order' },
  { id: 'confirmed', job: 'order', t: 'Thank you, confirmed', b: 'Thank you {First name}, order {Order} is confirmed. It leaves tomorrow.', k: [], st: 'ok', use: 'Sent by itself' },
  { id: 'changed', job: 'order', t: 'Order changed', b: 'We changed order {Order}. New total: Rs {Amount}.', k: ['Confirm order'], st: 'ok' },
  { id: 'cancelled', job: 'order', t: 'Order cancelled', b: 'Order {Order} is cancelled. Was it a mistake? Tap here and we send it.', k: ['Send it after all'], st: 'ok' },
  { id: 'advance', job: 'order', t: 'Advance received', b: 'We received Rs {Amount} for order {Order}. Thank you.', k: [], st: 'ok' },
  { id: 'sent', job: 'parcel', t: 'On its way', b: 'Your parcel {Order} left with {Courier}. It arrives in 2 to 4 days.', k: ['Track my parcel'], st: 'ok', use: 'Sent by itself when the parcel leaves' },
  { id: 'ofd', job: 'parcel', t: 'Comes today', b: 'Your parcel comes today, {First name}. Please keep Rs {Amount} ready and your phone on.', k: ['Track my parcel'], st: 'ok', use: 'Sent by itself' },
  { id: 'tried', job: 'parcel', t: 'Nobody was home', b: 'The rider was at your door today. When shall we try again?', k: ['Tomorrow', 'On Saturday', 'Call me'], st: 'ok', use: 'Sent by itself' },
  { id: 'delivered', job: 'parcel', t: 'Arrived', b: 'Your parcel arrived. Is everything fine?', k: ['All good', 'There is a problem'], st: 'ok', use: 'Sent by itself' },
  { id: 'back', job: 'parcel', t: 'Coming back to us', b: 'Order {Order} is coming back to us. Shall we send it again?', k: ['Send again', 'No, thank you'], st: 'ok' },
  { id: 'cart1', job: 'cart', t: 'You forgot something', b: 'Salam {First name}, your {Product} still waits in your bag.', k: ['Finish my order'], st: 'ok', pic: 'mug', use: 'Sent by itself after 30 minutes' },
  { id: 'cart2', job: 'cart', t: 'Can we help?', b: 'Is there a question about {Product}? Just answer here.', k: ['Finish my order'], st: 'ok', use: 'Sent by itself after 8 hours' },
  { id: 'cart3', job: 'cart', t: 'Last one, free delivery', b: 'We pay the delivery if you order {Product} today.', k: ['Finish my order'], st: 'ok' },
  { id: 'winter', job: 'offer', t: 'Winter sale', b: 'Salam {First name}! Our winter sale starts on Friday at 20:00. 15% off shawls and throws.', k: ['Open the sale'], st: 'ok', pic: 'shawl' },
  { id: 'stock', job: 'offer', t: 'Back in stock', b: '{Product} is back, {First name}. You asked us to tell you first.', k: ['Get mine'], st: 'ok', pic: 'throw' },
  { id: 'thanks', job: 'offer', t: 'Thank you, 10% for you', b: 'Thank you for being with us, {First name}. Your code {Code} takes 10% off until Sunday.', k: ['Use my code'], st: 'ok', pic: 'candle' },
  { id: 'ticket', job: 'help', t: 'We look into it', b: 'Sorry about that, {First name}. We look into it and answer today.', k: [], st: 'ok' },
  { id: 'call', job: 'help', t: 'May we call you?', b: 'May we call you about order {Order}?', k: ['Yes, call me', 'No, write to me'], st: 'ok' },
];
export const BLANKS = { 'First name': 'Ayesha', Product: 'Khaddar throw', Products: '1 shawl, 1 mug', Order: '#61676', Amount: '3,850', Courier: 'Leopards', Code: 'SHUKRIA10' };
export const fill = (t, x = {}) => t.replace(/\{([^}]+)\}/g, (_, k) => x[k] ?? BLANKS[k] ?? k);

/* posts: next · plan · bad · out */
export const POSTS = [
  { id: 'p1', t: 'How we fold a shawl', p: 'shawl', kind: 'Reel', dur: '0:15', at: 'Today 20:00', d: 16, on: ['ig', 'fp'], st: 'next', cap: 'Three folds and it looks like the shop window. Which colour is yours?' },
  { id: 'p2', t: 'Kurta in the sun', p: 'kurta', kind: '4 photos', at: 'Thu 17 Dec, 18:00', d: 17, on: ['ig', 'fp'], st: 'plan', cap: '' },
  { id: 'p3', t: 'Three soaps, one wash', p: 'soap', kind: 'Reel', dur: '0:18', at: 'Fri 18 Dec, 18:00', d: 18, on: ['ig'], st: 'plan', cap: '' },
  { id: 'p4', t: 'Our shelves, wide', p: 'box', kind: 'Photo', at: 'Yesterday 18:00', d: 15, on: ['fp'], bad: 'ig', st: 'bad', say: 'The picture is too wide for Instagram. Facebook has it.', cap: 'Everything in its place.' },
  { id: 'p5', t: 'Khaddar throw, slow zoom', p: 'throw', kind: 'Reel', dur: '0:12', at: 'Fri 11 Dec', d: 11, on: ['ig', 'fp'], st: 'out', views: 41200, orders: 18 },
  { id: 'p6', t: 'Five cushions, one sofa', p: 'cushion', kind: '5 photos', at: 'Tue 8 Dec', d: 8, on: ['ig', 'fp'], st: 'out', views: 12900, orders: 7 },
  { id: 'p7', t: 'Tea in the new mug', p: 'mug', kind: 'Photo', at: 'Sat 5 Dec', d: 5, on: ['ig', 'fp'], st: 'out', views: 9400, orders: 5 },
  { id: 'p8', t: 'Tower of blocks', p: 'blocks', kind: 'Reel', dur: '0:09', at: 'Wed 2 Dec', d: 2, on: ['ig'], st: 'out', views: 15800, orders: 4 },
];
/* campaigns that group pictures and parcels for creators */
export const CAMPS = [
  { id: 'wed', t: 'Winter wedding season', items: ['k1', 'k2', 'k6', 'k7', 'k8'], done: 4, of: 8, on: 'Starts 26 Dec' },
  { id: 'kids', t: 'Meher Kids', items: ['k4', 'k10'], done: 1, of: 3, on: 'No end' },
];
export const FORMS = [
  { id: 'f1', t: 'Winter wedding season', say: 'Show one gift in one video.', link: 'meher-lane/winter', asks: 14, yes: 5, videos: 3, since: '1 Dec', on: true },
  { id: 'f2', t: 'Mums of Meher Kids', say: 'Wooden blocks and pyjamas with your little ones.', link: 'meher-lane/mums', asks: 9, yes: 3, videos: 2, since: '4 Nov', on: true },
  { id: 'f3', t: 'Summer lawn', say: 'Closed on 31 August.', link: 'meher-lane/lawn', asks: 31, yes: 8, videos: 13, since: '2 Jun', on: false },
];
/* how many customers wrote, 1 to 16 December, share of the busiest block */
export const BUSY = [[0.1, 0.02, 0.06, 0.36, 0.52, 0.55, 0.78, 0.6], [0.11, 0.02, 0.05, 0.38, 0.5, 0.58, 0.82, 0.64], [0.1, 0.03, 0.07, 0.4, 0.56, 0.6, 0.86, 0.66], [0.12, 0.02, 0.06, 0.37, 0.53, 0.57, 0.84, 0.7], [0.16, 0.03, 0.05, 0.3, 0.42, 0.64, 1, 0.88], [0.22, 0.05, 0.05, 0.33, 0.6, 0.72, 0.95, 0.9], [0.2, 0.04, 0.04, 0.24, 0.48, 0.62, 0.9, 0.74]];
export const TALK = { chats: 3240, orders: 831, median: 6, night: 41, read: 78, ai: 1940, days: [182, 196, 171, 205, 188, 214, 176, 199, 207, 192, 261, 248, 203, 219, 226, 153], cost: [['Offers you sent', 37250, '2,820 messages'], ['Order and parcel messages', 11240, '5,610 messages'], ['Answers to customers', 0, 'Free within 24 hours']] };
