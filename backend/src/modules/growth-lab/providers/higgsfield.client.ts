/**
 * Higgsfield API (CodesApp's key, resold) — image → video clips (Kling /
 * Seedance) from the brand's own product photos. Prepaid.
 * ≈ $0.084/s Kling 3.0 720p. Model path is configurable
 * (HIGGSFIELD_VIDEO_MODEL) because Higgsfield names models per release.
 */
export const HIGGSFIELD_MICROS_PER_SEC = 84_000;
const BASE = 'https://platform.higgsfield.ai';

export class HiggsfieldClient {
  constructor(
    private readonly key: string | undefined,
    private readonly secret: string | undefined,
    private readonly videoModel = 'kling-video/v2.1/pro/image-to-video',
  ) {}

  available() {
    return !!this.key && !!this.secret;
  }

  private headers() {
    return { Authorization: `Key ${this.key}:${this.secret}`, 'Content-Type': 'application/json', Accept: 'application/json' };
  }

  /** Queue an image→video clip. Returns the request id. */
  async imageToVideo(imageUrl: string, prompt: string, seconds: 5 | 10, aspect: '9:16' | '1:1' | '16:9'): Promise<string> {
    const r = await fetch(`${BASE}/${this.videoModel}`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ image_url: imageUrl, prompt, duration: seconds, aspect_ratio: aspect }),
      signal: AbortSignal.timeout(60_000),
    });
    const j = (await r.json().catch(() => ({}))) as { request_id?: string; id?: string; detail?: string; error?: string };
    const id = j.request_id ?? j.id;
    if (!r.ok || !id) throw new Error(`Higgsfield ${r.status}: ${j.detail ?? j.error ?? ''}`.slice(0, 300));
    return id;
  }

  async status(requestId: string): Promise<{ status: string; url: string | null; error: string | null }> {
    const r = await fetch(`${BASE}/requests/${encodeURIComponent(requestId)}/status`, { headers: this.headers(), signal: AbortSignal.timeout(30_000) });
    const j = (await r.json().catch(() => ({}))) as { status?: string; video?: { url?: string }; videos?: Array<{ url?: string }>; error?: string };
    const url = j.video?.url ?? j.videos?.[0]?.url ?? null;
    return { status: (j.status ?? 'unknown').toLowerCase(), url, error: j.error ?? null };
  }
}
