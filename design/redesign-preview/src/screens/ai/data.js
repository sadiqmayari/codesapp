/* What the assistant can do, knows, and still does not know. */
export const SKILLS = [
  { id: 'prod', on: true, t: 'Answers about products', s: 'Price, size, colour, what is left.', did: '74 times today' },
  { id: 'order', on: true, t: 'Takes orders', s: 'Asks for name, address and city, then repeats the whole order.', did: '9 orders today, Rs 31,450' },
  { id: 'where', on: true, t: 'Says where a parcel is', s: 'Reads the last scan of the courier.', did: '36 times today' },
  { id: 'pay', on: true, t: 'Gives the payment details', s: 'Copies your bank and wallet lines. A person checks the payment.', did: '5 times today' },
  { id: 'ticket', on: true, t: 'Opens tickets', s: 'When something is broken, wrong or missing.', did: '2 today' },
  { id: 'photo', on: true, t: 'Sends product photos', s: 'From your shop, never a made-up picture.', did: '21 times today' },
  { id: 'book', on: false, t: 'Books appointments', s: 'For a fitting or a visit.', need: 'Offers your services in your free times' },
  { id: 'lead', on: false, t: 'Collects wholesale requests', s: 'Asks for shop, city and quantity.', need: 'Needs a person who calls them back' },
];

/* 122 + 18 + 46 + 28 = 214 */
export const KNOWS = [
  { id: 'shop', t: 'Products of both shops', n: 122, s: 'Read again today at 12:10', a: ['Block-print shawl, indigo: Rs 2,450, cotton, 72 by 36 inches', 'Linen kurta, sand: Rs 3,200, sizes S to XL', 'Stoneware mug, sea blue: Rs 1,150, safe in the microwave'] },
  { id: 'rules', t: 'Delivery, returns, payment', n: 18, s: 'From the policy pages of your shops', a: ['Delivery is Rs 250, free above Rs 5,000', 'Change or return within 7 days, unused', 'Cash on delivery in every city we serve'] },
  { id: 'own', t: 'Answers you wrote', n: 46, s: 'Last one by Sana, Monday', a: ['Wash the shawl by hand in cold water', 'We do not have a shop to visit, only online', 'Gift wrapping costs Rs 150'] },
  { id: 'web', t: 'Pages of your website', n: 28, s: 'meherlane.example, read on 12 December', a: ['Our shawls are printed by hand in Sindh', 'Colours can look a little different on a screen'] },
];
export const OPEN = [
  { id: 'a', q: 'Kya shawl ka color pehli wash mein nikalta hai?', n: 11, hint: 'A little, in the first wash only. Wash it alone in cold water.' },
  { id: 'b', q: 'Do you send to Dubai?', n: 7 },
  { id: 'c', q: 'Gift ke saath card likh kar bhej sakte hain?', n: 6 },
  { id: 'd', q: 'Kids pyjama 2 saal ke bache ko aayega?', n: 5, hint: 'Yes, size 2 to 3 years fits most children of 2.' },
  { id: 'e', q: 'Is there a discount for 10 pieces?', n: 4 },
  { id: 'f', q: 'Can I collect the order myself in Karachi?', n: 3 },
];

/* the try-it page: first match wins */
export const TRY = [
  { id: 'disc', t: 'Asks for a discount', q: 'Bhai 20% discount do phir order karti hoon', has: ['discount', 'kam kar', '20%'], a: ['Is waqt koi discount nahi hai. Rs 5,000 se upar delivery free hai, do shawls aur ek soap set le lein to ho jata hai.'], why: [['Looked up', 'Running offers: none'], ['Looked up', 'Delivery: free above Rs 5,000'], ['Rule', 'Never invents a discount']], cost: 1.9, sec: 2.1 },
  { id: 'pay', t: 'Sends a payment photo', q: '[Photo] Payment kar di, check kar lein', has: ['payment', 'photo', 'paid'], a: ['Shukriya. Hamari team payment check kar ke aap ko yahin batayegi.'], why: [['Saw', 'A photo of a bank transfer'], ['Rule', 'Never says "received" on its own'], ['Did', 'Gave the chat to Sana']], cost: 2.2, sec: 2.6 },
  { id: 'angry', t: 'Is angry', q: 'Teesri baar likh rahi hoon, parcel kahan hai??', has: ['teesri', 'kahan', 'where', 'parcel'], a: ['Maazrat, aap ko intezar karna para. Order #61590 aaj Lahore pohanch gaya hai.', 'Main ne apni colleague Sana ko bhi bata diya hai, wo aap ko yahin jawab dengi.'], why: [['Looked up', 'Order #61590, last scan: Arrived at Lahore'], ['Rule', 'Angry messages: a person takes over'], ['Did', 'Gave the chat to Sana']], cost: 2.8, sec: 3.4 },
  { id: 'shawl', has: ['shawl', 'shal', 'price', 'kitne', 'available'], a: ['Ji, block-print shawl indigo mein available hai, Rs 2,450. Delivery Rs 250. Aap kis sheher mein hain?'], why: [['Looked up', 'Block-print shawl, indigo: 55 free to sell'], ['Looked up', 'Delivery: Rs 250'], ['Rule', 'Asks one thing at a time']], cost: 1.7, sec: 1.8 },
  { id: 'else', has: [''], a: ['Is ka jawab mujhe pakka nahi pata. Main apni team se pooch kar aap ko yahin batata hoon.'], why: [['Looked up', 'Nothing that fits in 214 facts'], ['Rule', 'Says so instead of guessing'], ['Did', 'Added it to the open questions']], cost: 1.2, sec: 1.6 },
];

export const BOTS = [
  { id: 'price', on: true, words: ['price', 'rate', 'kitne ka'], mode: 'has', then: 'msg', say: 'Shawls from Rs 2,450, kurtas from Rs 3,200, mugs Rs 1,150. Which one do you like?', n: 214, last: '12 min ago' },
  { id: 'size', on: true, words: ['size', 'naap'], mode: 'has', then: 'tpl', say: 'Size guide', more: [{ then: 'pic', say: 'Linen kurta' }], n: 96, last: '1 h ago' },
  { id: 'person', on: true, words: ['agent', 'call me'], mode: 'has', then: 'who', say: 'Sana R.', n: 41, last: 'Today 10:02' },
  { id: 'cancel', on: true, words: ['cancel'], mode: 'is', then: 'tag', say: 'Wants to cancel', n: 18, last: 'Yesterday' },
  { id: 'eid', on: false, words: ['eid', 'sale'], mode: 'has', then: 'msg', say: 'The Eid sale starts on Friday at 8 in the evening.', n: 0, last: 'In March' },
];
export const THEN = { msg: 'answer', tpl: 'send the message', pic: 'send the picture of', who: 'give the chat to', tag: 'add the tag', hook: 'tell another system', ai: 'let the assistant answer' };
