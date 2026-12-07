import { describe, expect, it } from 'vitest';
import { OMNI, SEEDANCE, VEO_FAST, VEO_LITE, routeVideoModel, planClip, buildVideoRequest, splitAtKeyMoment, clipSeconds, FALLBACK_VIDEO_MODEL } from './video-models';

const img = { bytesBase64Encoded: 'QUJD', mimeType: 'image/png' };

describe('video model routing', () => {
  it('sends frame-to-frame shots to Omni', () => {
    expect(routeVideoModel({ seconds: 8, hasEndFrame: true })).toBe(OMNI);
    expect(routeVideoModel({ seconds: 6, hasEndFrame: true, requested: 'auto' })).toBe(OMNI);
  });
  it('sends long single takes without a real person to Seedance', () => {
    expect(routeVideoModel({ seconds: 11 })).toBe(SEEDANCE);
    expect(routeVideoModel({ seconds: 30 })).toBe(SEEDANCE);
    expect(routeVideoModel({ seconds: 10 })).toBe(OMNI);
  });
  it('never sends a real person to Seedance, even when Seedance is requested', () => {
    for (const seconds of [4, 8, 12, 30]) {
      expect(routeVideoModel({ seconds, realPerson: true })).toBe(OMNI);
      expect(routeVideoModel({ seconds, realPerson: true, requested: SEEDANCE })).toBe(OMNI);
      expect(routeVideoModel({ seconds, realPerson: true, hasEndFrame: true, requested: 'auto' })).not.toBe(SEEDANCE);
    }
  });
  it('keeps Veo 3.1 Fast as the fallback and honours an explicit pick', () => {
    expect(FALLBACK_VIDEO_MODEL).toBe(VEO_FAST);
    expect(routeVideoModel({ seconds: 8, requested: VEO_LITE })).toBe(VEO_LITE);
  });
});

describe('clip limits and price', () => {
  it('fits the shot length to each model', () => {
    expect(clipSeconds(OMNI, 14)).toBe(10);
    expect(clipSeconds(SEEDANCE, 45)).toBe(30);
    expect(clipSeconds(VEO_FAST, 5)).toBe(6);
    expect(clipSeconds(VEO_FAST, 4, true)).toBe(8);
  });
  it('prices per model, resolution and seconds from the gateway rates', () => {
    expect(planClip({ seconds: 8, requested: VEO_FAST })).toMatchObject({ workspaceCredits: 3.2, videoCredits: 8 });
    expect(planClip({ seconds: 8, requested: VEO_FAST, resolution: '1080p' })).toMatchObject({ resolution: '1080p', workspaceCredits: 3.84, videoCredits: 10 });
    expect(planClip({ seconds: 8, requested: VEO_LITE })).toMatchObject({ workspaceCredits: 1.6, videoCredits: 4 });
    expect(planClip({ seconds: 20 })).toMatchObject({ model: SEEDANCE, resolution: '720p', workspaceCredits: 18.496, videoCredits: 47 });
    expect(planClip({ seconds: 20, resolution: '1080p' }).resolution).toBe('720p');
    expect(planClip({ seconds: 8 })).toMatchObject({ model: OMNI, provisional: true });
    expect(planClip({ seconds: 20, realPerson: true })).toMatchObject({ model: OMNI, seconds: 10, shortened: true });
  });
  it('splits a shot around a key moment into two clips', () => {
    expect(splitAtKeyMoment(8)).toEqual([4, 4]);
    expect(splitAtKeyMoment(9)).toEqual([5, 4]);
    expect(splitAtKeyMoment(4)).toBeNull();
  });
});

describe('gateway request bodies', () => {
  it('sends start and end frames to every model that supports them and is silent by default', () => {
    const base = { prompt: 'She lands the flip.', start: img, end: img, seconds: 8, resolution: '720p' as const };
    const omni = buildVideoRequest(OMNI, base) as any;
    expect(omni.input.filter((p: any) => p.type === 'image')).toHaveLength(2);
    expect(omni.input[0].text).toContain('Silent clip');
    expect(omni.response_format).toMatchObject({ duration: '8s', resolution: '720p', aspect_ratio: '9:16' });
    const seedance = buildVideoRequest(SEEDANCE, { ...base, seconds: 20 }) as any;
    expect(seedance).toMatchObject({ duration: 20, generate_audio: false, resolution: '720p', input_reference: 'data:image/png;base64,QUJD', last_frame_image: 'data:image/png;base64,QUJD' });
    const veo = buildVideoRequest(VEO_FAST, base) as any;
    expect(veo.instances[0].lastFrame).toEqual(img);
    expect(veo.parameters.generateAudio).toBe(false);
    expect((buildVideoRequest(VEO_LITE, base) as any).instances[0].lastFrame).toBeUndefined();
  });
  it('turns model audio on only when asked', () => {
    expect((buildVideoRequest(VEO_FAST, { prompt: 'x', seconds: 8, resolution: '720p', audio: true }) as any).parameters.generateAudio).toBe(true);
    expect((buildVideoRequest(SEEDANCE, { prompt: 'x', seconds: 12, resolution: '720p', audio: true }) as any).generate_audio).toBe(true);
    expect((buildVideoRequest(OMNI, { prompt: 'x', seconds: 8, resolution: '720p', audio: true }) as any).input[0].text).not.toContain('Silent clip');
  });
});
