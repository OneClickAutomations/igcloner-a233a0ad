import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { ReferenceKind, SceneInput, StudioModel, sceneHasRealPerson, buildScenePrompts, referencedActionObjects, priceFromWorkspaceCost, splitCachedObservations, missingActionObjects, type ObjectCheck } from './inspiration';
import { STUDIO_PRICING,monthlyCreditEquivalent,videoCreditsForWorkspace,videoBalanceQuote } from './studio-pricing';
import { PLANS } from './credits';
import { planClip, splitAtKeyMoment } from './video-models';
import { durationScenes } from './video-remake';
import { matchSourceVoice } from './voice-match';

const Id = z.string().uuid();
const Resolution = z.enum(['720p','1080p']).default('720p');
/** What the shot needs from a video model: its length, whether an end frame exists, and whether it shows a real person. */
async function shotNeeds(supabase: any, userId: string, s: any, requested: z.infer<typeof StudioModel>) {
  const { data: project } = await supabase.from('video_inspiration_projects').select('analysis_id').eq('id', s.project_id).maybeSingle();
  const { likenessAllowed } = await import('./clone-copy.functions');
  const likeness = await likenessAllowed(supabase, userId, project?.analysis_id);
  const { data: refs } = await supabase.from('reference_assets').select('id,kind,storage_path,enabled,project_id').eq('user_id', userId);
  return { seconds: s.duration as number, hasEndFrame: Boolean(s.end_still_path), realPerson: sceneHasRealPerson(s, refs ?? [], likeness), requested };
}
export const getInspirationStudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await supabaseAdmin.rpc('sweep_inspiration_stills', { p_user: userId });
    const { data: projects, error } = await supabase.from('video_inspiration_projects').select('*').order('updated_at', { ascending: false });
    if (error) throw new Error(error.message);
    const selected = data.projectId ? projects?.find(p => p.id === data.projectId) : projects?.[0];
    if (data.projectId && !selected) throw new Error('Project not found.');
    const { data: references } = await supabase.from('reference_assets').select('*').eq('user_id', userId).or(selected ? `project_id.is.null,project_id.eq.${selected.id}` : 'project_id.is.null').order('created_at');
    const { data: analyses } = await supabase.from('analyses').select('id,instagram_url,source_account,post_type').eq('user_id', userId).eq('analysis_status', 'ready').in('post_type', ['Reel', 'Video']).order('created_at', { ascending: false }).limit(50);
    const { data: scenes } = selected ? await supabase.from('storyboard_scenes').select('*').eq('project_id', selected.id).order('scene_order') : { data: [] };
    const { data: attempts } = selected ? await supabase.from('scene_attempts').select('*').eq('project_id', selected.id).order('created_at', { ascending: false }) : { data: [] };
    const { data: assemblies } = selected ? await supabase.from('assembly_jobs').select('id,project_id,status,billed,billing_balance,duration_seconds,environment,render_quote_usd,result_path,failure_reason,refunded_at,created_at').eq('project_id', selected.id).order('created_at', { ascending: false }) : { data: [] };
    const { data: narrations } = selected ? await supabase.from('film_narration_attempts').select('script,result_path,duration_seconds,captions,voice_id').eq('project_id', selected.id).eq('status','completed').order('created_at',{ascending:false}).limit(1) : { data: [] };
    const sign = async (path: string | null) => {
      if (!path || !path.startsWith(`${userId}/`)) return null;
      const { data: url } = await supabase.storage.from('video-inspiration').createSignedUrl(path, 3600);
      return url?.signedUrl ?? null;
    };
    const { data: sourceAnalysis } = selected?.analysis_id ? await supabase.from('analyses').select('id,instagram_url,source_account,dna_analysis,evidence').eq('id', selected.analysis_id).maybeSingle() : { data: null };
    const {data:profile}=await supabase.from('profiles').select('plan').eq('id',userId).maybeSingle();
    const plan=profile?.plan && profile.plan in PLANS ? PLANS[profile.plan as keyof typeof PLANS] : null;
    const {data:videoBalance,error:videoError}=await supabase.rpc('video_credit_balance',{p_user:userId});
    if(videoError)throw new Error('Video balance could not be loaded.');
    const { likenessAllowed } = await import('./clone-copy.functions');
    const exactLikeness = await likenessAllowed(supabase, userId, selected?.analysis_id);
    return {
      exactLikeness,
      projects: projects ?? [], selected: selected ?? null, analyses: analyses ?? [],
      references: await Promise.all((references ?? []).map(async r => ({ ...r, preview: await sign(r.storage_path) }))),
      scenes: await Promise.all((scenes ?? []).map(async s => ({ ...s, realPerson: sceneHasRealPerson(s, references ?? [], exactLikeness), preview: await sign(s.still_path), endPreview: await sign((s as any).end_still_path ?? null) }))),
      attempts: await Promise.all((attempts ?? []).map(async a => ({ ...a, preview: await sign(a.result_url) }))),
      assemblies: await Promise.all((assemblies ?? []).map(async a => ({ ...a, preview: await sign(a.result_path) }))),
      narration: narrations?.[0] ?? null,
      voiceRecommendation: matchSourceVoice(sourceAnalysis ?? selected),
      narrationConfigured: Boolean(process.env['ELEVENLABS_API_KEY']),
      assemblyConfigured: Boolean(process.env['SHOTSTACK_API_KEY'] || process.env['SHOTSTACK_SANDBOX_API_KEY']),
      usdPerWorkspaceCredit: STUDIO_PRICING.workspaceCreditUsd, stillWorkspaceQuote: STUDIO_PRICING.stillWorkspaceCredits,
      monthlyAllowance: plan?.monthly ? plan.credits : null,
      sourceAnalysis, storyboardPlanCredits: STUDIO_PRICING.storyboardPlanCredits, videoBalance: videoBalance??0, videoPricingApproved:STUDIO_PRICING.video.approved,
    };
  });

export const createInspirationProject = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ title: z.string().trim().min(1).max(100), analysisId: Id.optional() }).parse(d))
  .handler(async ({ data, context }) => {
    let observations = splitCachedObservations(null, null);
    const t0 = Date.now();
    if (data.analysisId) {
      const { data: a } = await context.supabase.from('analyses').select('evidence,transcript,transcript_segments,analysis_status').eq('user_id', context.userId).eq('id', data.analysisId).single();
      if (!a || a.analysis_status !== 'ready') throw new Error('A ready, owned analysis is required.');
      observations = splitCachedObservations(a.evidence, a.transcript, Array.isArray(a.transcript_segments) ? a.transcript_segments : []);
    }
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: p, error } = await supabaseAdmin.from('video_inspiration_projects').insert({ title: data.title, user_id: context.userId, analysis_id: data.analysisId ?? null, visual_observations: observations.visual, audio_observations: observations.audio, observation_notes: [...observations.limitations, `Cached import: 0 added AI credits; ${Date.now() - t0}ms.`] }).select('id').single();
    if (error || !p) throw new Error(error?.message ?? 'Project could not be created.');
    return p;
  });

export const saveInspirationScene = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id, sceneId: Id.optional(), scene: SceneInput }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: p } = await context.supabase.from('video_inspiration_projects').select('id').eq('id', data.projectId).single();
    if (!p) throw new Error('Project not found.');
    if (data.sceneId) {
      const { data: old } = await context.supabase.from('storyboard_scenes').select('id').eq('id', data.sceneId).eq('project_id', p.id).single();
      if (!old) throw new Error('Scene not found.');
    }
    const prompts = buildScenePrompts(data.scene);
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const values = { project_id: p.id, user_id: context.userId, duration: data.scene.duration, still_prompt: prompts.stillPrompt, motion_prompt: prompts.motionPrompt, action_objects: data.scene.objects, scene_input: data.scene, object_checks: [] };
    if (data.sceneId) {
      const { error } = await supabaseAdmin.from('storyboard_scenes').update({ ...values, approved_at: null, approved_revision: null, status: 'still_ready' }).eq('id', data.sceneId).eq('user_id', context.userId);
      if (error) throw new Error(error.message);
      return { id: data.sceneId };
    }
    const { data: last } = await context.supabase.from('storyboard_scenes').select('scene_order').eq('project_id', p.id).order('scene_order', { ascending: false }).limit(1);
    const { data: s, error } = await supabaseAdmin.from('storyboard_scenes').insert({ ...values, scene_order: (last?.[0]?.scene_order ?? -1) + 1 }).select('id').single();
    if (error || !s) throw new Error(error?.message ?? 'Scene could not be saved.');
    return s;
  });

export const manageInspirationReference = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.discriminatedUnion('action', [
    z.object({ action: z.literal('upload'), kind: ReferenceKind, filename: z.string().max(120), mime: z.enum(['image/jpeg','image/png','image/webp']), base64: z.string().max(14_000_000) }),
    z.object({ action: z.literal('toggle'), id: Id, enabled: z.boolean() }),
    z.object({ action: z.literal('delete'), id: Id }),
  ]).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (data.action === 'upload') {
      const raw = atob(data.base64); const bytes = Uint8Array.from(raw, c => c.charCodeAt(0));
      if (!bytes.length || bytes.length > 10 * 1024 * 1024) throw new Error('Reference must be an image under 10MB.');
      const { imageSize } = await import('./clone-rules');
      if (!imageSize(bytes)) throw new Error('The file is not a readable image.');
      const path = `${context.userId}/references/${crypto.randomUUID()}.${data.mime.split('/')[1]}`;
      const { error: up } = await supabaseAdmin.storage.from('video-inspiration').upload(path, bytes, { contentType: data.mime });
      if (up) throw new Error(up.message);
      const { error } = await supabaseAdmin.from('reference_assets').insert({ user_id: context.userId, kind: data.kind, filename: data.filename, storage_path: path });
      if (error) { await supabaseAdmin.storage.from('video-inspiration').remove([path]); throw new Error(error.message); }
    } else {
      const { data: r } = await context.supabase.from('reference_assets').select('*').eq('id', data.id).single();
      if (!r) throw new Error('Reference not found.');
      if (data.action === 'toggle') {
        const { error } = await supabaseAdmin.from('reference_assets').update({ enabled: data.enabled }).eq('id', r.id); if (error) throw new Error(error.message);
      } else {
        const { error } = await supabaseAdmin.from('reference_assets').delete().eq('id', r.id); if (error) throw new Error(error.message);
        await supabaseAdmin.storage.from('video-inspiration').remove([r.storage_path]);
      }
    }
    return { ok: true };
  });

export const approveInspirationStill = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id, checks: z.array(z.object({ name: z.string(), state: z.string(), present: z.boolean(), reason: z.string().optional() })).max(12) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('*').eq('id', data.sceneId).single();
    if (!s?.still_path) throw new Error('Generate a still first.');
    if (missingActionObjects(s.action_objects as any, data.checks).length) throw new Error('Check each action object and its initial state in the still.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: updated, error } = await supabaseAdmin.from('storyboard_scenes').update({ approved_at: new Date().toISOString(), approved_revision: s.revision, object_checks: data.checks, status: 'approved' }).eq('id', s.id).eq('revision', s.revision).select('id').maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error('The scene changed. Review and approve it again.');
    return { ok: true };
  });

export const inspirationQuote = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id, model: StudioModel, operation: z.enum(['still','animate']), resolution: Resolution, audio: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('*').eq('id', data.sceneId).single();
    if (!s) throw new Error('Scene not found.');
    const conversion = STUDIO_PRICING.workspaceCreditUsd;
    const clip = data.operation === 'animate' ? planClip({ ...await shotNeeds(context.supabase, context.userId, s, data.model), resolution: data.resolution }) : null;
    const rate = clip?.rate ?? null;
    const cost = clip ? clip.workspaceCredits : STUDIO_PRICING.stillWorkspaceCredits;
    const customerCredits = cost === null ? null : data.operation==='animate' ? videoCreditsForWorkspace(cost) : priceFromWorkspaceCost(cost, conversion);
    const {data:profile}=await context.supabase.from('profiles').select('plan').eq('id',context.userId).maybeSingle();
    const plan=profile?.plan && profile.plan in PLANS ? PLANS[profile.plan as keyof typeof PLANS] : null;
    const {data:balance,error}=await context.supabase.rpc('video_credit_balance',{p_user:context.userId});if(error)throw new Error('Video balance could not be loaded.');
    const video=data.operation==='animate'&&customerCredits!==null?videoBalanceQuote(customerCredits,balance??0,clip?.seconds??s.duration):null;
    return { model: clip ? clip.model : 'openai/gpt-image-2.5-sunburst', seconds: clip ? clip.seconds : 0, rate, resolution: clip?.resolution ?? null, audio: clip ? data.audio : null, provisional: clip?.provisional ?? true, shortened: clip?.shortened ?? false, endFrame: Boolean(clip && s.end_still_path), totalWorkspaceCredits: cost, customerCredits, billingBalance:data.operation==='animate'?'video' as const:'plan' as const, video,
      planCharges:{stills:'Stills use plan credits',storyboardWriting:`AI storyboard: ${STUDIO_PRICING.storyboardPlanCredits} plan credits (manual: 0)`,analysis:'Cached import: 0 added plan credits; new analysis: existing 3-credit price'},
      usdCost:cost===null?null:cost*conversion, monthlyEquivalent:data.operation==='still'&&customerCredits!==null?monthlyCreditEquivalent(customerCredits,plan?.monthly?plan.credits:null,'This still'):null, revision: s.revision,
      available:customerCredits!==null&&(data.operation==='still'||(STUDIO_PRICING.video.approved&&Boolean(video?.sufficient))),
      reason:customerCredits===null?'This action has no verified cost quote yet; no credits will be charged.':data.operation==='animate'&&!STUDIO_PRICING.video.approved?'Video-credit prices are proposed, awaiting approval. No video or plan credits will be charged.':video&&!video.sufficient?video.afterwards:null };
  });

export const animateInspirationScene = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id, model: StudioModel, requestKey: Id, revision: z.number().int(), confirmedCredits: z.number().int().nonnegative(), resolution: Resolution, audio: z.boolean().default(false) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('*').eq('id', data.sceneId).single();
    if (!s) throw new Error('Scene not found.');
    const { assertAnimationReady } = await import('./inspiration');
    assertAnimationReady({ ...s, action_objects: s.action_objects as any, object_checks: s.object_checks as unknown as ObjectCheck[] });
    if (!s.end_still_path || !s.end_approved_at) throw new Error('Generate and approve the end still before animation.');
    if (data.revision !== s.revision) throw new Error('The scene changed. Review a new quote.');
    const clip = planClip({ ...await shotNeeds(context.supabase, context.userId, s, data.model), resolution: data.resolution });
    const price = clip.videoCredits;
    if (price !== data.confirmedCredits) throw new Error('The price changed. Confirm a new quote.');
    const key = process.env['LOVABLE_API_KEY']; if (!key) throw new Error('AI connection is not configured.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const referenceIds = (s.scene_input as {referenceIds?:string[]})?.referenceIds;
    let referenceQuery = context.supabase.from('reference_assets').select('id').eq('user_id', context.userId);
    referenceQuery = Array.isArray(referenceIds) ? referenceQuery.in('id', referenceIds) : referenceQuery.eq('enabled', true).or(`project_id.is.null,project_id.eq.${s.project_id}`);
    const { data: refs } = await referenceQuery;
    const { data: claim, error } = await supabaseAdmin.rpc('claim_inspiration_attempt', { p_user: context.userId, p_scene: s.id, p_request: data.requestKey, p_operation: 'animate', p_model: clip.model, p_billed: price, p_workspace: clip.workspaceCredits, p_references: (refs ?? []).map(r => r.id) });
    if (error) throw new Error(error.message);
    const c = claim as any;
    if (c.busy) throw new Error('A scene is already generating. The queue is sequential.');
    if (c.existing) return { attemptId: c.attempt.id };
    const history=Array.isArray(s.review_history)?s.review_history:[];
    const last=history.at(-1) as {instruction?:string;revision?:number}|undefined;
    const promptSnapshot=`${s.motion_prompt}${last?.revision===s.revision&&last.instruction?`\nRequested change: ${last.instruction}`:''}`;
    const {error:snapshotError}=await supabaseAdmin.from('scene_attempts').update({prompt_snapshot:promptSnapshot,seconds:clip.seconds,resolution:clip.resolution,generate_audio:data.audio}).eq('id',c.attempt.id).eq('status','claimed');
    if(snapshotError){await supabaseAdmin.rpc('fail_inspiration_attempt',{p_attempt:c.attempt.id,p_reason:'Shot instructions could not be saved.'});throw new Error('Shot instructions could not be saved. Credits refunded.');}
    try {
      const { submitApprovedAttempt } = await import('./inspiration.server');
      await submitApprovedAttempt({...c.attempt,prompt_snapshot:promptSnapshot,seconds:clip.seconds,resolution:clip.resolution,generate_audio:data.audio}, key);
    } catch (e) {
      const status = (e as any).status;
      if ([402,403,404].includes(status)) await supabaseAdmin.from('video_inspiration_projects').update({ pause_reason: (e as Error).message }).eq('id', s.project_id);
      const { data: current } = await supabaseAdmin.from('scene_attempts').select('status').eq('id', c.attempt.id).single();
      if (current?.status !== 'submission_unknown') await supabaseAdmin.rpc('fail_inspiration_attempt', { p_attempt: c.attempt.id, p_reason: (e as Error).message });
      throw e;
    }
    return { attemptId: c.attempt.id };
  });

const FIRST_HALF = 'Play only the first half, ending on the key moment. ', SECOND_HALF = 'Continue from the key moment to the end. ', KEY_END = 'The key moment in the middle of this action: ';
/** One shot becomes two back-to-back clips (start→key moment, key moment→end); the second starts on the first's end still. */
async function splitSceneRow(db: any, userId: string, s: any): Promise<[number, number]> {
  const halves = splitAtKeyMoment(s.duration);
  if (!halves) throw new Error('This shot is too short for a key moment. Make it at least 6 seconds first.');
  const { data: later } = await db.from('storyboard_scenes').select('id,scene_order').eq('project_id', s.project_id).eq('user_id', userId).gt('scene_order', s.scene_order).order('scene_order', { ascending: false });
  for (const l of later ?? []) { const { error } = await db.from('storyboard_scenes').update({ scene_order: l.scene_order + 1 }).eq('id', l.id); if (error) throw new Error(error.message); }
  const input = (s.scene_input ?? {}) as Record<string, any>;
  const second = { ...input, duration: halves[1], action: `Continue from the key moment and finish: ${input.action ?? ''}`.slice(0, 800), startsFromPreviousEnd: true, keyMomentOriginal: { action: input.action ?? '' } };
  const { error: insertError } = await db.from('storyboard_scenes').insert({ project_id: s.project_id, user_id: userId, scene_order: s.scene_order + 1, duration: halves[1], still_prompt: s.still_prompt, motion_prompt: `${SECOND_HALF}${s.motion_prompt}`, action_objects: s.action_objects, scene_input: second, object_checks: [], end_still_path: s.end_still_path ?? null, end_approved_at: s.end_approved_at ?? null });
  if (insertError) throw new Error(insertError.message);
  const first = { ...input, duration: halves[0], endState: `${KEY_END}${input.endState ?? ''}`.slice(0, 300), keyMomentEnd: true, keyMomentOriginal: { endState: input.endState ?? '' } };
  const { error } = await db.from('storyboard_scenes').update({ duration: halves[0], scene_input: first, motion_prompt: `${FIRST_HALF}${s.motion_prompt}`, end_still_path: null, end_approved_at: null }).eq('id', s.id).eq('user_id', userId);
  if (error) throw new Error(error.message);
  return halves;
}
/** Free: adds a key-moment still to a shot by splitting it into two clips that the final video joins. */
export const splitInspirationScene = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('*').eq('id', data.sceneId).single();
    if (!s) throw new Error('Scene not found.');
    if ((s.scene_input as any)?.keyMomentEnd || (s.scene_input as any)?.startsFromPreviousEnd) throw new Error('This shot already has a key moment.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    return { seconds: await splitSceneRow(supabaseAdmin, context.userId, s) };
  });

/** Free: turns a key-moment pair back into one shot (start→end). The key-moment still and the second half's clips are dropped. */
export const mergeInspirationScene = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('*').eq('id', data.sceneId).eq('user_id', context.userId).single();
    const input = (s?.scene_input ?? {}) as Record<string, any>;
    if (!s || !input.keyMomentEnd) throw new Error('This shot has no key moment to remove.');
    const { data: next } = await context.supabase.from('storyboard_scenes').select('*').eq('project_id', s.project_id).eq('scene_order', s.scene_order + 1).maybeSingle();
    const nextInput = (next?.scene_input ?? {}) as Record<string, any>;
    if (!next || !nextInput.startsFromPreviousEnd) throw new Error('The second half of this shot could not be found.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { keyMomentEnd: _k, keyMomentOriginal: original, ...rest } = input;
    const duration = s.duration + next.duration;
    const merged = { ...rest, duration, endState: String(original?.endState ?? String(input.endState ?? '').replace(KEY_END, '')) };
    const { error: gone } = await supabaseAdmin.from('storyboard_scenes').delete().eq('id', next.id).eq('user_id', context.userId);
    if (gone) throw new Error('The second half is still being worked on. Wait for it to finish, then try again.');
    const { error } = await supabaseAdmin.from('storyboard_scenes').update({ duration, scene_input: merged as any, motion_prompt: s.motion_prompt.replace(FIRST_HALF, ''), end_still_path: next.end_still_path, end_approved_at: next.end_approved_at }).eq('id', s.id).eq('user_id', context.userId);
    if (error) throw new Error(error.message);
    const { data: later } = await supabaseAdmin.from('storyboard_scenes').select('id,scene_order').eq('project_id', s.project_id).eq('user_id', context.userId).gt('scene_order', s.scene_order).order('scene_order');
    for (const l of later ?? []) await supabaseAdmin.from('storyboard_scenes').update({ scene_order: l.scene_order - 1 }).eq('id', l.id);
    return { seconds: duration };
  });

/** Free: when the confirmed hook turns on one instant, the shot that holds it gets a key-moment still automatically. */
export const applyKeyMoment = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id, hook: z.string().max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: scenes } = await context.supabase.from('storyboard_scenes').select('*').eq('project_id', data.projectId).eq('user_id', context.userId).order('scene_order');
    if (!scenes?.length) return { applied: false, shot: -1 };
    const { detectKeyMoment } = await import('./still-pairs');
    const shot = detectKeyMoment(data.hook, scenes.map(s => { const i = (s.scene_input ?? {}) as Record<string, any>; return { text: [i.remakeAction, i.action, i.endState, s.motion_prompt].filter(Boolean).join(' '), duration: s.duration, split: Boolean(i.keyMomentEnd || i.startsFromPreviousEnd) }; }));
    if (shot < 0) return { applied: false, shot };
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    await splitSceneRow(supabaseAdmin, context.userId, scenes[shot]);
    return { applied: true, shot };
  });

/** Approves a shot's end still (or key-moment still). Free; the start still has its own approval. */
export const approveInspirationEndStill = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('id,end_still_path').eq('id', data.sceneId).eq('user_id', context.userId).single();
    if (!s?.end_still_path) throw new Error('Make the end still first.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('storyboard_scenes').update({ end_approved_at: new Date().toISOString() }).eq('id', s.id).eq('user_id', context.userId).eq('end_still_path', s.end_still_path);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const recoverInspirationClips = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const key = process.env['LOVABLE_API_KEY']; if (!key) return { collected: 0 };
    const { collectPending } = await import('./inspiration.server');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    return { collected: await collectPending(key, context.userId) };
  });

export const finishInspirationStill = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ requestKey: Id, base64: z.string().max(14_000_000).optional(), error: z.string().max(600).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: a } = await context.supabase.from('scene_attempts').select('*').eq('user_id', context.userId).eq('request_key', data.requestKey).eq('operation', 'still').single();
    if (!a) throw new Error('Still attempt not found.');
    if (a.status === 'completed') return { ok: true };
    if (a.status === 'failed') throw new Error('This attempt failed; start a fresh request.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    if (data.error || !data.base64) { await supabaseAdmin.rpc('fail_inspiration_attempt', { p_attempt: a.id, p_reason: data.error ?? 'Still generation incomplete.' }); return { ok: false }; }
    const bytes = Uint8Array.from(atob(data.base64), c => c.charCodeAt(0));
    const { saveInspirationStill } = await import('./inspiration-still.server');
    const r = await saveInspirationStill(supabaseAdmin, a, bytes);
    if (!r.ok) throw new Error(r.error ?? 'Still could not be saved.');
    return { ok: true, outfitFallback: r.outfitFallback, outfitUsed: r.outfitUsed };
  });
const WrittenScene = z.object({
  environment: z.string(), action: z.string(), endState: z.string(), camera: z.string(), audio: z.string(),
  duration: z.union([z.literal(4), z.literal(6), z.literal(8), z.literal(10)]), onScreenText: z.string().max(200).default(''),
  voiceover: z.string().max(1000).default(''),
  objects: z.array(z.object({ name: z.string(), state: z.string() })).min(1).max(8),
});
const WrittenBoard = z.object({ scenes: z.array(WrittenScene).min(1).max(16) });

/** Claude writes the storyboard from the film's saved source analysis; plan credits, refunded on failure. */
export const writeInspirationStoryboard = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id, brief: z.string().trim().max(600).default(''), speechMode:z.enum(['voiceover','silent']).default('voiceover'), remake:z.object({script:z.string().max(6000),duration:z.number().int().min(8).max(60),referenceIds:z.array(Id).max(5),background:z.string().max(80),mood:z.string().max(500)}).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: p } = await supabase.from('video_inspiration_projects').select('id,title,analysis_id').eq('id', data.projectId).single();
    if (!p) throw new Error('Video not found.');
    if (!p.analysis_id) throw new Error('This video has no source analysis. Create a video from a saved analysis to use AI storyboard writing.');
    const { data: a } = await supabase.from('analyses').select('id,dna_analysis,evidence,transcript,source_caption,post_type,scraped_data').eq('id', p.analysis_id).eq('user_id', userId).single();
    if (!a) throw new Error('Source analysis not found.');
    const { count } = await supabase.from('storyboard_scenes').select('id', { count: 'exact', head: true }).eq('project_id', p.id);
    if (count) throw new Error('This video already has scenes. Edit them, or start a new video for a fresh AI storyboard.');
    const { debitCredits, refundCredits } = await import('./credits.server');
    const cost = STUDIO_PRICING.storyboardPlanCredits; const attempt = crypto.randomUUID();
    await debitCredits(userId, cost, 'debit_storyboard' as any, 'video_inspiration_project', p.id, attempt);
    try {
      const { copyJson } = await import('./copy-engine.server');
      const { likenessAllowed } = await import('./clone-copy.functions'); const { lookRule } = await import('./look-brief');
      const likeness = await likenessAllowed(supabase, userId, a.id);
      const ev = a.evidence as any; const dna = a.dna_analysis as any;
      const source = JSON.stringify({ format: a.post_type, blueprint: dna?.blueprint ?? null, verification:ev?.videoVerification??null, shots: ev?.video?.shots ?? ev?.shots ?? ev?.shot_timeline ?? ev?.timeline ?? null, pacing: ev?.video?.pacing ?? dna?.pacing ?? null, hook: dna?.hookBreakdown ?? dna?.hook ?? null, transcript: a.transcript?.slice(0, 2000) ?? null }).slice(0, 14000);
      // The remake runs as long as the original: long source shots are written as several back-to-back scenes.
      const { planReelSegments, reelTargetSeconds, sourceReelSeconds } = await import('./reel-plan');
      const { sourceShots } = await import('./remix-directions');
      const srcShots = sourceShots(a);
      const sourcePlan = data.remake || !srcShots.length ? null : planReelSegments(srcShots, reelTargetSeconds(sourceReelSeconds(a, srcShots)), 'shots').slice(0, 16);
      const prompt = `Write a structure-only video storyboard for the film "${p.title}". ${data.brief ? `Owner brief: ${data.brief}.` : ''}
Copy only the SOURCE's structure and the same pacing. ${sourcePlan ? `Write exactly ${sourcePlan.length} scenes with these durations in order: ${sourcePlan.map(s => `${s.duration}s (source shot ${s.shot + 1}${s.parts > 1 ? `, part ${s.part + 1} of ${s.parts}, continuing the same action` : ''})`).join(', ')}; total ${sourcePlan.reduce((n, s) => n + s.duration, 0)}s, the same length as the source.` : 'Same number of scenes as its shots (max 8).'} ${lookRule(likeness)} Adapt the source's language, hook shape, vocabulary and rhythm into new sentences about the selected subject in the user's voice; do not copy full source sentences.
Per scene: environment (new setting), action (ONE concrete physical action that starts immediately), endState (observable end state), camera (exactly one camera move), audio (specified sound), duration (4, 6, 8 or 10 seconds, matching the source shot length), onScreenText (short on-screen text or empty), objects (EVERY object the action touches or needs — hands, product, cups, lids etc. — each with its initial visible state, so the opening still contains everything the motion needs).
Physical realism: liquids pour downward, objects keep shape, colors and proportions; one continuous shot per scene.
Output audio choice overrides the source: ${data.speechMode==='voiceover'?'Someone speaks. Write a real, natural spoken line in every scene.voiceover, around 2.5 words per second, even if the source has no speech.':'No talking. Every scene.voiceover is empty.'}
${data.remake ? `USER-APPROVED SCRIPT: ${data.remake.script}. Preserve these spoken words verbatim across the scenes when speech is selected; otherwise use their message in on-screen text. Durations MUST be exactly ${durationScenes(data.remake.duration).join(', ')} seconds in order, total ${data.remake.duration}s. Write exactly that many scenes. Background: ${data.remake.background}, mood: ${data.remake.mood}. Use original instrumental only, no named artists or recognisable songs. Identity comes only from selected references, never source likeness or physical descriptions.` : ''}
Return JSON {"scenes":[...]}.
<SOURCE>${source}</SOURCE>`;
      const { value } = await copyJson(WrittenBoard, prompt, 'You are a senior short-form video director writing shot-by-shot storyboards.', 8000);
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const targetDurations = data.remake ? durationScenes(data.remake.duration) : null;
      const board = !targetDurations && sourcePlan ? sourcePlan.map((seg, i) => ({ ...value.scenes[Math.min(i, value.scenes.length - 1)]!, duration: seg.duration })) : targetDurations ? targetDurations.map((duration,i)=>({...value.scenes[Math.min(i,value.scenes.length-1)],duration, voiceover:data.speechMode==='silent'?'':data.remake?.script.split(/\s+/).slice(Math.floor(data.remake.script.split(/\s+/).length*targetDurations.slice(0,i).reduce((n,s)=>n+s,0)/data.remake.duration),Math.floor(data.remake.script.split(/\s+/).length*targetDurations.slice(0,i+1).reduce((n,s)=>n+s,0)/data.remake.duration)).join(' ')})) : value.scenes;
      const rows = board.map((sc, i) => {
        const scene = { ...sc, objects: [...sc.objects] };
        if(data.remake){ const words=scene.voiceover; scene.audio=`${data.speechMode==='voiceover'?`Clear audible natural narration: ${words}.`: 'No speech.'} ${data.remake.background==='none'?'No background music.':data.remake.background==='instrumental'?'Original instrumental, no vocals or recognisable song.':'Natural ambience.'} ${data.remake.mood}`.slice(0,300); }
        // Keep the rule: the still must contain every object the motion references.
        for (const name of referencedActionObjects(`${scene.action}`)) if (!scene.objects.some(o => `${o.name} ${o.state}`.toLowerCase().includes(name))) scene.objects.push({ name, state: 'clearly visible, ready for the action' });
        const parsed = SceneInput.parse(scene); const prompts = buildScenePrompts(parsed);
        return { project_id: p.id, user_id: userId, scene_order: i, duration: parsed.duration, still_prompt: prompts.stillPrompt, motion_prompt: prompts.motionPrompt, action_objects: parsed.objects, scene_input: { ...parsed, ...(data.remake ? { referenceIds: data.remake.referenceIds } : {}) }, object_checks: [] };
      });
      const { error } = await supabaseAdmin.from('storyboard_scenes').insert(rows);
      if (error) throw new Error(error.message);
      return { scenes: rows.length, charged: cost };
    } catch (e) {
      await refundCredits(userId, cost, 'video_inspiration_project', p.id, attempt);
      throw new Error(`Storyboard writing failed; ${cost} plan credits refunded. ${(e as Error).message}`.slice(0, 400));
    }
  });

/** Owner override: a shot with no person in it can use the long-take model. Free; changes no picture. */
export const setSceneNoPerson = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ sceneId: Id, noPerson: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: s } = await context.supabase.from('storyboard_scenes').select('id,scene_input').eq('id', data.sceneId).eq('user_id', context.userId).single();
    if (!s) throw new Error('Scene not found.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('storyboard_scenes').update({ scene_input: { ...((s.scene_input ?? {}) as Record<string, unknown>), noPerson: data.noPerson } as any }).eq('id', s.id).eq('user_id', context.userId);
    if (error) throw new Error(error.message);
    return { noPerson: data.noPerson };
  });
