/**
 * HeyGen API (CodesApp's key, resold) — avatar videos from our own voice-over.
 * Prepaid wallet; ≈ $0.60/min Avatar III, ≈ $4.83/min Avatar IV.
 */
export const HEYGEN_MICROS_PER_SEC = 10_000;

export class HeyGenClient {
  constructor(private readonly key: string | undefined) {}

  available() {
    return !!this.key;
  }

  private headers() {
    return { 'X-Api-Key': this.key ?? '', 'Content-Type': 'application/json', Accept: 'application/json' };
  }

  async avatars(): Promise<Array<{ id: string; name: string; preview: string | null; gender: string | null }>> {
    const r = await fetch('https://api.heygen.com/v2/avatars', { headers: this.headers(), signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`HeyGen avatars ${r.status}`);
    const j = (await r.json()) as { data?: { avatars?: Array<{ avatar_id: string; avatar_name: string; preview_image_url?: string; gender?: string }> } };
    return (j.data?.avatars ?? []).slice(0, 300).map((a) => ({ id: a.avatar_id, name: a.avatar_name, preview: a.preview_image_url ?? null, gender: a.gender ?? null }));
  }

  /** Start an avatar video lip-synced to a public audio URL. Returns the HeyGen video id. */
  async generate(avatarId: string, audioUrl: string, size: { width: number; height: number }): Promise<string> {
    const r = await fetch('https://api.heygen.com/v2/video/generate', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        video_inputs: [{ character: { type: 'avatar', avatar_id: avatarId, avatar_style: 'normal' }, voice: { type: 'audio', audio_url: audioUrl } }],
        dimension: size,
      }),
      signal: AbortSignal.timeout(60_000),
    });
    const j = (await r.json().catch(() => ({}))) as { data?: { video_id?: string }; error?: { message?: string } | string | null };
    if (!r.ok || !j.data?.video_id) throw new Error(`HeyGen generate ${r.status}: ${typeof j.error === 'string' ? j.error : j.error?.message ?? ''}`.slice(0, 300));
    return j.data.video_id;
  }

  async status(videoId: string): Promise<{ status: string; url: string | null; duration: number | null; error: string | null }> {
    const r = await fetch(`https://api.heygen.com/v1/video_status.get?video_id=${encodeURIComponent(videoId)}`, { headers: this.headers(), signal: AbortSignal.timeout(30_000) });
    const j = (await r.json().catch(() => ({}))) as { data?: { status?: string; video_url?: string; duration?: number; error?: { message?: string } | null } };
    return { status: j.data?.status ?? 'unknown', url: j.data?.video_url ?? null, duration: j.data?.duration ?? null, error: j.data?.error?.message ?? null };
  }
}
