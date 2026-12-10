import { localToUtc, nextSlot, tzOffsetMin } from './gl-time';
import { captionCues, chooseStyle, estimateVideoMicros, speechSeconds } from './video-plan';

describe('gl-time', () => {
  it('Karachi is UTC+5', () => {
    expect(tzOffsetMin('Asia/Karachi', new Date('2026-12-10T10:00:00Z'))).toBe(300);
  });
  it('localToUtc converts tenant clock to UTC', () => {
    expect(localToUtc('2026-12-10', '20:00', 'Asia/Karachi').toISOString()).toBe('2026-12-10T15:00:00.000Z');
  });
  it('nextSlot skips past times and full days', () => {
    const now = new Date('2026-12-10T14:30:00Z'); // 19:30 PKT
    const a = nextSlot(now, 'Asia/Karachi', ['13:00', '20:00'], [], 2, 60);
    expect(a?.toISOString()).toBe('2026-12-11T08:00:00.000Z'); // 20:00 today is < 60 min away → tomorrow 13:00
    const b = nextSlot(now, 'Asia/Karachi', ['13:00', '20:00'], [new Date('2026-12-11T08:00:00Z')], 2, 60);
    expect(b?.toISOString()).toBe('2026-12-11T15:00:00.000Z');
    const full = nextSlot(now, 'Asia/Karachi', ['13:00'], [new Date('2026-12-11T08:00:00Z')], 1, 60);
    expect(full?.toISOString()).toBe('2026-12-12T08:00:00.000Z');
  });
  it('no slots → null', () => {
    expect(nextSlot(new Date(), 'Asia/Karachi', [], [], 2)).toBeNull();
  });
});

describe('video-plan', () => {
  it('captions cover the whole duration in order', () => {
    const cues = captionCues('Tired of shirts that fade? This one keeps its colour. Order on WhatsApp today and pay on delivery.', 10);
    expect(cues.length).toBeGreaterThan(2);
    expect(cues[0].start).toBe(0);
    expect(cues[cues.length - 1].end).toBeCloseTo(10, 0);
    for (let i = 1; i < cues.length; i++) expect(cues[i].start).toBeCloseTo(cues[i - 1].end, 1);
    expect(cues.every((c) => c.text.split(' ').length <= 7)).toBe(true);
  });
  it('empty script → no captions', () => {
    expect(captionCues('', 10)).toEqual([]);
  });
  it('style falls back to what the tenant has', () => {
    expect(chooseStyle({ avatarId: 'a1', heygen: true, higgsfield: true, hasProductImage: true })).toBe('avatar');
    expect(chooseStyle({ avatarId: null, heygen: true, higgsfield: true, hasProductImage: true })).toBe('product');
    expect(chooseStyle({ avatarId: null, heygen: false, higgsfield: false, hasProductImage: true })).toBe('slides');
    expect(chooseStyle({ wanted: 'avatar', avatarId: null, heygen: true, higgsfield: false, hasProductImage: true })).toBe('slides');
    expect(chooseStyle({ avatarId: null, heygen: false, higgsfield: false, hasProductImage: false })).toBeNull();
  });
  it('cost estimates order slides < product < avatar for a long script', () => {
    const s = 'word '.repeat(80).trim();
    expect(speechSeconds(s)).toBe(31);
    expect(estimateVideoMicros('slides', s)).toBeLessThan(estimateVideoMicros('product', s));
    expect(estimateVideoMicros('avatar', s)).toBeGreaterThan(estimateVideoMicros('slides', s));
  });
});
