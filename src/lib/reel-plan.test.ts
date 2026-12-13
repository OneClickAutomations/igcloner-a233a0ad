import { describe, expect, it } from 'vitest';
import { planReelSegments, reelPlanSeconds, reelTargetSeconds, sourceReelSeconds, reelFrameTimes, frameNear } from './reel-plan';

const oneShot = (end: number) => [{ start: 0, end }];
describe('reel length plan', () => {
  it('a 30 second reel is remade as 30 seconds by default', () => {
    const target = reelTargetSeconds(sourceReelSeconds({ evidence: { video: { durationSec: 30 } } }, oneShot(30)));
    expect(target).toBe(30);
    expect(reelPlanSeconds(planReelSegments(oneShot(30), target))).toBe(30);
  });
  it('a 20 second reel with two shots is 20 seconds, not two short clips', () => {
    const shots = [{ start: 0, end: 12 }, { start: 12, end: 20 }];
    const plan = planReelSegments(shots, reelTargetSeconds(sourceReelSeconds({}, shots)));
    expect(reelPlanSeconds(plan)).toBe(20);
    expect(plan.length).toBeGreaterThan(2);
  });
  it('the owner can shorten or extend, up to one minute', () => {
    expect(reelTargetSeconds(30, 12)).toBe(12);
    expect(reelTargetSeconds(30, 90)).toBe(60);
    expect(reelTargetSeconds(200)).toBe(60);
    expect(reelPlanSeconds(planReelSegments(oneShot(30), 60))).toBe(60);
    expect(reelPlanSeconds(planReelSegments(oneShot(30), 12))).toBe(12);
  });
  it('frame by frame starts a new clip about every 4 seconds', () => {
    const plan = planReelSegments(oneShot(30), 30, 'frames');
    expect(reelPlanSeconds(plan)).toBe(30);
    expect(plan.length).toBeGreaterThanOrEqual(7);
    expect(plan.length).toBeGreaterThan(planReelSegments(oneShot(30), 30, 'shots').length);
  });
  it('parts of one shot run back to back across the whole source shot', () => {
    const plan = planReelSegments(oneShot(30), 30);
    expect(plan[0]?.sourceStart).toBe(0);
    expect(plan.at(-1)?.sourceEnd).toBe(30);
    plan.slice(1).forEach((p, i) => expect(p.sourceStart).toBe(plan[i]?.sourceEnd));
    expect(plan.every(p => [4, 6, 8, 10].includes(p.duration))).toBe(true);
  });
  it('short shots keep one clip each', () => {
    const shots = [{ start: 0, end: 4 }, { start: 4, end: 10 }];
    expect(planReelSegments(shots, 10).map(p => p.duration)).toEqual([4, 6]);
  });
  it('pictures are copied from the frame captured at each clip boundary', () => {
    const times = reelFrameTimes(planReelSegments(oneShot(16), 16));
    expect(times[0]).toBe(0.05);
    expect(frameNear([{ time: 8, path: 'a' }, { time: 15.85, path: 'b' }], 8)).toBe('a');
    expect(frameNear([{ time: 8, path: 'a' }], 12)).toBeUndefined();
  });
});
