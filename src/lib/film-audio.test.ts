import { describe, it, expect } from 'vitest';
import { buildMusicPrompt, integratedLufs, loudnessGain, lyricsCopySource, musicCredits, musicLengthSeconds, musicPromptFromAnalysis, placeSfx, refundAudioOnFailure, sfxCredits, suggestSfx, MusicRequest } from './film-audio';
import { AssemblyOptions, buildAssemblyTimeline } from './assembly';

const analysis = { evidence: { video: {
  audio: { kind: 'music', energy: 'high', description: 'Upbeat playful pop with handclaps, around 110 bpm' },
  shots: [
    { start: 0, end: 3, action: 'A woman lines up three plastic bottles on a wooden table' },
    { start: 3, end: 7, action: 'She spins and tries to kick the bottles but her foot hits the wooden table' },
    { start: 7, end: 10, action: 'A bottle lands on its side while she celebrates' },
  ],
} } };

describe('music length matches the video', () => {
  it('is the video length plus one second', () => {
    expect(musicLengthSeconds(24)).toBe(25);
    expect(musicLengthSeconds(60)).toBe(61);
    expect(musicLengthSeconds(23.4)).toBe(25);
  });
  it('never asks for less than the shortest track the service makes', () => { expect(musicLengthSeconds(6)).toBe(10); });
  it('refuses a video with no length', () => { expect(() => musicLengthSeconds(0)).toThrow(); });
  it('sends the length, the drop second and the vocal choice in the prompt', () => {
    const p = buildMusicPrompt(MusicRequest.parse({ prompt: 'Playful pop', dropAt: 4.5 }), 25);
    expect(p).toContain('25 seconds long');
    expect(p).toContain('drop hits at exactly 4.5 seconds');
    expect(p).toContain('Instrumental only');
    expect(buildMusicPrompt(MusicRequest.parse({ prompt: 'Playful pop', vocals: true, lyrics: 'Kick it, miss it, love it' }), 25)).toContain('Kick it, miss it, love it');
  });
  it('prefills the prompt from the breakdown sound and its big moment', () => {
    const p = musicPromptFromAnalysis(analysis, 'She misses and kicks the table');
    expect(p).toContain('Upbeat playful pop with handclaps');
    expect(p).toContain('drop at the big moment');
  });
  it('starts from a neutral brief when the source has no sound', () => {
    const p = musicPromptFromAnalysis({ evidence: { video: { audio: { description: 'No sound', energy: 'none' }, shots: [] } } });
    expect(p).not.toMatch(/no sound|none/i);
    expect(p).toContain('Original upbeat background track');
  });
  it('rejects lyrics that repeat the source words', () => {
    expect(lyricsCopySource('oh baby you are the one for me tonight', 'Singing: you are the one for me, always')).toBe(true);
    expect(lyricsCopySource('my own brand new line about bottles', 'Singing: you are the one for me, always')).toBe(false);
  });
});

describe('sound-effect timeline', () => {
  it('suggests effects from the beats, placed inside their shots', () => {
    const s = suggestSfx(analysis, 10);
    expect(s.map(x => x.prompt.split(' — ')[1])).toEqual(['hard impact thunk', 'body or object landing with a dull thud']);
    expect(s[0]?.at).toBeGreaterThan(3); expect(s[0]?.at).toBeLessThan(7);
    expect(s[1]?.at).toBeGreaterThan(7); expect(s[1]?.at).toBeLessThan(10);
  });
  it('rescales suggestion times when the new video is a different length', () => {
    expect((suggestSfx(analysis, 20)[0]?.at ?? NaN)).toBeCloseTo((suggestSfx(analysis, 10)[0]?.at ?? NaN) * 2, 1);
  });
  it('keeps every effect inside the video, in time order', () => {
    const placed = placeSfx([{ at: 9.8, duration: 2 }, { at: 1.6, duration: 1 }, { at: 40, duration: 1 }], 10);
    expect(placed.map(p => p.at)).toEqual([1.6, 9.5, 9.5]);
    for (const p of placed) expect(p.at + p.duration).toBeLessThanOrEqual(10);
  });
  it('puts each effect on its own audio track at its second, with music ducked under the voiceover', () => {
    const settings = AssemblyOptions.parse({ voiceoverPath: 'v', voiceoverDuration: 8, musicPath: 'm', musicVolume: 0.9, sfx: [{ path: 'a', start: 1.6, duration: 1, volume: 1 }, { path: 'b', start: 4.8, duration: 1.5, volume: 0.6 }] });
    const t = buildAssemblyTimeline([{ sceneId: 's', attemptId: 'a', path: 'p', revision: 1, duration: 8, url: 'https://x/clip.mp4' }], settings, { voiceover: 'https://x/v.mp3', music: 'https://x/m.mp3', sfx: ['https://x/a.mp3', 'https://x/b.mp3'] });
    const audio = t.timeline.tracks.flatMap(tr => tr.clips).filter((c: any) => c.asset.type === 'audio') as any[];
    expect(audio.filter(c => c.asset.src.includes('/a.mp3') || c.asset.src.includes('/b.mp3')).map(c => [c.start, c.length, c.asset.volume])).toEqual([[1.6, 1, 1], [4.8, 1.5, 0.6]]);
    const music = audio.find(c => c.asset.src.includes('/m.mp3'));
    expect(music.asset.volume[0].from).toBeLessThan(0.9 / 2);
  });
});

describe('music and sound-effect prices and refunds', () => {
  it('prices music from the measured ElevenLabs cost per second', () => {
    expect(musicCredits(31)).toBe(1); // 31s × 14 credits × $0.00022 = $0.095
    expect(musicCredits(61)).toBe(2); // 61s = $0.188
    expect(musicCredits(10)).toBe(1); // never free
  });
  it('charges one batch price for sound effects', () => {
    expect(sfxCredits([{ duration: 1 }, { duration: 1.5 }, { duration: 2 }])).toBe(1);
    expect(sfxCredits([])).toBe(0);
  });
  it('refunds only an unfinished paid attempt', () => {
    expect(refundAudioOnFailure('claimed', 2)).toBe(true);
    expect(refundAudioOnFailure('completed', 2)).toBe(false);
    expect(refundAudioOnFailure('failed', 2)).toBe(false);
  });
});

describe('loudness', () => {
  const sine = (amp: number) => Float32Array.from({ length: 48000 * 2 }, (_, i) => amp * Math.sin(2 * Math.PI * 997 * i / 48000));
  it('measures a full-scale 997 Hz tone at about -3 LUFS', () => { expect(integratedLufs([sine(1)])).toBeCloseTo(-3.01, 0); });
  it('turns loud tracks down to -14 LUFS and never boosts quiet ones', () => {
    expect(loudnessGain(-8)).toBeCloseTo(0.5, 1);
    expect(loudnessGain(-14)).toBe(1);
    expect(loudnessGain(-33)).toBe(1);
    expect(loudnessGain(null)).toBe(1);
  });
});
