/**
 * Picture fingerprints. An ad uploaded in Ads Manager carries no link to the post
 * it copies, but its picture is the same frame. Checked on real accounts: equal
 * pictures differ by 0 to 4 of 64 bits, different ones by 9 or more.
 */
export const SAME_LOOK = 4;
/** Could not be read, or one flat colour (a black first frame matches everything). */
export const NO_LOOK = '-';

const HEX = /^[0-9a-f]{16}$/;

/** From a 9 x 8 grey picture: 1 when a dot is brighter than the one to its right. */
export function lookOf(grey: ArrayLike<number>): string {
  if (grey.length !== 72) return NO_LOOK;
  let sum = 0;
  for (let i = 0; i < 72; i++) sum += grey[i];
  const mean = sum / 72;
  let spread = 0;
  for (let i = 0; i < 72; i++) spread += (grey[i] - mean) ** 2;
  if (Math.sqrt(spread / 72) < 8) return NO_LOOK;
  let out = '';
  let bits = 0;
  let edges = 0;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const on = grey[y * 9 + x] > grey[y * 9 + x + 1] ? 1 : 0;
      edges += grey[y * 9 + x] !== grey[y * 9 + x + 1] ? 1 : 0;
      bits = (bits << 1) | on;
      if (x % 4 === 3) {
        out += (bits & 15).toString(16);
        bits = 0;
      }
    }
  }
  // Two flat blocks of colour: too little in it to recognise.
  return edges < 24 ? NO_LOOK : out;
}

const ones = (n: number) => {
  let v = n - ((n >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};
const halves = (look: string): [number, number] => [parseInt(look.slice(0, 8), 16) | 0, parseInt(look.slice(8), 16) | 0];

export function sameLook(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || !HEX.test(a) || !HEX.test(b)) return false;
  const [x, y] = [halves(a), halves(b)];
  return ones(x[0] ^ y[0]) + ones(x[1] ^ y[1]) <= SAME_LOOK;
}

/** Finds the posts with the same picture as an ad. */
export function lookIndex(posts: Array<{ external_id: string; look: string | null }>): (look: string | null | undefined) => string[] {
  const rows = posts.filter((p) => HEX.test(p.look ?? '')).map((p) => ({ id: p.external_id, h: halves(p.look!) }));
  const known = new Map<string, string[]>();
  return (look) => {
    if (!look || !HEX.test(look)) return [];
    const had = known.get(look);
    if (had) return had;
    const [a, b] = halves(look);
    const out: string[] = [];
    for (const r of rows) if (ones(a ^ r.h[0]) + ones(b ^ r.h[1]) <= SAME_LOOK) out.push(r.id);
    known.set(look, out);
    return out;
  };
}
