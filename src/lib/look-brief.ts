import { z } from 'zod';
import { shotReviewInstruction } from './film-review';

const detail = z.string().max(600).default('unclear');
export const LookBrief = z.object({ ethnicity: detail, ageRange: detail, facialFeatures: detail, makeup: detail, skinTone: detail, pigmentation: detail, hair: detail, build: detail, outfit: detail, accessories: detail, openingPose: detail, environment: detail });
export type LookBrief = z.infer<typeof LookBrief>;
export const LOOK_FIELDS = ['ethnicity', 'ageRange', 'skinTone', 'facialFeatures', 'makeup', 'pigmentation', 'hair', 'build', 'outfit', 'accessories', 'openingPose', 'environment'] as const;

/** Keeps every appearance detail (ethnicity, skin, hair, build, age, outfit). Removes only names, handles and requests for a specific person's identity. */
export function safeLookText(text: string): string {
  return String(text ?? '')
    .replace(/\b(?:looks? (?:exactly |just )?like|resembling|likeness of|identical to|face of|identity of|named|called)\b[^.;\n]*/gi, '')
    .replace(/@[\w.]+/g, '').replace(/[ \t]{2,}/g, ' ').trim();
}
/** One shared look-matching rule for every remake prompt. The face is matched only after the owner's recorded consent. */
export function lookRule(exactLikenessAllowed = false): string {
  return `Recreate the source person's full look — ethnicity, skin tone, build, hair, age range, makeup, outfit, accessories — and their exact actions and setting. ${exactLikenessAllowed ? 'The owner confirmed they are this person or have their permission, so match their face too.' : 'Give them a new original face.'} Never use the source person's name or handle.`;
}
export function sourceLookBrief(source: any, shotIndex = 0): LookBrief {
  const ev = source?.evidence ?? {}; const video = ev.video ?? source?.dna_analysis?.verifiedVideo ?? source?.dna?.verifiedVideo;
  const shot = video?.shots?.[shotIndex];
  const brief = shot?.lookBriefs?.[0] ?? video?.lookBriefs?.[0];
  const old = ev.remakeRefs?.appearance ?? {};
  const value = LookBrief.parse(brief ?? { ethnicity: old.ethnicity ?? 'unclear', ageRange: old.ageRange ?? 'unclear', facialFeatures: old.facialFeatures ?? 'unclear', makeup: old.makeup ?? 'unclear', skinTone: [old.skinTone, old.undertone && `${old.undertone} undertone`].filter(Boolean).join(', ') || 'unclear', pigmentation: old.pigmentation ?? 'unclear', hair: old.hair ?? 'unclear', build: old.build ?? 'unclear', outfit: old.outfit ?? 'unclear', accessories: old.accessories ?? 'unclear', openingPose: shot?.openingPose ?? 'unclear', environment: shot?.setting ?? 'unclear' });
  return Object.fromEntries(LOOK_FIELDS.map(k => [k, safeLookText(value[k]) || 'unclear'])) as LookBrief;
}
export function writtenLook(brief: LookBrief): string {
  // Briefs saved before a field existed lack it; treat it as unclear instead of failing the generation.
  return LOOK_FIELDS.map(k => `${k}: ${safeLookText(brief?.[k] ?? 'unclear')}`).join('; ');
}
export function characterSheetPrompt(brief: LookBrief, instructions: string, exactLikenessAllowed = false): string {
  return `Create ONE photoreal character sheet, exactly three equal-width panels arranged left to right with no gutters, text or labels. Left: clean front-facing head-and-shoulders portrait. Middle: full-body front view, head and feet visible. Right: full-body back view, head and feet visible. All three show the SAME ${exactLikenessAllowed ? '' : 'new original '}ADULT person, same skin shade (do not lighten), hair, build, clothing and accessories. Neutral plain studio background. Written casting brief: ${writtenLook(brief)}. Pigmentation is an original arrangement of visible light/dark patches, never an exact identifying pattern or a medical diagnosis. ${exactLikenessAllowed ? 'The owner confirmed they are this person or have their permission: keep the face true to the brief and any supplied reference.' : 'Create different, original facial features; do not imitate any real individual.'} Owner styling changes override conflicting brief fields BEFORE rendering all three panels: ${safeLookText(instructions) || 'none'}. Changes apply to every view. No props, brands, handles or watermarks.`;
}
export function textOnlyStillPrompt(scene: any, brief: LookBrief, roles: string, frame: 'first'|'last', exactLikenessAllowed = false) {
  const input = scene.scene_input ?? {};
  const reviewChange = safeLookText(shotReviewInstruction(scene));
  const pose = frame === 'last' ? scene.scene_input?.endState ?? 'the described final position' : brief.openingPose !== 'unclear' ? brief.openingPose : input.openingPose ?? 'the described opening position, not a later action pose';
  const env = input.faithful && brief.environment !== 'unclear' ? brief.environment : input.environment ?? brief.environment;
  return `Photoreal portrait 9:16. Written look brief: ${writtenLook(brief)}. Preserve skin shade and pigmentation; do not lighten. ${roles}. Approved character references define the SAME original person in every scene; written instructions define styling when no references are selected. Pose: ${safeLookText(String(pose))}. Same type of environment as the brief: ${safeLookText(String(env))}; no invented props that are not in the brief or required object list. Camera: ${safeLookText(String(input.camera ?? 'static full shot'))}. Required objects and initial states: ${safeLookText(JSON.stringify(scene.action_objects ?? []))}. Owner changes: ${safeLookText(String(input.ownerInstructions ?? ''))}; person: ${safeLookText(String(input.remakePerson ?? ''))}; outfit: ${safeLookText(String(input.remakeOutfit ?? ''))}; setting tweak: ${safeLookText(String(input.settingTweak ?? ''))}. ${safeLookText(String(scene.look_correction ?? ''))}. Latest saved changes override conflicting appearance in the brief and references: ${reviewChange || 'none'}. Apply these now to BOTH opening and ending stills, with the same pigmentation pattern and outfit; never defer them to animation. ${exactLikenessAllowed ? 'Owner-confirmed likeness: keep the same face as the approved references.' : 'Match the full look; give the person a new original face.'} No source text, usernames, handles, logos or watermarks. ${input.faithful ? '' : `Scene instructions: ${safeLookText(String(scene.still_prompt ?? '')).replace(/New setting/gi, 'Environment type')}`}`;
}
export function allowedStudioReference(path: string, userId: string) {
  return path.startsWith(`${userId}/references/`) || path.startsWith(`${userId}/character-sheets/`);
}

/** Reuse the earliest generated character for scenes with the same selected references. */
export function continuityStillPath(scene: { id: string; scene_order: number; still_path?: string | null; scene_input?: unknown }, scenes: { id: string; scene_order: number; still_path?: string | null; scene_input?: unknown }[], userId: string): string | null {
  const ids = (input: unknown) => {
    const refs = (input as { referenceIds?: string[] } | null)?.referenceIds;
    return JSON.stringify(Array.isArray(refs) ? [...refs].sort() : []);
  };
  const earlier = scenes.filter(s => s.scene_order < scene.scene_order && ids(s.scene_input) === ids(scene.scene_input)).sort((a,b) => a.scene_order-b.scene_order);
  const candidates = [...earlier, scene];
  return candidates.find(s => s.still_path?.startsWith(`${userId}/`))?.still_path ?? null;
}

export function stillContinuityPrompt(imageNumber: number): string {
  return `CHARACTER CONTINUITY: Reference image ${imageNumber} is a previously generated still from THIS video, not the source person. Use the SAME generated adult character(s): preserve facial features, skin shade, pigmentation placement, hair colour, hair length and hairstyle, build, exact outfit cut, colour, trim and accessories. This image takes priority over conflicting per-shot appearance descriptions and the composition guide. Change only the requested pose, action, camera and environment for this scene; wet hair or clothing must not become a different hairstyle or garment. Explicit latest owner appearance changes are the only styling exception; unmentioned details stay unchanged. Do not copy this reference's pose or setting when this scene calls for different ones.`;
}