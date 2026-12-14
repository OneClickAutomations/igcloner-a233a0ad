import { sceneHasRealPerson, assertAnimationReady, type ObjectCheck } from './inspiration';
import { planClip } from './video-models';

/** One scene waiting to be animated at the price the owner confirmed with their click. */
export type QueuedClip = { sceneId: string; requestKey: string; revision: number; confirmedCredits: number; model: string; resolution: '720p' | '1080p'; audio: boolean };
export type AnimationQueue = { items?: QueuedClip[]; error?: string | null };
export const queueItems = (q: unknown): QueuedClip[] => (Array.isArray((q as AnimationQueue | null)?.items) ? (q as AnimationQueue).items! : []);

const admin = async () => (await import('@/integrations/supabase/client.server')).supabaseAdmin as any;

/** What the shot needs from a video model: its length, whether an end frame exists, and whether it shows a real person. */
export async function shotNeeds(supabase: any, userId: string, s: any, requested: any) {
  const { data: project } = await supabase.from('video_inspiration_projects').select('analysis_id').eq('id', s.project_id).eq('user_id', userId).maybeSingle();
  const { likenessAllowed } = await import('./clone-copy.functions');
  const likeness = await likenessAllowed(supabase, userId, project?.analysis_id);
  const { data: refs } = await supabase.from('reference_assets').select('id,kind,storage_path,enabled,project_id').eq('user_id', userId);
  return { seconds: s.duration as number, hasEndFrame: Boolean(s.end_still_path), realPerson: sceneHasRealPerson(s, refs ?? [], likeness), requested };
}

/** Charges and submits one scene, or reports that another clip of this video is still running. Never retries. */
export async function startAnimation(userId: string, input: QueuedClip, apiKey: string): Promise<{ busy: true } | { busy?: false; attemptId: string }> {
  const db = await admin();
  const { data: s } = await db.from('storyboard_scenes').select('*').eq('id', input.sceneId).eq('user_id', userId).maybeSingle();
  if (!s) throw new Error('Scene not found.');
  assertAnimationReady({ ...s, action_objects: s.action_objects as any, object_checks: s.object_checks as unknown as ObjectCheck[] });
  if (!s.end_still_path || !s.end_approved_at) throw new Error('Generate and approve the end still before animation.');
  if (input.revision !== s.revision) throw new Error('The scene changed. Review a new quote.');
  const clip = planClip({ ...await shotNeeds(db, userId, s, input.model), resolution: input.resolution });
  const price = clip.videoCredits;
  if (price !== input.confirmedCredits) throw new Error('The price changed. Confirm a new quote.');
  const referenceIds = (s.scene_input as { referenceIds?: string[] })?.referenceIds;
  let referenceQuery = db.from('reference_assets').select('id').eq('user_id', userId);
  referenceQuery = Array.isArray(referenceIds) ? referenceQuery.in('id', referenceIds) : referenceQuery.eq('enabled', true).or(`project_id.is.null,project_id.eq.${s.project_id}`);
  const { data: refs } = await referenceQuery;
  const { data: claim, error } = await db.rpc('claim_inspiration_attempt', { p_user: userId, p_scene: s.id, p_request: input.requestKey, p_operation: 'animate', p_model: clip.model, p_billed: price, p_workspace: clip.workspaceCredits, p_references: (refs ?? []).map((r: any) => r.id) });
  if (error) throw new Error(error.message);
  const c = claim as any;
  if (c.busy) return { busy: true };
  if (c.existing) return { attemptId: c.attempt.id };
  const history = Array.isArray(s.review_history) ? s.review_history : [];
  const last = history.at(-1) as { instruction?: string; revision?: number } | undefined;
  const promptSnapshot = `${s.motion_prompt}${last?.revision === s.revision && last?.instruction ? `\nRequested change: ${last?.instruction}` : ''}`;
  const { error: snapshotError } = await db.from('scene_attempts').update({ prompt_snapshot: promptSnapshot, seconds: clip.seconds, resolution: clip.resolution, generate_audio: input.audio }).eq('id', c.attempt.id).eq('status', 'claimed');
  if (snapshotError) { await db.rpc('fail_inspiration_attempt', { p_attempt: c.attempt.id, p_reason: 'Shot instructions could not be saved.' }); throw new Error('Shot instructions could not be saved. Credits refunded.'); }
  try {
    const { submitApprovedAttempt } = await import('./inspiration.server');
    await submitApprovedAttempt({ ...c.attempt, prompt_snapshot: promptSnapshot, seconds: clip.seconds, resolution: clip.resolution, generate_audio: input.audio }, apiKey);
  } catch (e) {
    const status = (e as any).status;
    if ([402, 403, 404].includes(status)) await db.from('video_inspiration_projects').update({ pause_reason: (e as Error).message }).eq('id', s.project_id);
    const { data: current } = await db.from('scene_attempts').select('status').eq('id', c.attempt.id).single();
    if (current?.status !== 'submission_unknown') await db.rpc('fail_inspiration_attempt', { p_attempt: c.attempt.id, p_reason: (e as Error).message });
    throw e;
  }
  return { attemptId: c.attempt.id };
}

/** Adds scenes to the video's saved queue (one entry per scene; a newer click replaces the older entry). */
export async function enqueueAnimation(projectId: string, userId: string, items: QueuedClip[]) {
  const db = await admin();
  const { data: p } = await db.from('video_inspiration_projects').select('animation_queue').eq('id', projectId).eq('user_id', userId).maybeSingle();
  if (!p) throw new Error('Video not found.');
  const kept = queueItems(p.animation_queue).filter(e => !items.some(i => i.sceneId === e.sceneId));
  const { error } = await db.from('video_inspiration_projects').update({ animation_queue: { items: [...kept, ...items], error: null }, updated_at: new Date().toISOString() }).eq('id', projectId).eq('user_id', userId);
  if (error) throw new Error('The animation queue could not be saved. Nothing was charged.');
  await db.rpc('arm_inspiration_collector');
}

/** Whether a failure should stop the rest of the queue (no credits, access problem) or only skip that scene. */
export function stopsQueue(message: string, status?: number) {
  return [401, 402, 403, 404, 429].includes(status ?? 0) || /insufficient|paused|reconcil|not configured/i.test(message);
}

/**
 * Starts the next waiting scene when nothing else in the video is animating. Runs from the background collector and
 * from the open page, so the queue keeps moving after the owner leaves. A scene whose price or picture changed is
 * skipped with a saved reason; running out of credits stops the queue. Nothing is ever charged above the confirmed price.
 */
export async function advanceAnimationQueue(projectId: string, apiKey: string) {
  const db = await admin();
  for (let guard = 0; guard < 40; guard++) {
    const { data: p } = await db.from('video_inspiration_projects').select('user_id,pause_reason,animation_queue').eq('id', projectId).maybeSingle();
    const items = queueItems(p?.animation_queue);
    const item = items[0];
    if (!p || p.pause_reason || !item) return;
    let problem: string | null = null, stop = false;
    try { const r = await startAnimation(p.user_id, item, apiKey); if (r.busy) return; }
    catch (e) { problem = (e as Error).message.slice(0, 300); stop = stopsQueue(problem, (e as any).status); }
    const { data: fresh } = await db.from('video_inspiration_projects').select('animation_queue').eq('id', projectId).maybeSingle();
    const rest = stop ? [] : queueItems(fresh?.animation_queue).filter(i => i.requestKey !== item.requestKey);
    const { data: scene } = problem ? await db.from('storyboard_scenes').select('scene_order').eq('id', item.sceneId).maybeSingle() : { data: null };
    const error = problem ? `Scene ${(scene?.scene_order ?? 0) + 1} was not animated: ${problem}${stop ? ' The remaining scenes were not charged.' : ''}` : ((fresh?.animation_queue as AnimationQueue | null)?.error ?? null);
    await db.from('video_inspiration_projects').update({ animation_queue: { items: rest, error } }).eq('id', projectId);
    if (!problem) return;
  }
}
