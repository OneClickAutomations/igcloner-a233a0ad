/** Browser-safe: prompts, timing, prices and loudness for a video's AI music and sound effects (ElevenLabs). */
import { z } from 'zod';
import { STUDIO_PRICING, videoCreditsForUsd } from './studio-pricing';

export const MUSIC_MODEL = 'music_v1';
export const SFX_MODEL = 'eleven_text_to_sound_v2';
export const MUSIC_ENDPOINT = 'https://api.elevenlabs.io/v1/music';
export const SFX_ENDPOINT = 'https://api.elevenlabs.io/v1/sound-generation';
export const MUSIC_MIN_SECONDS = 10, MUSIC_MAX_SECONDS = 300;
export const SFX_MIN_SECONDS = 0.5, SFX_MAX_SECONDS = 10, SFX_MAX_ITEMS = 12;
export const TARGET_LUFS = -14;

/** The track covers the whole video plus one second, so the fade-out never lands on silence. */
export function musicLengthSeconds(videoSeconds: number): number {
  if (!Number.isFinite(videoSeconds) || videoSeconds <= 0) throw new Error('The video has no length yet.');
  return Math.min(MUSIC_MAX_SECONDS, Math.max(MUSIC_MIN_SECONDS, Math.ceil(videoSeconds) + 1));
}
const A = STUDIO_PRICING.audio;
export function musicUsd(trackSeconds: number) { return trackSeconds * A.musicCreditsPerSecond * A.elevenUsdPerCredit; }
export function sfxUsd(items: { duration: number }[]) { return items.reduce((n, i) => n + i.duration, 0) * A.sfxCreditsPerSecond * A.elevenUsdPerCredit; }
/** Video credits for one music take of this length. Never free: the smallest charge is one credit. */
export function musicCredits(trackSeconds: number) { return Math.max(1, videoCreditsForUsd(musicUsd(trackSeconds))); }
/** Video credits for one batch of sound effects (all made in one request, all refunded if any fails). */
export function sfxCredits(items: { duration: number }[]) { return items.length ? Math.max(1, videoCreditsForUsd(sfxUsd(items))) : 0; }
/** A failed or interrupted generation is refunded once; a finished one never is. */
export function refundAudioOnFailure(status: string, billed: number) { return status === 'claimed' && billed > 0; }

const clean = (v: unknown, max = 240) => String(v ?? '').replace(/\s*\((?:observed|inferred)[^)]*\)/gi, '').replace(/\s+/g, ' ').trim().slice(0, max);
const INSTANT = /\b(kick|hit|strik|struck|slam|smash|punch|miss|fall|fell|trip|slip|drop|crash|catch|caught|reveal|land|splash|break|broke|shatter|pop|explod|collid|bump|knock|spill|throw|toss|clap|snap|stomp|bang|slap)\w*/i;

/** Music brief prefilled from the breakdown: genre and mood of the source audio, its energy, and the big moment. */
export function musicPromptFromAnalysis(analysis: any, hook = ''): string {
  const video = analysis?.evidence?.video ?? {}, audio = video.audio ?? {}, dna = analysis?.dna ?? analysis?.dna_analysis ?? {};
  // A silent or unreadable source has no style to borrow; start from a neutral brief instead of "No sound".
  const usable = (v: string) => (/^(no|none|n\/a|unknown|silent|silence|not\b)|\bno (sound|audio|music)\b|unavailable|not (captured|available|detected)/i.test(v) ? '' : v);
  const style = usable(clean(audio.description, 220)) || usable(clean(dna.audio?.musicStyle ?? dna.audio?.description, 220));
  const energy = usable(clean(audio.energy, 60));
  const shots: any[] = video.shots ?? [];
  const big = shots.find(s => INSTANT.test(String(s.action ?? s.onScreen ?? '')));
  return [
    style ? `Original track in this style: ${style.replace(/[.\s]+$/, '')}.` : 'Original upbeat background track for a short social video.',
    energy ? `Energy: ${energy.replace(/[.\s]+$/, '')}.` : '',
    hook.trim() || big ? 'Tense build, then a drop at the big moment.' : '',
    'No recognisable existing melody.',
  ].filter(Boolean).join(' ').slice(0, 900);
}

export const MusicRequest = z.object({
  prompt: z.string().trim().min(3).max(1500),
  vocals: z.boolean().default(false),
  lyrics: z.string().trim().max(1200).default(''),
  dropAt: z.number().min(0).max(MUSIC_MAX_SECONDS).nullable().default(null),
});
export type MusicRequestInput = z.infer<typeof MusicRequest>;

const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
/** True when the lyrics repeat a run of five or more words from the source's own words (never copy the source song). */
export function lyricsCopySource(lyrics: string, sourceWords: string): boolean {
  const l = words(lyrics), s = ` ${words(sourceWords).join(' ')} `;
  for (let i = 0; i + 5 <= l.length; i++) if (s.includes(` ${l.slice(i, i + 5).join(' ')} `)) return true;
  return false;
}
/** The exact text sent to ElevenLabs Music. Instrumental takes also set force_instrumental. */
export function buildMusicPrompt(r: MusicRequestInput, trackSeconds: number): string {
  const drop = r.dropAt !== null && r.dropAt > 0 && r.dropAt < trackSeconds ? `Build tension, then the drop hits at exactly ${Math.round(r.dropAt * 10) / 10} seconds.` : '';
  const voice = r.vocals ? (r.lyrics ? `With vocals singing these original lyrics:\n${r.lyrics}` : 'With original sung vocals.') : 'Instrumental only, no vocals.';
  return [r.prompt.replace(/\s+$/, ''), drop, `${trackSeconds} seconds long with a clean ending.`, voice].filter(Boolean).join(' ').slice(0, 2000);
}

export const SfxItem = z.object({
  id: z.string().min(1).max(40),
  prompt: z.string().trim().min(3).max(300),
  at: z.number().min(0).max(240),
  duration: z.number().min(SFX_MIN_SECONDS).max(SFX_MAX_SECONDS),
  path: z.string().max(500).optional(),
  volume: z.number().min(0).max(1).optional(),
});
export type SfxItem = z.infer<typeof SfxItem>;

const SOUNDS: [RegExp, string, number][] = [
  [/\b(kick|hit|strik|struck|punch|slam|bang|knock|bump|stomp|collid)\w*/i, 'hard impact thunk', 1],
  [/\b(land|fall|fell|drop|trip|slip)\w*/i, 'body or object landing with a dull thud', 1],
  [/\b(crash|smash|break|broke|shatter)\w*/i, 'crash with breaking debris', 1.5],
  [/\b(splash|spill|pour|dive)\w*/i, 'water splash', 1.5],
  [/\b(clap|slap|snap|high.five)\w*/i, 'sharp clap', 0.5],
  [/\b(pop|uncork|burst|explod)\w*/i, 'sharp pop', 0.5],
  [/\b(jump|flip|spin|swing|throw|toss|whip|dash|leap|twirl)\w*/i, 'fast whoosh', 1],
  [/\b(reveal|appear|transform|unveil)\w*/i, 'cinematic reveal hit with a short riser', 1.5],
  [/\b(cheer|celebrat|applau)\w*/i, 'small crowd cheer', 2],
];
/** Suggested sound effects from the breakdown beats, each placed inside its shot on the new video's timeline. */
export function suggestSfx(analysis: any, videoSeconds: number): SfxItem[] {
  const shots: any[] = [...(analysis?.evidence?.video?.shots ?? [])].sort((a, b) => Number(a.start) - Number(b.start));
  const sourceEnd = Math.max(0, ...shots.map(s => Number(s.end) || 0));
  if (!shots.length || !sourceEnd || videoSeconds <= 0) return [];
  const scale = videoSeconds / sourceEnd, out: SfxItem[] = [];
  for (const s of shots) {
    const text = clean(s.action || s.onScreen, 400);
    const hit = SOUNDS.find(([re]) => re.test(text)); if (!hit) continue;
    const start = Number(s.start) || 0, end = Number(s.end) || start;
    const clause = (text.split(/[.;]/).find(part => hit[0].test(part)) ?? text).trim().slice(0, 110);
    out.push({ id: `sfx-${out.length + 1}`, prompt: `${clause} — ${hit[1]}`, at: Math.round((start + (end - start) * 0.6) * scale * 10) / 10, duration: hit[2] });
  }
  return placeSfx(out, videoSeconds).slice(0, 6);
}
/** Sound effects in time order, each clamped so it starts and ends inside the video. */
export function placeSfx<T extends { at: number; duration: number }>(items: T[], videoSeconds: number): T[] {
  return items.filter(i => Number.isFinite(i.at) && Number.isFinite(i.duration) && i.duration > 0)
    .map(i => { const at = Math.min(Math.max(0, i.at), Math.max(0, videoSeconds - SFX_MIN_SECONDS)); return { ...i, at: Math.round(at * 100) / 100, duration: Math.round(Math.min(i.duration, videoSeconds - at) * 100) / 100 }; })
    .filter(i => i.duration >= 0.1)
    .sort((a, b) => a.at - b.at).slice(0, SFX_MAX_ITEMS);
}

/** Integrated loudness (ITU-R BS.1770, K-weighted and gated) of 48 kHz audio, in LUFS. */
export function integratedLufs(channels: Float32Array[], sampleRate = 48000): number {
  const n = channels[0]?.length ?? 0; if (!n) return -Infinity;
  const filtered = channels.map(input => {
    const out = new Float64Array(n);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, u1 = 0, u2 = 0, v1 = 0, v2 = 0;
    for (let i = 0; i < n; i++) {
      const x = input[i] ?? 0;
      const y = 1.53512485958697 * x - 2.69169618940638 * x1 + 1.19839281085285 * x2 + 1.69065929318241 * y1 - 0.73248077421585 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      const v = y - 2 * u1 + u2 + 1.99004745483398 * v1 - 0.99007225036621 * v2;
      u2 = u1; u1 = y; v2 = v1; v1 = v; out[i] = v;
    }
    return out;
  });
  const block = Math.min(n, Math.round(sampleRate * 0.4)), step = Math.max(1, Math.round(sampleRate * 0.1));
  const powers: number[] = [];
  for (let start = 0; start + block <= n; start += step) {
    let z = 0;
    for (const ch of filtered) { let sum = 0; for (let i = start; i < start + block; i++) sum += (ch[i] as number) ** 2; z += sum / block; }
    powers.push(z);
  }
  const loud = (z: number) => -0.691 + 10 * Math.log10(z);
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  const abs = powers.filter(z => z > 0 && loud(z) > -70); if (!abs.length) return -Infinity;
  const gate = loud(mean(abs)) - 10, kept = abs.filter(z => loud(z) > gate);
  return loud(mean(kept.length ? kept : abs));
}
/** Volume (0–1) that brings a track of this loudness to the target. The renderer cannot boost, so quiet audio stays at 1. */
export function loudnessGain(lufs: number | null | undefined, target = TARGET_LUFS): number {
  if (lufs === null || lufs === undefined || !Number.isFinite(lufs)) return 1;
  return Math.round(Math.min(1, 10 ** ((target - lufs) / 20)) * 100) / 100;
}

export function normalizePcm(channels: Float32Array[], target = TARGET_LUFS) {
  const lufs = integratedLufs(channels);
  if (!Number.isFinite(lufs)) return { channels, lufs: null as number | null };
  const gain = 10 ** ((target - lufs) / 20), ceiling = 10 ** (-1 / 20);
  const normalized = channels.map(ch => Float32Array.from(ch, sample => Math.max(-ceiling, Math.min(ceiling, sample * gain))));
  return { channels: normalized, lufs: integratedLufs(normalized) };
}
