/** Browser-safe: which Lovable AI gateway video model animates a shot, what it costs, and the request it is sent. */
import { STUDIO_PRICING, videoCreditsForWorkspace } from './studio-pricing';

export const OMNI = 'google/gemini-omni-1.1-flash';
export const SEEDANCE = 'bytedance/seedance-2.5';
export const VEO_FAST = 'google/veo-3.1-fast';
export const VEO_LITE = 'google/veo-3.1-lite';
export const VIDEO_MODEL_IDS = [OMNI, SEEDANCE, VEO_FAST, VEO_LITE] as const;
export type VideoModelId = (typeof VIDEO_MODEL_IDS)[number];
export type VideoModelChoice = VideoModelId | 'auto';
export type VideoResolution = '720p' | '1080p';
export const DEFAULT_VIDEO_MODEL = OMNI;
export const FALLBACK_VIDEO_MODEL = VEO_FAST;
/** Seedance declines real people and is priced for long takes only. */
export const LONG_TAKE_SECONDS = 10;

export const VIDEO_MODEL_OPTIONS: readonly { id: VideoModelChoice; label: string; note: string }[] = [
  { id: 'auto', label: 'Best match', note: 'picks the right model for each shot' },
  { id: OMNI, label: 'Gemini Omni Flash', note: 'start-to-end frames, real people · up to 10s' },
  { id: SEEDANCE, label: 'Seedance 2.5', note: 'long single takes up to 30s · no real people' },
  { id: VEO_FAST, label: 'Veo 3.1 Fast', note: 'fallback · up to 8s' },
  { id: VEO_LITE, label: 'Veo 3.1 Lite', note: 'cheap draft, less motion' },
];

export type ShotNeeds = { seconds: number; hasEndFrame?: boolean; realPerson?: boolean; requested?: VideoModelChoice | null };

/**
 * Frame-to-frame shots and anything showing a real person go to Omni; long single takes without a
 * real person go to Seedance. A real person is never sent to Seedance, whatever was requested.
 */
export function routeVideoModel(n: ShotNeeds): VideoModelId {
  const requested = n.requested && n.requested !== 'auto' ? n.requested : null;
  if (requested && !(requested === SEEDANCE && n.realPerson)) return requested;
  if (n.realPerson) return OMNI;
  return n.seconds > LONG_TAKE_SECONDS ? SEEDANCE : OMNI;
}

const veoSeconds = (s: number) => (s <= 4 ? 4 : s <= 6 ? 6 : 8);
/** The length the model can actually render for a requested shot length; this is what is billed. */
export function clipSeconds(model: VideoModelId, seconds: number, hasEndFrame = false): number {
  const s = Math.round(seconds);
  if (model === OMNI) return Math.min(10, Math.max(3, s));
  if (model === SEEDANCE) return Math.min(30, Math.max(4, s));
  return model === VEO_FAST && hasEndFrame ? 8 : veoSeconds(s);
}
export function supportsEndFrame(model: VideoModelId) { return model !== VEO_LITE; }
export function clipResolution(model: VideoModelId, wanted: VideoResolution | undefined, seconds: number): VideoResolution {
  if (wanted !== '1080p' || model === SEEDANCE) return '720p';
  if ((model === VEO_FAST || model === VEO_LITE) && seconds !== 8) return '720p';
  return '1080p';
}
/** Workspace credits per second for this model and resolution. */
export function videoRate(model: VideoModelId, resolution: VideoResolution = '720p'): number {
  const rates = STUDIO_PRICING.videoRates[model] as Partial<Record<VideoResolution, number>>;
  return rates[resolution] ?? rates['720p'] ?? 0;
}
export type ClipPlan = { model: VideoModelId; seconds: number; resolution: VideoResolution; rate: number; workspaceCredits: number; videoCredits: number; provisional: boolean; shortened: boolean };
/** Routing + limits + price for one shot. The same function quotes in the browser and charges on the server. */
export function planClip(n: ShotNeeds & { resolution?: VideoResolution }): ClipPlan {
  const model = routeVideoModel(n);
  const seconds = clipSeconds(model, n.seconds, Boolean(n.hasEndFrame) && supportsEndFrame(model));
  const resolution = clipResolution(model, n.resolution, seconds);
  const rate = videoRate(model, resolution);
  const workspaceCredits = Math.round(rate * seconds * 10000) / 10000;
  return { model, seconds, resolution, rate, workspaceCredits, videoCredits: videoCreditsForWorkspace(workspaceCredits), provisional: STUDIO_PRICING.provisional.includes(model), shortened: seconds < Math.round(n.seconds) };
}
export function clipVideoCredits(n: ShotNeeds & { resolution?: VideoResolution }) { return planClip(n).videoCredits; }

/** A shot with a key moment in the middle becomes two clips: start→key, then key→end. */
export function splitAtKeyMoment(seconds: number): [number, number] | null {
  const s = Math.round(seconds);
  if (s < 6) return null;
  const first = Math.ceil(s / 2);
  return [first, s - first];
}

export type InlineImage = { bytesBase64Encoded: string; mimeType: string };
export type ClipRequestInput = { prompt: string; start?: InlineImage | null; end?: InlineImage | null; seconds: number; resolution: VideoResolution; audio?: boolean; aspectRatio?: '9:16' | '16:9' };
const dataUrl = (i: InlineImage) => `data:${i.mimeType};base64,${i.bytesBase64Encoded}`;
const SILENT = 'Silent clip: no speech, music or sound effects.';

/** Gateway request body (without `model`). Start and end stills are the first and last frame; silent unless audio is asked for. */
export function buildVideoRequest(model: VideoModelId, input: ClipRequestInput): Record<string, unknown> {
  const audio = input.audio === true, aspect = input.aspectRatio ?? '9:16';
  const end = input.start && input.end && supportsEndFrame(model) ? input.end : null;
  if (model === OMNI) {
    const frames = input.start ? (end ? 'The first image is the exact first frame and the second image is the exact last frame; animate one continuous shot between them.' : 'The image is the exact first frame; animate from it.') : '';
    const text = [input.prompt, frames, audio ? '' : SILENT].filter(Boolean).join(' ');
    return {
      input: [{ type: 'text', text }, ...[input.start, end].filter((i): i is InlineImage => Boolean(i)).map(i => ({ type: 'image', data: i.bytesBase64Encoded, mime_type: i.mimeType }))],
      response_format: { type: 'video', resolution: input.resolution, duration: `${input.seconds}s`, aspect_ratio: aspect },
    };
  }
  if (model === SEEDANCE) {
    return { prompt: input.prompt, duration: input.seconds, resolution: '720p', aspect_ratio: aspect, generate_audio: audio, watermark: false,
      ...(input.start ? { input_reference: dataUrl(input.start) } : {}), ...(end ? { last_frame_image: dataUrl(end) } : {}) };
  }
  return {
    instances: [{ prompt: input.prompt, ...(input.start ? { image: input.start } : {}), ...(end ? { lastFrame: end } : {}) }],
    parameters: { durationSeconds: input.seconds, resolution: input.resolution, sampleCount: 1, generateAudio: audio, aspectRatio: aspect, negativePrompt: 'unintended morphing, interpenetration, teleportation, unintended cuts' },
  };
}
