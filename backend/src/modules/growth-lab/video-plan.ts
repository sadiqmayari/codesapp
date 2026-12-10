/**
 * Video planning helpers (pure, unit-tested): caption timing, style choice and
 * cost estimates for the Producer.
 */
import { ELEVEN_MICROS_PER_CHAR } from './providers/elevenlabs.client';
import { HEYGEN_MICROS_PER_SEC } from './providers/heygen.client';
import { HIGGSFIELD_MICROS_PER_SEC } from './providers/higgsfield.client';

export type VideoStyle = 'avatar' | 'product' | 'slides';

export interface CaptionCue {
  start: number;
  end: number;
  text: string;
}

/**
 * Split the spoken script into short caption lines (≤ ~7 words) and spread
 * them over the voice duration in proportion to their length.
 */
export function captionCues(script: string, durationSec: number, maxWords = 7): CaptionCue[] {
  const words = script.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (!words.length || durationSec <= 0) return [];
  const lines: string[] = [];
  let cur: string[] = [];
  for (const w of words) {
    cur.push(w);
    const endsSentence = /[.!?؟]$/.test(w);
    if (cur.length >= maxWords || (endsSentence && cur.length >= 3)) {
      lines.push(cur.join(' '));
      cur = [];
    }
  }
  if (cur.length) lines.push(cur.join(' '));
  const total = lines.reduce((a, l) => a + l.length, 0);
  const cues: CaptionCue[] = [];
  let t = 0;
  for (const l of lines) {
    const d = (l.length / total) * durationSec;
    cues.push({ start: round(t), end: round(t + d), text: l });
    t += d;
  }
  return cues;
}

/** Which video recipe to use with what this tenant has. */
export function chooseStyle(opts: {
  wanted?: VideoStyle | null;
  avatarId: string | null;
  heygen: boolean;
  higgsfield: boolean;
  hasProductImage: boolean;
}): VideoStyle | null {
  const can: Record<VideoStyle, boolean> = {
    avatar: !!opts.avatarId && opts.heygen,
    product: opts.higgsfield && opts.hasProductImage,
    slides: opts.hasProductImage,
  };
  if (opts.wanted && can[opts.wanted]) return opts.wanted;
  if (can.avatar) return 'avatar';
  if (can.product) return 'product';
  if (can.slides) return 'slides';
  return null;
}

/** ~2.6 spoken words per second. */
export function speechSeconds(script: string): number {
  const words = script.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(3, Math.round(words / 2.6));
}

/** Estimated provider cost in micro-dollars (used for the budget check before spending). */
export function estimateVideoMicros(style: VideoStyle, script: string): number {
  const voice = script.length * ELEVEN_MICROS_PER_CHAR;
  const secs = speechSeconds(script);
  if (style === 'avatar') return voice + secs * HEYGEN_MICROS_PER_SEC;
  if (style === 'product') return voice + 10 * HIGGSFIELD_MICROS_PER_SEC;
  return voice;
}

const round = (v: number) => Math.round(v * 100) / 100;
