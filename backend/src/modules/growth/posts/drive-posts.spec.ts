import { boardChanges, fileAdProblems, fileCreativeBody, fileTitle, PICKED, pickedIds } from './drive-posts';

const at = new Date(0);
const item = (id: number, file: string | null, o = {}) => ({ id, title: `T${id}`, caption: null, media_type: 'video', drive_file_id: file, created_at: at, ...o });
const row = (id: number, external_id: string, page_id: string, caption = 'T1') => ({ id, external_id, page_id, caption });

describe('files from Google', () => {
  it('keeps only real file ids, once each', () => {
    expect(pickedIds('1AbCdEfGhIjK,1AbCdEfGhIjK, ../../etc ,short')).toEqual(['1AbCdEfGhIjK']);
    expect(pickedIds(undefined)).toEqual([]);
    expect(pickedIds(Array.from({ length: 80 }, (_, i) => `file-number-${i}`).join(','))).toHaveLength(50);
  });
  it('makes a file name readable', () => {
    expect(fileTitle('eid_gift-box  final.MP4')).toBe('eid gift-box final');
    expect(fileTitle('.mp4')).toBe('Drive file');
  });
});

describe('the Content board in the library', () => {
  it('adds, renames and removes; picked files stay', () => {
    const c = boardChanges([item(1, 'fileA'), item(2, 'fileB', { title: 'New name' }), item(3, null), item(4, 'fileP')], [row(10, 'fileB', '2', 'Old'), row(11, 'gone', '9'), row(12, 'fileP', PICKED, 'x'), row(13, 'other', PICKED)]);
    expect(c.add.map((i) => i.id)).toEqual([1]);
    expect(c.rename).toEqual([{ id: 10, caption: 'New name' }]);
    expect(c.remove).toEqual([11]);
  });
});

describe('an ad from a file', () => {
  const a = { pageId: 'p', igUserId: 'i', text: ' hi ', headline: 'H', url: 'https://a.pk' };
  it('checks the texts', () => {
    expect(fileAdProblems(a)).toEqual([]);
    expect(fileAdProblems({})).toHaveLength(2);
    expect(fileAdProblems({ ...a, headline: 'x'.repeat(61) })).toHaveLength(1);
  });
  it('is a new ad with its own picture or video, on both apps', () => {
    const v = fileCreativeBody('A', a, 'SHOP_NOW', { videoId: '9', thumb: 'https://t' }, 'utm=1') as { object_story_spec: Record<string, unknown> };
    expect(v.object_story_spec).toMatchObject({ page_id: 'p', instagram_user_id: 'i', video_data: { video_id: '9', image_url: 'https://t', message: 'hi', call_to_action: { type: 'SHOP_NOW', value: { link: 'https://a.pk' } } } });
    const p = fileCreativeBody('A', { ...a, igUserId: '' }, 'SHOP_NOW', { imageHash: 'h' }, 'utm=1') as { object_story_spec: Record<string, unknown> };
    expect(p.object_story_spec).toMatchObject({ link_data: { image_hash: 'h', name: 'H' } });
    expect(p.object_story_spec).not.toHaveProperty('instagram_user_id');
    expect(p.object_story_spec).not.toHaveProperty('video_data');
  });
});
