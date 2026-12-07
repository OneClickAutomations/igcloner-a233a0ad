import { describe, it, expect } from 'vitest';
import { detectKeyMoment, hookHasInstant, pairCredits, shotStillsApproved, stillFramesToMake, stillLabels } from './still-pairs';
import { splitAtKeyMoment } from './video-models';
import { assertAnimationReady } from './inspiration';

describe('start + end still pairs', () => {
  it('draws the start and the end still together for a new shot', () => {
    expect(stillFramesToMake({})).toEqual(['first', 'last']);
    expect(stillFramesToMake({ still_path: 'a' })).toEqual(['last']);
    expect(stillFramesToMake({ still_path: 'a', end_still_path: 'b' })).toEqual([]);
  });
  it('prices the pair together: one still price per picture', () => {
    expect(pairCredits(7, [{}, { still_path: 'a' }])).toBe(21);
  });
  it('a key-moment second half reuses the first half’s end still as its start', () => {
    expect(stillFramesToMake({ scene_input: { startsFromPreviousEnd: true } })).toEqual(['last']);
    expect(stillLabels({ scene_input: { startsFromPreviousEnd: true } })).toEqual({ start: 'Key moment', end: 'End' });
    expect(stillLabels({ scene_input: { keyMomentEnd: true } })).toEqual({ start: 'Start', end: 'Key moment' });
  });
  it('allows animation only when every still of the shot is approved', () => {
    const base = { still_path: 'a', approved_at: 'now', approved_revision: 2, revision: 2 };
    expect(shotStillsApproved(base)).toBe(false);
    expect(shotStillsApproved({ ...base, end_still_path: 'b' })).toBe(false);
    expect(shotStillsApproved({ ...base, end_still_path: 'b', end_approved_at: 'now' })).toBe(true);
    expect(shotStillsApproved({ ...base, approved_revision: 1, end_still_path: 'b', end_approved_at: 'now' })).toBe(false);
    const scene = { ...base, object_checks: [], action_objects: [] as { name: string; state: string }[] };
    expect(() => assertAnimationReady({ ...scene, end_still_path: 'b', end_approved_at: null })).toThrow(/end still/);
    expect(() => assertAnimationReady({ ...scene, end_still_path: 'b', end_approved_at: 'now' })).not.toThrow();
  });
});

describe('key-moment detection and split', () => {
  const shots = [
    { text: 'A woman lines up three bottles on a wooden table', duration: 4 },
    { text: 'She spins and swings her leg at the bottles, her foot hits the table edge', duration: 8 },
    { text: 'She throws her arms up and celebrates', duration: 6 },
  ];
  it('finds the shot that holds the instant the hook depends on', () => {
    expect(detectKeyMoment('She tries to kick the bottles but misses and kicks the table, then celebrates anyway', shots)).toBe(1);
  });
  it('adds no key moment when the hook has no single instant', () => {
    expect(hookHasInstant('A calm morning routine told with soft captions')).toBe(false);
    expect(detectKeyMoment('A calm morning routine told with soft captions', shots)).toBe(-1);
  });
  it('skips shots too short to split and projects that already have one', () => {
    expect(detectKeyMoment('She misses the kick', [{ text: 'She misses the kick', duration: 4 }])).toBe(-1);
    expect(detectKeyMoment('She misses the kick', [{ text: 'She misses the kick', duration: 8, split: true }])).toBe(-1);
  });
  it('splits the shot into two clips that add up to its length', () => {
    expect(splitAtKeyMoment(8)).toEqual([4, 4]);
    expect(splitAtKeyMoment(7)).toEqual([4, 3]);
    expect(splitAtKeyMoment(5)).toBeNull();
  });
});
