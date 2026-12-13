/** Browser-safe: how a remade reel is cut into clips so it runs as long as the original (or the length the owner picks). */
export const REEL_MIN_SECONDS = 4;
export const REEL_MAX_SECONDS = 60;
export type ReelDetail = 'shots' | 'frames';
export type ClipSeconds = 4 | 6 | 8 | 10;
/** One clip of the remake: which source shot it copies, which part of it, and the source seconds it covers. */
export type ReelSegment = { shot: number; part: number; parts: number; sourceStart: number; sourceEnd: number; duration: ClipSeconds };
type Span = { start: number; end: number };

const even = (n: number) => Math.round(n / 2) * 2;
export function clampReelSeconds(seconds: number): number {
  return Math.min(REEL_MAX_SECONDS, Math.max(REEL_MIN_SECONDS, even(seconds)));
}
function spans(shots: any[]): Span[] {
  let cursor = 0;
  return shots.map(s => {
    const start = Number.isFinite(Number(s?.start)) ? Number(s.start) : cursor;
    const rawEnd = Number(s?.end);
    const end = Number.isFinite(rawEnd) && rawEnd > start ? rawEnd : start + 8;
    cursor = end;
    return { start, end };
  });
}
/** Length of the original video in seconds, or null when the analysis did not record it. */
export function sourceReelSeconds(source: any, shots: any[]): number | null {
  const dna = source?.dna ?? source?.dna_analysis ?? {};
  const video = source?.evidence?.video ?? dna.verifiedVideo ?? {};
  const recorded = Number(video.durationSec ?? source?.scraped_data?.videoDuration ?? source?.scrapedData?.videoDuration);
  if (Number.isFinite(recorded) && recorded > 0) return recorded;
  const all = spans(shots);
  const covered = all.reduce((n, s) => n + (s.end - s.start), 0);
  return all.length && shots.some(s => Number.isFinite(Number(s?.end))) ? covered : null;
}
/** The remake's length: what the owner chose, else the original's length, never over one minute. */
export function reelTargetSeconds(sourceSeconds: number | null, chosen?: number | null): number | null {
  if (chosen && chosen > 0) return clampReelSeconds(chosen);
  return sourceSeconds === null ? null : clampReelSeconds(sourceSeconds);
}
const nearest = (n: number): ClipSeconds => (n <= 5 ? 4 : n <= 7 ? 6 : n <= 9 ? 8 : 10);

/**
 * Cuts the source shots into clips of 4 to 10 seconds that add up to the target length.
 * "shots" uses as few clips as fit; "frames" starts a new clip (and a new pair of pictures) about every 4 seconds.
 * A shot longer than one clip becomes several back-to-back parts; each later part starts on the picture the part before ended on.
 */
export function planReelSegments(shots: any[], targetSeconds: number | null, detail: ReelDetail = 'shots'): ReelSegment[] {
  const all = spans(shots);
  if (!all.length) return [];
  const lengths = all.map(s => Math.max(0.5, s.end - s.start));
  const total = lengths.reduce((a, b) => a + b, 0);
  const target = targetSeconds === null ? null : clampReelSeconds(targetSeconds);
  const scale = target === null ? 1 : target / total;
  const want = lengths.map(l => l * scale);
  const max = detail === 'frames' ? 4 : 10;
  const sizes: number[][] = want.map(w => {
    const parts = detail === 'frames' ? Math.max(1, Math.round(w / 4)) : Math.max(1, Math.ceil((w - 1) / 10));
    return Array.from({ length: parts }, () => (detail === 'frames' ? 4 : nearest(w / parts)));
  });
  const shotSum = (i: number) => (sizes[i] ?? []).reduce((a, b) => a + b, 0);
  const sum = () => sizes.reduce((n, _, i) => n + shotSum(i), 0);
  const order = (dir: 1 | -1) => sizes.map((_, i) => i).sort((a, b) => dir * ((shotSum(b) - (want[b] ?? 0)) - (shotSum(a) - (want[a] ?? 0))));
  if (target !== null) for (let guard = 0; guard < 200; guard++) {
    const diff = sum() - target;
    if (diff >= 2) {
      // Too long: shorten a clip in the shot that overshoots most, else drop a part.
      let done = false;
      for (const i of order(1)) { const s = sizes[i] ?? []; const big = s.indexOf(Math.max(...s)); if ((s[big] ?? 0) > 4) { s[big] = (s[big] ?? 0) - 2; done = true; break; } }
      if (!done) for (const i of order(1)) { const s = sizes[i] ?? []; if (s.length > 1) { s.pop(); done = true; break; } }
      if (!done) break;
    } else if (diff <= -2) {
      // Too short: lengthen a clip in the shot that falls shortest, else add a part.
      let done = false;
      const cap = diff === -2 && detail === 'frames' ? 6 : max;
      for (const i of order(-1)) { const s = sizes[i] ?? []; const small = s.indexOf(Math.min(...s)); if ((s[small] ?? 0) < cap) { s[small] = (s[small] ?? 0) + 2; done = true; break; } }
      if (!done) { const i = order(-1)[0] ?? 0; (sizes[i] ?? []).push(4); }
    } else break;
  }
  return sizes.flatMap((s, shot) => {
    const span = all[shot] ?? { start: 0, end: 8 }, whole = s.reduce((a, b) => a + b, 0);
    let before = 0;
    return s.map((duration, part) => {
      const at = (n: number) => Math.round((span.start + (span.end - span.start) * n / whole) * 100) / 100;
      const seg: ReelSegment = { shot, part, parts: s.length, sourceStart: at(before), sourceEnd: at(before + duration), duration: duration as ClipSeconds };
      before += duration;
      return seg;
    });
  });
}
export function reelPlanSeconds(segments: ReelSegment[]): number { return segments.reduce((n, s) => n + s.duration, 0); }
/** The source moments a picture is copied from: the start and end of every clip, nudged inside the video. */
export function reelFrameTimes(segments: ReelSegment[]): number[] {
  const times = segments.flatMap(s => [s.sourceStart + (s.part === 0 ? 0.05 : 0), Math.max(s.sourceStart, s.sourceEnd - (s.part === s.parts - 1 ? 0.15 : 0))]);
  return [...new Set(times.map(t => Math.round(t * 100) / 100))].sort((a, b) => a - b);
}
/** The saved source frame closest to a moment, when one was captured within a third of a second of it. */
export function frameNear(frames: { time: number; path: string }[] | undefined, time: number): string | undefined {
  let best: { time: number; path: string } | undefined;
  for (const f of frames ?? []) if (!best || Math.abs(f.time - time) < Math.abs(best.time - time)) best = f;
  return best && Math.abs(best.time - time) <= 0.35 ? best.path : undefined;
}
