// Browser-safe state machine for the guided Create flow (link → breakdown → make it yours → … → publish).
// The existing engines do the work; this module only decides order, gates, resume and wording.

export const NAV_ITEMS = [
  { title: 'Home', url: '/dashboard' },
  { title: 'Create', url: '/create' },
  { title: 'Library', url: '/library' },
  { title: 'Calendar', url: '/calendar' },
  { title: 'Settings', url: '/settings' },
] as const;

export type FlowKind = 'reel' | 'carousel' | 'image';
export type StepKey = 'start' | 'breakdown' | 'yours' | 'stills' | 'animate' | 'sound' | 'generate' | 'review' | 'publish';
export const STEP_LABELS: Record<StepKey, string> = {
  start: 'Start', breakdown: 'Breakdown', yours: 'Make it yours', stills: 'Approve stills', animate: 'Animate',
  sound: 'Sound', generate: 'Generate', review: 'Review', publish: 'Publish',
};
const REEL: StepKey[] = ['start', 'breakdown', 'yours', 'stills', 'animate', 'sound', 'review', 'publish'];
const STILL: StepKey[] = ['start', 'breakdown', 'yours', 'generate', 'review', 'publish'];
export function flowSteps(kind: FlowKind): StepKey[] { return kind === 'reel' ? REEL : STILL; }
export function stepLabel(kind: FlowKind, key: StepKey) {
  return key === 'generate' ? (kind === 'carousel' ? 'Generate slides' : 'Generate image') : STEP_LABELS[key];
}

export type FlowChanges = {
  person: 'same' | 'me' | 'change'; personNote: string;
  outfit: 'keep' | 'color' | 'style'; outfitNote: string;
  setting: 'keep' | 'change'; settingNote: string;
  text: 'keep' | 'rewrite'; textNote: string;
  sound: 'music' | 'voiceover' | 'none';
  note: string;
};
export const DEFAULT_CHANGES: FlowChanges = { person: 'same', personNote: '', outfit: 'keep', outfitNote: '', setting: 'keep', settingNote: '', text: 'keep', textNote: '', sound: 'music', note: '' };

export type FlowHook = { proposed: string; answer?: 'yes' | 'no'; correction: string };
export type FlowState = {
  flow: 'v3'; kind: FlowKind; stepKey: StepKey; url: string; title: string;
  analysisId?: string; projectId?: string;
  hook: FlowHook; changes: FlowChanges;
  preparedKey?: string; production?: Record<string, unknown>; publishing?: boolean;
};
export const EMPTY_FLOW: FlowState = { flow: 'v3', kind: 'reel', stepKey: 'start', url: '', title: '', hook: { proposed: '', correction: '' }, changes: DEFAULT_CHANGES };

export function hookConfirmed(hook: FlowHook | undefined) {
  if (!hook) return false;
  return hook.answer === 'yes' || (hook.answer === 'no' && hook.correction.trim().length >= 3);
}
/** The hook every later prompt uses: the owner's correction wins over the AI's guess. */
export function confirmedHook(hook: FlowHook) {
  return hook.answer === 'no' ? hook.correction.trim() : hook.proposed.trim();
}

/** Why a step cannot be opened yet, or '' when it can. Hook confirmation can never be skipped. */
export function stepBlocker(state: FlowState, key: StepKey): string {
  const steps = flowSteps(state.kind), i = steps.indexOf(key);
  if (i < 0) return 'That step is not part of this project.';
  if (i >= 1 && !state.analysisId) return 'Paste a link or pick an idea first.';
  if (i >= 2 && !hookConfirmed(state.hook)) return 'Confirm the hook first: answer Yes, or tell us what it actually is.';
  if (i >= 3 && !state.projectId) return 'Finish “Make it yours” first.';
  const clips = Number(state.production?.['clipsReady'] ?? 0);
  if (state.kind === 'reel' && (key === 'sound' || key === 'review' || key === 'publish') && clips < 1) return 'Animate at least one shot first.';
  return '';
}
export function canOpen(state: FlowState, key: StepKey) { return stepBlocker(state, key) === ''; }

/** Where a saved draft reopens: the saved step, pulled back to the furthest step its gates allow. */
export function resumeStepKey(state: FlowState): StepKey {
  const steps = flowSteps(state.kind);
  let i = Math.max(0, steps.indexOf(state.stepKey));
  while (i > 0 && !canOpen(state, steps[i] as StepKey)) i--;
  return steps[i] as StepKey;
}
export function restoreFlow(raw: unknown): FlowState {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Partial<FlowState>;
  const kind: FlowKind = s.kind === 'carousel' || s.kind === 'image' ? s.kind : 'reel';
  const merged: FlowState = { ...EMPTY_FLOW, ...s, flow: 'v3', kind, hook: { ...EMPTY_FLOW.hook, ...(s.hook ?? {}) }, changes: { ...DEFAULT_CHANGES, ...(s.changes ?? {}) } };
  return { ...merged, stepKey: resumeStepKey(merged) };
}
export function isFlowDraft(raw: unknown) { return !!raw && typeof raw === 'object' && (raw as { flow?: unknown }).flow === 'v3'; }
/** creation_drafts.step is capped at 5; the real position lives in state.stepKey. */
export function draftStepNumber(state: FlowState) { return Math.min(5, Math.max(0, flowSteps(state.kind).indexOf(state.stepKey))); }

const clean = (v: unknown, max = 240) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
/** One plain sentence for "what makes this work", built from the saved analysis (no new charge). */
export function proposedHook(analysis: any): string {
  const dna = analysis?.dna ?? analysis?.dna_analysis ?? {};
  const drivers = dna.attentionDrivers ?? {};
  const shots: any[] = analysis?.evidence?.video?.shots ?? [];
  const first = shots[0], last = shots[shots.length - 1];
  const lower = (v: string) => v.replace(/[.\s]+$/, '').replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase());
  const fromShots = first ? [clean(first.action || first.onScreen, 120).replace(/[.\s]+$/, ''), last && last !== first ? `then ${lower(clean(last.action || last.onScreen, 110))}` : ''].filter(Boolean).join(', ') : '';
  // Evidence tags such as "(observed, 0:01-0:02)" belong to the report, not to a sentence the owner confirms.
  const plain = (v: unknown) => clean(String(v ?? '').replace(/\s*\((?:observed|inferred)[^)]*\)/gi, '').replace(/^no human subject;\s*/i, ''));
  const pick = [fromShots, drivers.visualHook, drivers.subjectAction, dna.hookBreakdown?.whyItWorks, dna.hookBreakdown?.mechanism, dna.hookBreakdown?.exactText]
    .map(plain).map(v => v.replace(/[.\s]+$/, '')).find(v => v.length > 12 && !/unavailable|not available|unknown/i.test(v));
  return pick ?? '';
}

export type Beat = { range: string; happens: string; text: string[]; spoken: string; audio: string; look: string; setting: string; camera: string; cut: string };
const mmss = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
/** Beat cards in time order, from the saved shot list (or slides for pictures). */
export function beatCards(analysis: any): Beat[] {
  const shots: any[] = analysis?.evidence?.video?.shots ?? [];
  const segments: any[] = Array.isArray(analysis?.transcriptSegments) ? analysis.transcriptSegments : [];
  const audio = analysis?.evidence?.video?.audio;
  if (shots.length) return [...shots].sort((a, b) => Number(a.start) - Number(b.start)).map(s => {
    const b = s.lookBriefs?.[0];
    const spoken = segments.filter(g => Number(g.start ?? g.startSec) < Number(s.end) && Number(g.end ?? g.endSec ?? g.start) >= Number(s.start)).map(g => clean(g.text, 200)).filter(Boolean).join(' ');
    return {
      range: `${mmss(Number(s.start) || 0)}–${mmss(Number(s.end) || 0)}`,
      happens: clean(s.action || s.onScreen, 400),
      text: (s.onScreenText ?? []).map((t: any) => String(t.text ?? '')).filter(Boolean),
      spoken, audio: clean(s.audioSummary || audio?.description, 200),
      look: b ? [b.ethnicity, b.ageRange, b.build, b.skinTone, b.hair, b.facialFeatures, b.makeup, b.outfit, b.accessories].map(v => clean(v, 80)).filter(Boolean).join(' · ') : '',
      setting: clean(s.setting, 200), camera: clean([s.framing, s.camera].filter(Boolean).join(' · '), 200), cut: clean(s.transition, 40),
    };
  });
  const slides: any[] = analysis?.evidence?.slides ?? [];
  return slides.map((s, i) => ({ range: `Slide ${i + 1}`, happens: clean(s.composition || (s.subjects ?? []).join(', '), 400), text: s.exactText ? [String(s.exactText)] : [], spoken: '', audio: '', look: clean((s.subjects ?? []).join(', '), 200), setting: clean(s.lighting, 200), camera: clean(s.cameraAngle, 200), cut: '' }));
}

/** Live plain-English summary shown under the chips. */
export function changeSummary(c: FlowChanges, kind: FlowKind = 'reel'): string {
  const parts = [
    c.person === 'me' ? 'the exact same person (you, or with their permission)' : c.person === 'change' ? `a different person${c.personNote.trim() ? ` (${c.personNote.trim()})` : ''}` : 'the same look with a new face',
    c.outfit === 'keep' ? 'the same outfit' : `${c.outfit === 'color' ? 'the same outfit in a new colour' : 'a new outfit style'}${c.outfitNote.trim() ? ` (${c.outfitNote.trim()})` : ''}`,
    c.setting === 'keep' ? 'the same setting' : `a new setting${c.settingNote.trim() ? ` (${c.settingNote.trim()})` : ''}`,
    c.text === 'keep' ? 'the same on-screen words' : `rewritten on-screen words${c.textNote.trim() ? ` (${c.textNote.trim()})` : ''}`,
    ...(kind === 'reel' ? [c.sound === 'music' ? 'new music in the same style' : c.sound === 'voiceover' ? 'a voiceover' : 'no sound added'] : []),
  ];
  return `We’ll recreate this with: ${parts.join(', ')}.${c.note.trim() ? ` Also: ${c.note.trim()}` : ''}`;
}
/** The four editable fields the faithful-remake storyboard already understands. */
export function remakeEdits(c: FlowChanges) {
  const out: { person?: string; outfit?: string; setting?: string; words?: string } = {};
  if (c.person === 'change' && c.personNote.trim()) out.person = c.personNote.trim().slice(0, 300);
  if (c.outfit !== 'keep') out.outfit = (c.outfitNote.trim() || (c.outfit === 'color' ? 'Same outfit in a different colour' : 'A different outfit style')).slice(0, 300);
  if (c.setting === 'change' && c.settingNote.trim()) out.setting = c.settingNote.trim().slice(0, 300);
  if (c.text === 'rewrite' && c.textNote.trim()) out.words = c.textNote.trim().slice(0, 200);
  return out;
}
/** Owner instructions carried into every later prompt: the confirmed hook first. Kept short so prompts stay uncluttered;
 *  video changes travel as named edits, so only pictures also get the written summary. */
export function flowInstructions(state: Pick<FlowState, 'hook' | 'changes' | 'kind'>): string {
  const hook = confirmedHook(state.hook), note = state.changes.note.trim();
  const rest = state.kind === 'reel' ? (note ? `Also: ${note}` : '') : changeSummary(state.changes, state.kind);
  return [hook ? `The key moment that must land: ${hook}.` : '', rest].filter(Boolean).join(' ').slice(0, 2000);
}
export function speechModeFor(c: FlowChanges): 'voiceover' | 'silent' { return c.sound === 'voiceover' ? 'voiceover' : 'silent'; }

export type LibraryTab = 'progress' | 'ready' | 'published' | 'scheduled';
export const LIBRARY_TABS: { id: LibraryTab; label: string }[] = [
  { id: 'progress', label: 'In progress' }, { id: 'ready', label: 'Ready' }, { id: 'published', label: 'Published' }, { id: 'scheduled', label: 'Scheduled' },
];
export function libraryTab(item: { status?: string | null; media?: unknown[]; finished?: boolean; job?: { status?: string | null } | null }): LibraryTab {
  const job = item.job?.status;
  if (job === 'published' || job === 'partially_published') return 'published';
  if (job === 'scheduled') return 'scheduled';
  const done = (item.media?.length ?? 0) > 0 && item.finished !== false;
  return done || ['complete', 'completed', 'exported'].includes(String(item.status)) ? 'ready' : 'progress';
}
export const STATUS_LABEL: Record<LibraryTab, string> = { progress: 'Draft', ready: 'Ready', published: 'Published', scheduled: 'Scheduled' };

/** One credit figure for the sidebar, with its two separate balances kept visible underneath. */
export function creditSummary(plan: number | null | undefined, video: number | null | undefined) {
  const p = plan ?? null, v = video ?? null;
  return { total: p === null || v === null ? null : p + v, plan: p, video: v };
}

/** The compact breakdown a short AI call turns into one natural hook sentence. */
export function hookBrief(analysis: any): string {
  const dna = analysis?.dna ?? analysis?.dna_analysis ?? {}, video = analysis?.evidence?.video ?? {};
  const plain = (v: unknown, max = 220) => clean(String(v ?? '').replace(/\s*\((?:observed|inferred)[^)]*\)/gi, ''), max);
  const shots: any[] = [...(video.shots ?? [])].sort((a, b) => Number(a.start) - Number(b.start)).slice(0, 12);
  const lines = shots.map(s => `${mmss(Number(s.start) || 0)}–${mmss(Number(s.end) || 0)}: ${plain(s.action || s.onScreen)}${(s.onScreenText ?? []).length ? ` [text on screen: ${(s.onScreenText as any[]).map(t => plain(t.text, 80)).join(' / ')}]` : ''}`);
  const slides: any[] = analysis?.evidence?.slides ?? [];
  const pictures = slides.slice(0, 10).map((s, i) => `Slide ${i + 1}: ${plain(s.composition || (s.subjects ?? []).join(', '))}${s.exactText ? ` [text: ${plain(s.exactText, 120)}]` : ''}`);
  return [
    ...lines, ...pictures,
    video.audio?.description ? `Sound: ${plain(video.audio.description, 160)}` : '',
    dna.hookBreakdown?.mechanism ? `Analyst note: ${plain(dna.hookBreakdown.mechanism, 200)}` : '',
    dna.attentionDrivers?.visualHook ? `Opening: ${plain(dna.attentionDrivers.visualHook, 200)}` : '',
  ].filter(Boolean).join('\n').slice(0, 3500);
}
export const HOOK_SYSTEM = 'You explain why a short social post works. Reply with ONE plain sentence, at most 28 words, that says concretely what happens and what the twist or payoff is, the way a friend would describe it (for example: "She tries to kick the bottles but misses and kicks the table, then celebrates anyway"). No names, no handles, no hashtags, no quotation marks, no preamble, no analysis words like "hook" or "engagement".';
/** One clean sentence from the model's reply, or '' when the reply is unusable (the template is used instead). */
export function cleanHookSentence(text: unknown): string {
  const first = String(text ?? '').replace(/[\r\n]+/g, ' ').replace(/^\s*(?:hook|answer|sentence)\s*:\s*/i, '').replace(/^["“'‘\s]+|["”'’\s]+$/g, '').replace(/@\w+/g, '').replace(/\s+/g, ' ').trim();
  const sentence = (first.match(/^.*?[.!?](?=["”'’]?(?:\s|$))/)?.[0] ?? first).replace(/[.\s"”'’]+$/, '').trim();
  const count = sentence.split(/\s+/).filter(Boolean).length;
  return count >= 4 && count <= 45 && sentence.length <= 300 ? sentence : '';
}

/** Home's "Rendering" badge: true only while a clip or the final video is actually being made. */
export const LIVE_CLIP = ['claimed', 'submitting', 'queued', 'in_progress', 'collecting'] as const;
export const LIVE_RENDER = ['claimed', 'submitting', 'queued', 'fetching', 'rendering', 'saving'] as const;
export function isRendering(clipStatuses: (string | null | undefined)[], renderStatuses: (string | null | undefined)[]): boolean {
  return clipStatuses.some(s => (LIVE_CLIP as readonly string[]).includes(String(s))) || renderStatuses.some(s => (LIVE_RENDER as readonly string[]).includes(String(s)));
}
