/**
 * ElevenLabs (CodesApp's key, resold). Text-to-speech + voice list.
 * Price ≈ $0.08 per 1,000 characters (multilingual v2/v3) — metered per call.
 */
export const ELEVEN_MICROS_PER_CHAR = 80;

export class ElevenLabsClient {
  constructor(private readonly key: string | undefined) {}

  available() {
    return !!this.key;
  }

  private headers() {
    return { 'xi-api-key': this.key ?? '', 'Content-Type': 'application/json' };
  }

  async voices(): Promise<Array<{ id: string; name: string; labels: Record<string, string>; previewUrl: string | null }>> {
    const r = await fetch('https://api.elevenlabs.io/v2/voices?page_size=100', { headers: this.headers(), signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`ElevenLabs voices ${r.status}`);
    const j = (await r.json()) as { voices?: Array<{ voice_id: string; name: string; labels?: Record<string, string>; preview_url?: string }> };
    return (j.voices ?? []).map((v) => ({ id: v.voice_id, name: v.name, labels: v.labels ?? {}, previewUrl: v.preview_url ?? null }));
  }

  /** Speech as MP3 bytes. */
  async speak(voiceId: string, text: string): Promise<Buffer> {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.2 } }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!r.ok) throw new Error(`ElevenLabs TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return Buffer.from(await r.arrayBuffer());
  }
}
