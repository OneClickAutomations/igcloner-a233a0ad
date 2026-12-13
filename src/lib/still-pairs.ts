/** Browser-safe: every reel shot has a start still and an end still; a key-moment shot adds one in the middle. */
export type PairScene = {
  still_path?: string | null; end_still_path?: string | null; approved_at?: string | null; approved_revision?: number | null;
  revision?: number; end_approved_at?: string | null; duration?: number; scene_input?: unknown;
};
type Flags = { startsFromPreviousEnd?: boolean; keyMomentEnd?: boolean; segment?: { part: number; parts: number } };
const flags = (s: PairScene) => ((s.scene_input ?? {}) as Flags);

/** The pictures still to draw for a shot, in order. A key-moment second half starts on the first half's end still. */
export function stillFramesToMake(s: PairScene): ('first' | 'last')[] {
  const shared = flags(s).startsFromPreviousEnd === true;
  const out: ('first' | 'last')[] = [];
  if (!s.still_path && !shared) out.push('first');
  if (!s.end_still_path) out.push('last');
  return out;
}
/** Start and end are priced together: one still price per picture drawn. */
export function pairCredits(perStill: number, scenes: PairScene[]): number {
  return scenes.reduce((n, s) => n + stillFramesToMake(s).length, 0) * perStill;
}
export function stillLabels(s: PairScene): { start: string; end: string } {
  const f = flags(s);
  if (f.segment) return { start: f.startsFromPreviousEnd ? 'Continues' : 'Start', end: 'End' };
  return { start: f.startsFromPreviousEnd ? 'Key moment' : 'Start', end: f.keyMomentEnd ? 'Key moment' : 'End' };
}
export function startApproved(s: PairScene) { return Boolean(s.still_path && s.approved_at && s.approved_revision === s.revision); }
export function endApproved(s: PairScene) { return Boolean(s.end_still_path && s.end_approved_at); }
/** Animation is allowed only when every still the shot has is approved. */
export function shotStillsApproved(s: PairScene) { return startApproved(s) && endApproved(s); }

const INSTANT = /\b(kick|hit|strik|struck|slam|smash|punch|miss|fall|fell|trip|slip|drop|crash|catch|caught|reveal|land|splash|break|broke|shatter|pop|explod|collid|bump|knock|spill|throw|toss|impact|bang|slap)\w*/gi;
const stems = (t: string) => new Set((t.toLowerCase().match(/[a-z]{4,}/g) ?? []).map(w => w.slice(0, 5)));
/** True when the confirmed hook turns on one instant: an impact, a miss, a fall, a reveal, a catch. */
export function hookHasInstant(hook: string) { INSTANT.lastIndex = 0; return INSTANT.test(hook); }
/**
 * Which shot holds the instant the hook depends on, or -1. Only shots long enough to split (6s+) qualify;
 * the shot sharing the most of the hook's words wins, with a bonus for sharing the instant itself.
 */
export function detectKeyMoment(hook: string, shots: { text: string; duration: number; split?: boolean }[]): number {
  if (!hookHasInstant(hook) || shots.some(s => s.split)) return -1;
  const hookStems = stems(hook), instants = new Set((hook.match(INSTANT) ?? []).map(w => w.toLowerCase().slice(0, 4)));
  let best = -1, bestScore = 0;
  shots.forEach((s, i) => {
    if (s.duration < 6) return;
    const own = stems(s.text); let score = 0;
    for (const w of hookStems) if (own.has(w)) score++;
    for (const w of instants) if (s.text.toLowerCase().includes(w)) score += 2;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  if (best < 0) { const long = shots.map((s, i) => ({ s, i })).filter(x => x.s.duration >= 6); if (long.length === 1 && shots.length === 1) return long[0]?.i ?? -1; }
  return best;
}
