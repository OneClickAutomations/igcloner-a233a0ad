import { z } from 'zod';
import { SceneInput, buildScenePrompts, referencedActionObjects, stripIdentity, type SceneDraft } from './inspiration';
import { sourceLookBrief } from './look-brief';
import { ACTION_COSTS } from './credits';
import { FAITHFUL_ID, cleanOnScreenText, faithfulScene } from './faithful-remake';
import { frameNear, planReelSegments, reelTargetSeconds, sourceReelSeconds, type ReelDetail } from './reel-plan';

export const REMIX_IDEAS_COST = ACTION_COSTS.captionPack;
export const RemixDirection = z.object({
  id: z.string().max(80), title: z.string().max(100), pitch: z.string().max(300),
  changes: z.object({ subject: z.string().max(250), setting: z.string().max(500), angle: z.string().max(250), message: z.string().max(500) }),
  stays: z.string().max(500), scenes: z.array(SceneInput).max(100).optional(),
  faithful: z.boolean().optional(),
  edits: z.object({ person: z.string().max(300).optional(), outfit: z.string().max(300).optional(), setting: z.string().max(300).optional(), words: z.string().max(200).optional() }).optional(),
});
export const RemixDirections = z.object({ directions: z.array(RemixDirection).min(3).max(4) });
export type Direction = z.infer<typeof RemixDirection>;
export function sourceShots(source: any): any[] {
  const dna = source?.dna ?? source?.dna_analysis ?? {};
  const video = source?.evidence?.video ?? dna.verifiedVideo;
  const shots = video?.shots ?? source?.blueprint?.scenes ?? dna.blueprint?.scenes ?? [];
  return Array.isArray(shots) ? shots : [];
}
export function supportedShotDuration(seconds: number): 4 | 6 | 8 {
  return seconds <= 5 ? 4 : seconds <= 7 ? 6 : 8;
}
/** First and default option: the same verified shots with a new original person. */
export function faithfulDirection(source: any): Direction {
  const first = sourceShots(source)[0];
  return { id: FAITHFUL_ID, faithful: true, title: 'Remake — same video, new person', pitch: 'Keeps every shot exactly as the source: action, setting, props, lighting, camera, timing and audio feel. Only the person changes.',
    changes: { subject: 'A new original person, or your character reference', setting: 'Unchanged', angle: 'Unchanged', message: 'Unchanged unless you add words' },
    stays: `Action, setting, props, lighting, framing, pacing and timing of all ${sourceShots(source).length || 1} shot(s)${first?.setting ? ` — ${String(first.setting).slice(0,100)}` : ''}.` };
}
/** Faithful remake always leads; creative re-themes follow. */
export function withFaithfulFirst(source: any, list: Direction[]): Direction[] {
  const saved = list.find(d => d.id === FAITHFUL_ID);
  return [{ ...faithfulDirection(source), edits: saved?.edits }, ...list.filter(d => d.id !== FAITHFUL_ID)];
}
/** Explicitly labelled editable starting directions, not newly generated AI output. */
export function startingDirections(source: any): Direction[] {
  const dna = source?.dna ?? source?.dna_analysis ?? {};
  const hook = dna.hookBreakdown?.mechanism ?? 'opening reveal';
  const first = sourceShots(source)[0];
  const beat = stripIdentity(String(first?.action ?? first?.onScreen ?? first?.description ?? 'a clear demonstration')).slice(0, 140);
  void hook; void beat;
  return [
    faithfulDirection(source),
    { id:'practical', title:'A practical new demonstration', pitch:`Adapt the observed demonstration to a new everyday subject.`, changes:{subject:'An original creative coach',setting:'A bright workshop',angle:'Useful step-by-step demonstration',message:'Build a small creative habit'},stays:"Keeps the original's quick opening, step-by-step order and pacing." },
    { id:'product', title:'Put your product to work', pitch:'Use the same demonstration rhythm to show a different tool in use.',changes:{subject:'Your reference-defined product demonstrator',setting:'A clean tabletop studio',angle:'Show a practical tool solving a problem',message:'Choose a tool that makes daily practice easier'},stays:"Keeps the original's demo rhythm and timing, now showing your product." },
    { id:'challenge', title:'Make it a playful challenge',pitch:'Turn the observed action and payoff into a new practice challenge.',changes:{subject:'An original challenge host',setting:'An outdoor practice space',angle:'A playful skill challenge',message:'Try one small challenge today'},stays:"Keeps the original's build-up and payoff, turned into a challenge." },
    { id:'lesson',title:'Teach the principle behind it',pitch:'Use the source’s opening and beats to explain a new lesson.',changes:{subject:'An original educator',setting:'A quiet teaching studio',angle:'Explain the lesson, not the source subject',message:'Consistent small steps make learning easier'},stays:"Keeps the original's hook and beat order to teach one clear lesson." },
  ];
}
/** One editable scene per saved shot; preserve source timing separately from provider-supported clip timing. */
export function prefillRemixScenes(source: any, direction: Direction, instructions: string, referenceIds: string[], speech: 'voiceover'|'silent', exactLikenessAllowed = false, length: { seconds?: number | null; detail?: ReelDetail } = {}): (SceneDraft & { sourceStart: number; sourceEnd: number; sourceTimingNote: string; sourceShotIndex?: number })[] {
  const shots = sourceShots(source);
  const customSetting = instructions.match(/\b(?:in|at|use)\s+(?:a |an |the )?([^.;\n]*?\b(?:workshop|studio|garden|gym|kitchen|office|beach|park|classroom|store))\b/i)?.[1];
  const customObject = instructions.match(/\band\s+(?:a |an |the )?([^,;.\n]+?)(?=;|,|\.|$)/i)?.[1];
  if (direction.faithful || direction.id === FAITHFUL_ID) {
    const dna = source?.dna ?? source?.dna_analysis ?? {}; const video = source?.evidence?.video ?? dna.verifiedVideo ?? {};
    // The remake runs as long as the original (or the length the owner chose): long shots become back-to-back clips.
    const refs = (source?.evidence?.remakeRefs ?? {}) as any;
    const segments = planReelSegments(shots, reelTargetSeconds(sourceReelSeconds(source, shots), length.seconds), length.detail ?? 'shots');
    return segments.map((seg, n) => {
      const shot = shots[seg.shot], i = seg.shot, start = seg.sourceStart, end = seg.sourceEnd, duration = seg.duration;
      const multi = seg.parts > 1, firstPart = seg.part === 0, lastPart = seg.part === seg.parts - 1;
      const own = (refs.keyframes ?? []).filter((k: any) => k.shot === i);
      const captured = { first: frameNear(refs.frames, start + (firstPart ? 0.05 : 0)) ?? (firstPart ? own.find((k: any) => k.pos === 'first')?.path : undefined), last: frameNear(refs.frames, Math.max(start, end - (lastPart ? 0.15 : 0))) ?? (lastPart ? own.find((k: any) => k.pos === 'last')?.path : undefined) };
      const mine = segments.filter(x => x.shot === seg.shot), whole = mine.reduce((t, x) => t + x.duration, 0), from = segments.slice(0, n).filter(x => x.shot === seg.shot).reduce((t, x) => t + x.duration, 0);
      const partNote = !multi ? '' : `This clip is part ${seg.part + 1} of ${seg.parts} of one continuous ${whole}s shot. The full shot is described below; show ONLY what happens from ${from}s to ${from + duration}s of it (${start}s to ${end}s of the original video). ${firstPart ? 'Begin the action; it is still in progress when the clip ends.' : lastPart ? 'Continue seamlessly from the previous clip and finish the action.' : 'Continue seamlessly from the previous clip; the action is still in progress when the clip ends.'} `;
      const brief = sourceLookBrief(source, i);
      const scene = faithfulScene({...shot, openingPose: brief.openingPose !== 'unclear' ? brief.openingPose : shot.openingPose}, { appearance: refs.appearance, keyframes: own, edits: direction.edits, hasCharacterRef: referenceIds.length > 0, duration, ...(multi ? { timeline: whole } : {}), pacing: video.pacing, audio: shot.audioSummary ?? video.audio?.description, speech, exactLikenessAllowed });
      const notes = instructions.trim() ? `\nOwner notes: ${cleanOnScreenText(instructions) && instructions.trim()}` : '';
      const keyframes = Object.fromEntries(Object.entries({ ...(multi ? {} : scene.keyframes), ...captured }).filter(([, v]) => v)) as typeof scene.keyframes;
      return { ...scene, keyframes, lookBrief: brief, openingPose: brief.openingPose, stillPrompt: `${scene.stillPrompt}${notes}`.slice(0, 5000), motionPrompt: `${partNote}${scene.motionPrompt}${notes}`.slice(0, 5000), referenceIds, voiceover: '', sourceStart: start, sourceEnd: end, sourceShotIndex: i,
        ...(multi ? { segment: { part: seg.part, parts: seg.parts }, ...(firstPart ? {} : { startsFromPreviousEnd: true }), ...(lastPart ? {} : { endState: `Mid-action, exactly as the original looks at ${end}s` }) } : {}),
        remakeEdits: direction.edits ?? {}, sourceTimingNote: multi ? `Part ${seg.part + 1} of ${seg.parts} of source shot ${i + 1} (${start}s–${end}s)` : Math.abs(end - start - duration) < 0.05 ? 'Source shot timing retained' : `Source shot ${Math.round((end - start) * 10) / 10}s; clip ${duration}s (nearest supported length), beats scaled to fit` };
    });
  }
  // Same length rule as the faithful remake: the clips add up to the original (or chosen) length.
  const plan = planReelSegments(shots, reelTargetSeconds(sourceReelSeconds(source, shots), length.seconds), length.detail ?? 'shots');
  return plan.map(seg => {
    const shot = shots[seg.shot], i = seg.shot, start = seg.sourceStart, end = seg.sourceEnd;
    const multi = seg.parts > 1, firstPart = seg.part === 0, lastPart = seg.part === seg.parts - 1;
    const partNote = !multi ? '' : `\nThis clip is part ${seg.part + 1} of ${seg.parts} of one continuous shot. ${firstPart ? 'Begin the action; it is still in progress when the clip ends.' : lastPart ? 'Continue seamlessly from the previous clip and finish the action.' : 'Continue seamlessly from the previous clip; the action is still in progress when the clip ends.'}`;
    const planned = direction.scenes?.[i];
    const message = instructions.match(/\b(?:message|lesson)\s+(?:about|is)\s+([^.;\n]+)/i)?.[1] ?? direction.changes.message;
    const action = planned?.action ?? `${direction.changes.subject} ${customObject ? `demonstrates a new practical use of ${customObject}` : 'demonstrates one concrete step'} to illustrate ${message}. ${i===0?'Begin with the hook reveal.':i===shots.length-1?'Finish with the visible payoff.':'Advance the demonstration by one clear beat.'}`;
    const objects = planned?.objects ? [...planned.objects] : [{ name: direction.changes.subject, state: 'visible in the new setting, ready to demonstrate' }];
    if (customObject && !objects.some(o=>o.name===customObject)) objects.push({name:customObject,state:'clearly visible and ready for the demonstration'});
    for (const name of referencedActionObjects(action)) if (!objects.some(o => `${o.name} ${o.state}`.toLowerCase().includes(name))) objects.push({ name, state: 'visible in its starting position, ready for the action' });
    const duration = seg.duration;
    const base = SceneInput.parse({
      ...planned, environment: customSetting ?? planned?.environment ?? direction.changes.setting, action,
      endState: planned?.endState ?? `The demonstration finishes with a visible result supporting: ${direction.changes.message}`,
      camera: planned?.camera ?? shot.framing ?? shot.camera ?? 'Static medium framing',
      audio: planned?.audio ?? (speech==='voiceover' ? 'Clear original spoken explanation; no source recording or song' : 'Natural ambience; no source recording or song'),
      duration, objects, referenceIds,
      voiceover: speech==='silent' ? '' : planned?.voiceover ?? message,
      onScreenText: cleanOnScreenText(planned?.onScreenText ?? '').slice(0,200),
    });
    const prompts = buildScenePrompts({ ...base, stillPrompt: undefined, motionPrompt: undefined });
    const notes = instructions.trim() ? `\nAdditional owner direction: ${stripIdentity(instructions)}` : '';
    return { ...base, stillPrompt: `${prompts.stillPrompt}${notes}`, motionPrompt: `${prompts.motionPrompt}${partNote}${notes}`, sourceStart:start,sourceEnd:end,sourceShotIndex:i,
      ...(multi ? { segment: { part: seg.part, parts: seg.parts }, ...(firstPart ? {} : { startsFromPreviousEnd: true }) } : {}),
      sourceTimingNote: multi ? `Part ${seg.part + 1} of ${seg.parts} of source shot ${i + 1} (${start}s–${end}s)` : Math.abs(end-start-duration) < 0.05 ? 'Source shot timing retained' : `Source shot ${Math.round((end-start)*10)/10}s; clip ${duration}s (nearest supported length)` };
  });
}
/** Resumed drafts land on the faithful remake unless the owner clicked another card in the current flow. */
export function pickActiveDirection(directions: Direction[], value: Record<string, unknown>, mode?: string): Direction | undefined {
  const saved = directions.find(d => d.id === value.remixDirectionId);
  if (saved && (saved.faithful || value.remixDirectionPicked === true)) return saved;
  // "New idea from it" (A3) starts on the first bigger-change direction; everything else on the faithful remake.
  return mode === 'A3' ? (directions.find(d => !d.faithful) ?? directions[0]) : directions[0];
}
/** A saved storyboard from another direction, or a faithful one missing source keyframes, is replaced (history kept). */
export function needsStoryboardReplace(active: Direction | undefined, scenes: { scene_input?: unknown }[], hasKeyframes = false): boolean {
  if (!active || !scenes.length) return false;
  return scenes.some(s => { const i = (s.scene_input ?? {}) as any; return i.remixDirectionId !== active.id || (active.faithful === true && (hasKeyframes && !i.keyframes?.first || ['person','outfit','setting','words'].some(k => String(i.remakeEdits?.[k] ?? '').trim() !== String((active.edits as Record<string,string> | undefined)?.[k] ?? '').trim()))); });
}

/** One short human "Keeps" sentence; never echo source subjects/objects on a card whose setting replaced them. */
export function keepsLine(d: Direction): string {
  if (d.faithful) return 'Everything: the action, setting, props, lighting, camera and timing.';
  const t = String(d.stays ?? '').trim();
  const machine = !/^keeps the original/i.test(t) || /opening beat:|\.\.|[:;]/i.test(t) || t.length > 110;
  return !t || machine ? "Keeps the original's hook, shot order and pacing." : t;
}

/** Plain "Changes" line for a direction card. */
export function changesLine(d: Direction): string {
  if (d.faithful) return 'Only the person — plus anything you set below.';
  const c = d.changes;
  return [c.subject && `New person: ${c.subject}`, c.setting && `New setting: ${c.setting}`].filter(Boolean).join(' · ');
}
