import { describe, expect, it } from 'vitest';
import { animationProgress } from './animation-progress';
const scenes = [{ id: 'one', scene_order: 0, revision: 2 }, { id: 'two', scene_order: 1, revision: 2 }, { id: 'three', scene_order: 2, revision: 2 }];
const attempt = (scene_id: string, status: string, created_at = '2026-12-14T01:42:00Z', scene_revision = 2) => ({scene_id, status, operation:'animate', created_at, scene_revision});
describe('saved animation progress', () => {
  it.each(['claimed','submitting','queued','in_progress','collecting','submission_unknown'])('shows %s as active, with unsent scenes waiting', status => {
    const p = animationProgress(scenes, [attempt('one',status)]);
    expect(p.active).toBe(true); expect(p.items.map(i=>i.state)).toEqual(['running','waiting','waiting']); expect(p.percent).toBe(0);
  });
  it('uses finished clips, not elapsed time, for the percentage', () => {
    const p=animationProgress(scenes,[attempt('one','completed'),attempt('two','in_progress')]);
    expect(p.percent).toBe(33); expect(p.done).toBe(1); expect(p.stage).toBe('Animating scene 2 of 3');
  });
  it('ignores older attempts and older revisions', () => {
    const p=animationProgress(scenes,[attempt('one','in_progress'),attempt('one','completed','2026-12-14T01:40:00Z'),attempt('two','completed','2026-12-14T01:43:00Z',1)]);
    expect(p.items.map(i=>i.state)).toEqual(['running','waiting','waiting']); expect(p.percent).toBe(0);
  });
  it('shows a queue immediately before the first request returns', () => {
    const p=animationProgress(scenes,[],['one','two','three']); expect(p.active).toBe(true); expect(p.stage).toBe('Preparing the next scene'); expect(p.items.every(i=>i.state==='waiting')).toBe(true);
  });
  it('only completes after every scene finishes', () => {
    expect(animationProgress(scenes,scenes.map(s=>attempt(s.id,'completed'))).percent).toBe(100);
    expect(animationProgress(scenes,[attempt('one','completed'),attempt('two','failed')]).percent).toBe(33);
  });
});