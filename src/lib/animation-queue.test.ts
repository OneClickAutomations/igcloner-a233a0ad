import { describe, expect, it } from 'vitest';
import { queueItems, stopsQueue } from './animation-queue.server';
import { animationProgress } from './animation-progress';

describe('saved animation queue', () => {
  it('running out of video credits stops the rest of the queue', () => {
    expect(stopsQueue('Insufficient credits: required 5, available 2')).toBe(true);
    expect(stopsQueue('Payment required', 402)).toBe(true);
  });
  it('a changed price or edited scene only skips that scene', () => {
    expect(stopsQueue('The price changed. Confirm a new quote.')).toBe(false);
    expect(stopsQueue('The scene changed. Review a new quote.')).toBe(false);
  });
  it('reads an empty or missing queue as nothing waiting', () => {
    expect(queueItems({})).toEqual([]); expect(queueItems(null)).toEqual([]);
  });
  it('a 9-scene video with 2 clips done and 6 saved in the queue is still active at 22%', () => {
    const scenes = Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, scene_order: i, revision: 1 }));
    const at = (id: string, status: string) => ({ scene_id: id, status, operation: 'animate', created_at: '2026-12-14T01:42:00Z', scene_revision: 1 });
    const p = animationProgress(scenes, [at('s0', 'completed'), at('s1', 'completed'), at('s2', 'in_progress')], ['s3', 's4', 's5', 's6', 's7', 's8']);
    expect(p.active).toBe(true); expect(p.percent).toBe(22); expect(p.items.filter(i => i.state === 'waiting')).toHaveLength(6);
  });
});
