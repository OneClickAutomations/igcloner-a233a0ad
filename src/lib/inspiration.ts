import { z } from 'zod';
import { buildMotionPrompt } from './video-motion';
import { STUDIO_PRICING } from './studio-pricing';
import { VIDEO_MODEL_IDS, VIDEO_MODEL_OPTIONS } from './video-models';
import { safeLookText } from './look-brief';

export const ReferenceKind = z.enum(['character_face', 'character_body', 'character_back', 'product', 'logo', 'setting']);
export const StudioModel = z.enum(['auto', ...VIDEO_MODEL_IDS]);
export const STUDIO_MODELS = VIDEO_MODEL_OPTIONS;
/** A shot shows a real person when the owner recorded exact-likeness consent or it uses an uploaded photo of a person. */
export function sceneHasRealPerson(scene: { project_id: string; scene_input?: unknown }, refs: { id: string; kind: string; storage_path: string; enabled?: boolean | null; project_id?: string | null }[], exactLikeness: boolean): boolean {
  if ((scene.scene_input as { noPerson?: boolean } | null)?.noPerson === true) return false;
  if (exactLikeness) return true;
  const ids = (scene.scene_input as { referenceIds?: string[] } | null)?.referenceIds;
  const used = Array.isArray(ids) ? refs.filter(r => ids.includes(r.id)) : refs.filter(r => r.enabled && (!r.project_id || r.project_id === scene.project_id));
  return used.some(r => r.kind.startsWith('character_') && r.storage_path.includes('/references/'));
}
export const ActionObject = z.object({ name: z.string().trim().min(1).max(80), state: z.string().trim().min(1).max(160) });
export const SceneInput = z.object({
  environment: z.string().trim().min(1).max(500), action: z.string().trim().min(1).max(800),
  endState: z.string().trim().min(1).max(300), camera: z.string().trim().min(1).max(160),
  audio: z.string().trim().min(1).max(300), duration: z.number().int().min(3).max(30).default(8),
  objects: z.array(ActionObject).min(1).max(12), voiceover: z.string().max(1000).optional(), onScreenText: z.string().max(200).optional(), stillPrompt: z.string().max(5000).optional(), motionPrompt: z.string().max(5000).optional(), referenceIds: z.array(z.string().uuid()).max(5).optional(),
});
export type SceneDraft = z.infer<typeof SceneInput>;

export function makeStage(sceneCount: number, stillCount: number, approvedCount: number, clipCount: number) {
  if (sceneCount === 0) return 0;
  if (stillCount === 0) return 1;
  if (approvedCount === 0) return 2;
  return clipCount === 0 ? 3 : 4;
}

/** Carries every appearance detail through; removes only names, handles and identity requests. */
export function stripIdentity(text: string): string {
  return safeLookText(text);
}
export function buildScenePrompts(scene: SceneDraft) {
  const referenced = referencedActionObjects(`${scene.action} ${scene.motionPrompt ?? ''}`);
  const missing = referenced.filter(name => !scene.objects.some(o => `${o.name} ${o.state}`.toLowerCase().includes(name)));
  if (missing.length) throw new Error(`Motion references objects missing from the still checklist: ${missing.join(', ')}.`);
  const objects = scene.objects.map(o => `${stripIdentity(o.name)}: ${stripIdentity(o.state)}`).join('; ');
  const still = stripIdentity(scene.stillPrompt ?? `Portrait 9:16 photograph. Same type of environment: ${scene.environment}; no invented props outside the brief. Every required action object is clearly visible in its initial state: ${objects}. Character follows the written look brief and approved references. Before the action begins; hands positioned to perform: ${scene.action}. Preserve referenced product shape, colors and proportions. New original face unless the owner confirmed it is them or they have permission. No source names, handles, words or unreferenced logos.`);
  // Even custom still instructions must include the prerequisites.
  const stillPrompt = `${still}\nRequired initial objects and states: ${objects}.`;
  const motionPrompt = stripIdentity(scene.motionPrompt ?? buildMotionPrompt({ action: scene.action, endState: scene.endState, camera: scene.camera, speed: 'normal speed', audio: scene.audio, durationSeconds: scene.duration }));
  return { stillPrompt, motionPrompt };
}
export function referencedActionObjects(text: string) {
  return ['cup','bottle','hand','cap','glass','backpack','box','phone','lid','table'].filter(word => new RegExp(`\\b${word}s?\\b`, 'i').test(text));
}
export type ObjectCheck = { name: string; state: string; present: boolean | null; reason?: string };
export function missingActionObjects(objects: SceneDraft['objects'], checks: ObjectCheck[]) {
  return objects.filter(o => !checks.some(c => c.name.toLowerCase() === o.name.toLowerCase() && c.state.toLowerCase() === o.state.toLowerCase() && c.present === true));
}
export function assertAnimationReady(scene: { approved_at: string | null; still_path: string | null; revision: number; approved_revision: number | null; object_checks: ObjectCheck[]; action_objects: SceneDraft['objects']; end_still_path?: string | null; end_approved_at?: string | null }) {
  if (!scene.still_path || !scene.approved_at || scene.approved_revision !== scene.revision) throw new Error('Approve the current still before animation.');
  if (scene.end_still_path && !scene.end_approved_at) throw new Error('Approve the end still before animation.');
  if (missingActionObjects(scene.action_objects, scene.object_checks).length) throw new Error('The still has missing or unverified action objects.');
}
export const CUSTOMER_CREDIT_USD = STUDIO_PRICING.customerCreditUsd;
export const COST_CEILING = STUDIO_PRICING.costCeiling;
export function priceFromWorkspaceCost(workspaceCredits: number, usdPerWorkspaceCredit: number | null) {
  if (usdPerWorkspaceCredit === null) return null;
  if (!Number.isFinite(usdPerWorkspaceCredit) || usdPerWorkspaceCredit <= 0 || workspaceCredits < 0) throw new Error('Invalid verified cost.');
  return Math.ceil(workspaceCredits * usdPerWorkspaceCredit / (CUSTOMER_CREDIT_USD * COST_CEILING));
}
export function splitCachedObservations(evidence: any, transcript: string | null, segments: any[] = []) {
  const video = evidence?.video ?? evidence?.partial?.video;
  const shots = Array.isArray(video?.shots) ? video.shots : [];
  const visual = shots.map((s: any) => ({
    start: s.start ?? null, end: s.end ?? null, duration: typeof s.end === 'number' && typeof s.start === 'number' ? s.end - s.start : null,
    subject: null, environment: null, action: s.onScreen ?? null, lighting: null,
    shotSize: s.shotType ?? null, cameraAngle: null, cameraMovement: s.camera ?? null,
    onScreenText: s.onScreenText ?? [], provenance: { kind: 'cached_visual_observation', source: 'saved analysis', timestamp: s.start ?? null },
  }));
  const audio = { spokenWords: transcript, segments, sound: null, provenance: { kind: transcript ? 'cached_transcript' : 'unknown', source: 'saved analysis' } };
  return { visual, audio, limitations: ['Visual and transcript evidence are separated from cached results; no new isolated-media passes were run.', 'Fields absent from saved evidence stay unknown.'], addedWorkspaceCredits: 0 };
}
/** Auto-detects a person in a shot from its saved description; the owner's "No person in this shot" tick wins. */
export function sceneShowsPerson(input: unknown): boolean {
  const i = (input ?? {}) as { noPerson?: boolean; action?: string; objects?: { name: string }[] };
  if (i.noPerson === true) return false;
  return /\b(person|people|woman|women|man|men|girl|boy|child|kid|baby|presenter|dancer|athlete|creator|she|he|they|her|his)\b/i.test(`${i.action ?? ''} ${(i.objects ?? []).map(o => o.name).join(' ')}`);
}
