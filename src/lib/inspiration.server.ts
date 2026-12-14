import { createVideo, pollVideo } from './inspiration-video-gateway.server';
import { visualMotionPrompt } from './visual-generation';
import { OMNI, FALLBACK_VIDEO_MODEL, buildVideoRequest, clipResolution, clipSeconds, supportsEndFrame, type VideoModelId } from './video-models';
import { toBase64 } from './analysis-ai.server';
import { friendlyVideoError } from './friendly-errors';

export const INSPIRATION_BUCKET = 'video-inspiration';
export class StudioGatewayError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function safeGatewayError(res: Response) {
  const j = await res.json().catch(() => null) as any;
  return new StudioGatewayError(res.status, j?.message ?? j?.error?.message ?? `AI request failed (${res.status}).`);
}
export async function loadInspirationImage(path: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await supabaseAdmin.storage.from(INSPIRATION_BUCKET).download(path);
  if (error || !data) throw new Error('Saved image could not be loaded.');
  if (data.size > 10 * 1024 * 1024) throw new Error('Reference image exceeds 10MB.');
  return { bytesBase64Encoded: toBase64(new Uint8Array(await data.arrayBuffer())), mimeType: data.type || 'image/png' };
}
export async function submitApprovedAttempt(attempt: any, apiKey: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data: scene, error } = await supabaseAdmin.from('storyboard_scenes').select('*').eq('id', attempt.scene_id).eq('user_id', attempt.user_id).single();
  if (error || !scene?.still_path || scene.revision !== attempt.scene_revision || scene.approved_revision !== scene.revision) throw new Error('Scene approval changed; animation was not submitted.');
  if (!scene.still_path.startsWith(`${attempt.user_id}/${attempt.project_id}/stills/`)) throw new Error('Use a generated Studio still for animation. Source media is never sent to the video generator.');
  const { data: project } = await supabaseAdmin.from('video_inspiration_projects').select('pause_reason').eq('id', attempt.project_id).single();
  if (project?.pause_reason) throw new Error(project.pause_reason);
  const { data: won } = await supabaseAdmin.from('scene_attempts').update({ status: 'submitting', updated_at: new Date().toISOString() }).eq('id', attempt.id).eq('status', 'claimed').select('id').maybeSingle();
  if (!won) return;
  const config = { baseURL: 'https://ai.gateway.lovable.dev', apiKey, model: attempt.model };
  const start = await loadInspirationImage(scene.still_path);
  const prompt = visualMotionPrompt(scene, attempt.prompt_snapshot, scene.duration);
  await supabaseAdmin.from('scene_attempts').update({ prompt_snapshot: prompt }).eq('id', attempt.id);
  // The approved start still is the first frame; an approved end still is the last frame on every model that accepts one.
  const endPath = (scene as any).end_still_path as string | null;
  const end = endPath?.startsWith(`${attempt.user_id}/${attempt.project_id}/stills/`) && supportsEndFrame(attempt.model) ? await loadInspirationImage(endPath) : null;
  const seconds = attempt.seconds || clipSeconds(attempt.model, scene.duration, Boolean(end));
  const body = (model: VideoModelId, s: number) => buildVideoRequest(model, { prompt, start, end, seconds: s, resolution: clipResolution(model, attempt.resolution, s), audio: attempt.generate_audio === true });
  let job;
  try {
    try { job = await createVideo(config, body(attempt.model, seconds)); }
    catch (e) {
      // A request Omni rejects outright never ran, so the same paid attempt may go to the fallback when it renders the same length.
      const sameLength = clipSeconds(FALLBACK_VIDEO_MODEL, seconds, Boolean(end)) === seconds;
      if (attempt.model !== OMNI || ![400, 422].includes((e as any).status) || !sameLength) throw e;
      await supabaseAdmin.from('scene_attempts').update({ model: FALLBACK_VIDEO_MODEL }).eq('id', attempt.id);
      job = await createVideo({ ...config, model: FALLBACK_VIDEO_MODEL }, body(FALLBACK_VIDEO_MODEL, seconds));
    }
  }
  catch (e) {
    if (!(e as any).status) {
      await supabaseAdmin.from('scene_attempts').update({ status: 'submission_unknown', failure_reason: 'Submission response was lost. Do not retry until reconciled.', lease_until: null }).eq('id', attempt.id);
      await supabaseAdmin.from('video_inspiration_projects').update({ pause_reason: 'Animation submission needs reconciliation; no paid retry is allowed.' }).eq('id', attempt.project_id);
    }
    throw e;
  }
  if (!job.id) throw new Error('AI job returned no durable job ID; do not retry automatically.');
  const { error: saveError } = await supabaseAdmin.from('scene_attempts').update({ gateway_job_id: job.id, status: job.status, lease_until: null, updated_at: new Date().toISOString() }).eq('id', attempt.id);
  if (saveError) {
    await supabaseAdmin.from('scene_attempts').update({ status: 'submission_unknown', gateway_job_id: job.id, failure_reason: 'Submitted job needs reconciliation. Do not resubmit.' }).eq('id', attempt.id);
    throw new Error('Submitted job needs reconciliation; no automatic retry is allowed.');
  }
  await supabaseAdmin.rpc('arm_inspiration_collector');
}
export async function collectAttempt(attempt: any, apiKey: string) {
  if (!attempt.gateway_job_id || attempt.status === 'completed' || attempt.status === 'failed') return;
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const now = new Date();
  const { data: locked } = await supabaseAdmin.from('scene_attempts').update({ lease_until: new Date(now.getTime() + 120000).toISOString() }).eq('id', attempt.id).in('status', ['queued','in_progress','collecting']).or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`).select('id').maybeSingle();
  if (!locked) return;
  let job;
  try { job = await pollVideo({ baseURL: 'https://ai.gateway.lovable.dev', apiKey, model: attempt.model }, attempt.gateway_job_id); }
  catch (e) { await supabaseAdmin.from('scene_attempts').update({ lease_until: null }).eq('id', attempt.id); throw e; }
  if (job.status === 'failed') {
    await supabaseAdmin.rpc('fail_inspiration_attempt', { p_attempt: attempt.id, p_reason: friendlyVideoError(job.error?.message) ?? 'Animation failed.' });
    return;
  }
  if (job.status !== 'completed') {
    await supabaseAdmin.from('scene_attempts').update({ status: job.status, lease_until: null, updated_at: new Date().toISOString() }).eq('id', attempt.id).in('status', ['queued','in_progress','collecting']);
    return;
  }
  const { data: won } = await supabaseAdmin.from('scene_attempts').update({ status: 'collecting' }).eq('id', attempt.id).in('status', ['queued','in_progress','collecting']).select('id').maybeSingle();
  if (!won) return;
  const path = `${attempt.user_id}/${attempt.project_id}/clips/${attempt.id}.mp4`;
  try {
    const res = await fetch(`https://ai.gateway.lovable.dev/v1/videos/${encodeURIComponent(attempt.gateway_job_id)}/content`, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) throw await safeGatewayError(res);
    if (Number(res.headers.get('content-length') ?? 0) > 50 * 1024 * 1024) throw new Error('Clip exceeds the 50MB limit.');
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.length || bytes.length > 50 * 1024 * 1024) throw new Error('Clip is empty or exceeds the 50MB limit.');
    const { error } = await supabaseAdmin.storage.from(INSPIRATION_BUCKET).upload(path, bytes, { contentType: 'video/mp4', upsert: true });
    if (error) throw new Error(error.message);
    const { error: saved } = await supabaseAdmin.from('scene_attempts').update({ status: 'completed', result_url: path, lease_until: null, updated_at: new Date().toISOString() }).eq('id', attempt.id);
    if (saved) throw new Error(saved.message);
    await supabaseAdmin.from('storyboard_scenes').update({ status: 'animated', selected_attempt_id:attempt.id }).eq('id', attempt.scene_id).eq('revision',attempt.scene_revision);
  } catch (e) {
    await supabaseAdmin.from('scene_attempts').update({ lease_until: null, failure_reason: `Clip generated; saving needs recovery: ${(e as Error).message}` }).eq('id', attempt.id);
    throw e;
  }
}

/** Bounded read-only-provider collector. Never starts or retries paid generation. */
export async function collectPending(apiKey: string, owner?: string) {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  let q = supabaseAdmin.from('scene_attempts').select('*').in('status', ['queued', 'in_progress', 'collecting']).not('gateway_job_id', 'is', null).order('updated_at').limit(4);
  if (owner) q = q.eq('user_id', owner);
  const { data } = await q;
  let collected = 0;
  for (const a of data ?? []) {
    const { data: project } = await supabaseAdmin.from('video_inspiration_projects').select('pause_reason').eq('id', a.project_id).single();
    if (project?.pause_reason) continue;
    try { await collectAttempt(a, apiKey); collected++; }
    catch (e) {
      const status = (e as any).status;
      if ([401, 402, 403, 404].includes(status)) {
        await supabaseAdmin.from('video_inspiration_projects').update({ pause_reason: (e as Error).message }).eq('id', a.project_id);
        break;
      }
    }
  }
  // Start the next waiting scene of any video whose current clip has settled.
  let waiting = (supabaseAdmin as any).from('video_inspiration_projects').select('id,animation_queue').is('pause_reason', null).order('updated_at', { ascending: false }).limit(200);
  if (owner) waiting = waiting.eq('user_id', owner);
  const { data: queued } = await waiting;
  const { advanceAnimationQueue, queueItems } = await import('./animation-queue.server');
  for (const p of queued ?? []) if (queueItems(p.animation_queue).length) await advanceAnimationQueue(p.id, apiKey).catch(() => {});
  return collected;
}