import * as https from 'https';

const MAX_VIDEO = 200 * 1024 * 1024;

/** Where a video to send comes from: Meta's link, or the bytes of a Google Drive file. */
export type VideoSource = { url: string } | { bytes: () => Promise<Buffer> };

/** Meta's own video link → memory (never disk), to hand on to another ad platform. Only Meta's file hosts, size-capped. */
export function downloadMetaVideo(link: string, hops = 0): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const u = new URL(link);
    if (u.protocol !== 'https:' || !/(^|\.)(fbcdn\.net|cdninstagram\.com|facebook\.com)$/i.test(u.hostname)) {
      reject(new Error('The video link is not from Facebook or Instagram.'));
      return;
    }
    const req = https.get(u, { timeout: 60_000 }, (res) => {
      const at = res.headers.location;
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && at && hops < 3) {
        res.resume();
        downloadMetaVideo(new URL(at, u).toString(), hops + 1).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error('The video could not be read from Meta.'));
        return;
      }
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_VIDEO) req.destroy(new Error('The video is larger than 200 MB.'));
        else parts.push(c);
      });
      res.on('end', () => resolve(Buffer.concat(parts)));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The video took too long to read from Meta.')));
    req.on('error', reject);
  });
}
