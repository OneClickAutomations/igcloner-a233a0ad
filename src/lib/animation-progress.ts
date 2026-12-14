import type { JobItem } from './generation-jobs';

export const ACTIVE_ANIMATION_STATUSES = ['claimed', 'submitting', 'submission_unknown', 'queued', 'in_progress', 'collecting'];
type Attempt = { scene_id: string; operation: string; status: string; created_at: string; scene_revision?: number };
type Shot = { id: string; scene_order: number; revision?: number };

/** Saved attempts are authoritative; unsubmitted shots must never appear to be rendering. */
export function animationProgress(scenes: Shot[], attempts: Attempt[], queuedIds: string[] = []) {
  const latest = (s: Shot) => attempts.filter(a => a.operation === 'animate' && a.scene_id === s.id && (s.revision === undefined || a.scene_revision === undefined || a.scene_revision === s.revision)).sort((a,b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
  const shots = scenes.map(s => ({ scene: s, attempt: latest(s) }));
  const live = shots.filter(s => s.attempt && ACTIVE_ANIMATION_STATUSES.includes(s.attempt.status));
  const done = shots.filter(s => s.attempt?.status === 'completed').length;
  const items: JobItem[] = shots.map(({scene, attempt}) => ({
    label: `Scene ${scene.scene_order + 1}`,
    state: attempt?.status === 'completed' ? 'done' : attempt && ['failed','refunded'].includes(attempt.status) ? 'failed' : attempt && ACTIVE_ANIMATION_STATUSES.includes(attempt.status) ? 'running' : 'waiting',
  }));
  const current = live[0];
  const status = current?.attempt?.status;
  const phase = status === 'queued' ? 'Queued' : status === 'collecting' ? 'Saving' : status === 'submission_unknown' ? 'Checking submission' : status === 'claimed' || status === 'submitting' ? 'Submitting' : 'Animating';
  return { items, done, total: scenes.length, percent: scenes.length ? Math.floor(done / scenes.length * 100) : 0,
    active: live.length > 0 || queuedIds.length > 0,
    startedAt: live.length ? Math.min(...live.map(s => Date.parse(s.attempt?.created_at ?? ''))) : Date.now(),
    stage: current ? `${phase} scene ${current.scene.scene_order + 1} of ${scenes.length}` : queuedIds.length ? 'Preparing the next scene' : done === scenes.length && done > 0 ? 'Your video clips are ready' : 'Animation paused',
    uncertain: status === 'submission_unknown',
  };
}