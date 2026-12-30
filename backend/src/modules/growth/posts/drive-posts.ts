/**
 * Growth > Creatives library, Google Drive side. Pure; unit-tested in
 * drive-posts.spec.ts. A Drive file was never posted: it has no likes, does not
 * count in ad coverage, and an ad from it is always a NEW ad (`file` on RunPost).
 * Rows: account_id 0, external_id = the file, page_id = the Content board item or PICKED.
 */
export const PICKED = 'pick';
export const PICK_MIMES = ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png'];
/** Board items that may become an ad: has a file, not sent back and not posted yet. */
export const READY_STATUSES = ['uploaded', 'in_review', 'approved'];
export const META_TEXT_MAX = 2_000;
export const META_HEAD_MAX = 60;

/** Google's `picked_file_ids` (comma separated) → clean ids. */
export function pickedIds(raw: unknown, max = 50): string[] {
  return [...new Set(String(raw ?? '').split(',').map((x) => x.trim()).filter((x) => /^[\w-]{10,64}$/.test(x)))].slice(0, max);
}

/** File name without its ending, readable: "eid_gift-box final.MP4" → "eid gift-box final". */
export function fileTitle(name: string | null | undefined): string {
  return (name ?? '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Drive file';
}

export interface BoardItem {
  id: number;
  title: string;
  caption: string | null;
  media_type: string | null;
  drive_file_id: string | null;
  created_at: Date;
}
export interface DriveRow {
  id: number;
  external_id: string;
  page_id: string;
  caption: string | null;
}

export const boardCaption = (i: Pick<BoardItem, 'title' | 'caption'>) => [i.title.trim(), i.caption?.trim()].filter(Boolean).join('\n');

/** What to add, rename and take out so the library shows the Content board as it is now. Picked files are never touched. */
export function boardChanges(items: BoardItem[], rows: DriveRow[]) {
  const usable = items.filter((i) => i.drive_file_id && i.drive_file_id.length <= 64 && (i.media_type === 'image' || i.media_type === 'video'));
  const byFile = new Map(rows.map((r) => [r.external_id, r]));
  const wanted = new Set(usable.map((i) => i.drive_file_id));
  return {
    add: usable.filter((i) => !byFile.has(i.drive_file_id!)),
    rename: usable.flatMap((i) => {
      const r = byFile.get(i.drive_file_id!);
      return r && r.page_id !== PICKED && r.caption !== boardCaption(i) ? [{ id: r.id, caption: boardCaption(i) }] : [];
    }),
    remove: rows.filter((r) => r.page_id !== PICKED && !wanted.has(r.external_id)).map((r) => r.id),
  };
}

export interface FileAd {
  pageId: string;
  igUserId: string;
  text: string;
  headline: string;
  url: string;
}

/** Texts of an ad made from a file; the rest of the request is checked by runProblems. */
export function fileAdProblems(a: { text?: string; headline?: string }): string[] {
  const e: string[] = [];
  if (!a.text?.trim()) e.push('Write the text of the ad.');
  if ([...(a.text ?? '')].length > META_TEXT_MAX) e.push(`The text can be at most ${META_TEXT_MAX} characters.`);
  if (!a.headline?.trim()) e.push('Write a headline.');
  if ([...(a.headline ?? '')].length > META_HEAD_MAX) e.push(`A headline can be at most ${META_HEAD_MAX} characters.`);
  return e;
}

/** Meta creative for a new ad from an uploaded picture or video (Facebook + Instagram). */
export function fileCreativeBody(name: string, a: FileAd, cta: string, asset: { imageHash: string } | { videoId: string; thumb: string }, urlTags: string): Record<string, unknown> {
  const button = { type: cta, value: { link: a.url.trim() } };
  return {
    name: `${name} (new)`,
    object_story_spec: {
      page_id: a.pageId,
      ...(a.igUserId ? { instagram_user_id: a.igUserId } : {}),
      ...('videoId' in asset
        ? { video_data: { video_id: asset.videoId, image_url: asset.thumb, message: a.text.trim(), title: a.headline.trim(), call_to_action: button } }
        : { link_data: { link: a.url.trim(), message: a.text.trim(), name: a.headline.trim(), image_hash: asset.imageHash, call_to_action: button } }),
    },
    url_tags: urlTags,
  };
}
