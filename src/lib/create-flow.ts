// Browser-safe state machine for the guided Create flow (link → breakdown → make it yours → … → publish).
// The existing engines do the work; this module only decides order, gates, resume and wording.

export const NAV_ITEMS = [
  { title: 'Home', url: '/dashboard' },
  { title: 'Create', url: '/create' },
  { title: 'Research', url: '/research' },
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
  /** Reel length in seconds; 0 means the same length as the original. */
  seconds?: number;
  /** How finely a reel is copied: one clip per stretch of a shot, or a new clip about every 4 seconds. */
  detail?: 'shots' | 'frames';
};
export const DEFAULT_CHANGES: FlowChanges = { person: 'same', personNote: '', outfit: 'keep', outfitNote: '', setting: 'keep', settingNote: '', text: 'keep', textNote: '', sound: 'music', note: '' };

export type FlowHook = { proposed: string; answer?: 'yes' | 'no'; correction: string };
export type FlowState = {
  flow: 'v3'; kind: FlowKind; stepKey: StepKey; url: string; title: string;
  analysisId?: string; projectId?: string;
  hook: FlowHook; changes: FlowChanges;
  /** True once the format was chosen (by the owner, a research link, or the suggestion from the source post). */
  kindPicked?: boolean;
  preparedKey?: string; production?: Record<string, unknown>; publishing?: boolean;
  /** A research idea carried into this project (its words fill the notes and the publish cards). */
  idea?: IdeaSeed;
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
  if (i >= 1 && !state.analysisId && !state.idea) return 'Paste a link or pick an idea first.';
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
export function changeSummary(c: FlowChanges, kind: FlowKind = 'reel', ideaOnly = false): string {
  if (ideaOnly) return `We’ll make this idea as ${kind === 'reel' ? 'a reel' : kind === 'carousel' ? 'a carousel' : 'an image'}${kind === 'reel' ? `, with ${c.sound === 'music' ? 'new music' : c.sound === 'voiceover' ? 'a voiceover' : 'no sound added'}` : ''}.${c.note.trim() ? ` ${c.note.trim()}` : ''}`;
  const parts = [
    c.person === 'me' ? 'the exact same person (you, or with their permission)' : c.person === 'change' ? `a different person${c.personNote.trim() ? ` (${c.personNote.trim()})` : ''}` : 'the same look with a new face',
    ...(kind === 'carousel' ? [] : [c.outfit === 'keep' ? 'the same outfit' : `${c.outfit === 'color' ? 'the same outfit in a new colour' : 'a new outfit style'}${c.outfitNote.trim() ? ` (${c.outfitNote.trim()})` : ''}`]),
    c.setting === 'keep' ? (kind === 'carousel' ? 'the same look and background' : kind === 'image' ? 'the same background' : 'the same setting') : `${kind === 'carousel' ? 'a new look and background' : kind === 'image' ? 'a new background' : 'a new setting'}${c.settingNote.trim() ? ` (${c.settingNote.trim()})` : ''}`,
    c.text === 'keep' ? (kind === 'reel' ? 'the same on-screen words' : 'the same words') : `${kind === 'reel' ? 'rewritten on-screen words' : 'rewritten words'}${c.textNote.trim() ? ` (${c.textNote.trim()})` : ''}`,
    ...(kind === 'reel' ? [c.sound === 'music' ? 'new music in the same style' : c.sound === 'voiceover' ? 'a voiceover' : 'no sound added', c.seconds ? `${c.seconds} seconds long` : 'the same length as the original', ...(c.detail === 'frames' ? ['copied frame by frame'] : [])] : []),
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
export function flowInstructions(state: Pick<FlowState, 'hook' | 'changes' | 'kind'> & { idea?: IdeaSeed; analysisId?: string }): string {
  const hook = confirmedHook(state.hook), note = state.changes.note.trim();
  const rest = state.idea && !state.analysisId ? note : state.kind === 'reel' ? (note ? `Also: ${note}` : '') : changeSummary(state.changes, state.kind);
  return [hook ? `The key moment that must land: ${hook}.` : '', rest].filter(Boolean).join(' ').slice(0, 2000);
}
/** The brief a carousel is written from: what the owner typed in the studio, else their Create answers.
 *  The confirmed hook always comes first, so cutting a long note to fit never loses it. */
export function carouselBrief(typed: unknown, prefs: any, max = 2000): string {
  const own = String(typed ?? '').trim();
  if (own) return own.slice(0, max);
  const angle = String(prefs?.angle ?? '').trim(), hook = String(prefs?.confirmedHook ?? '').trim();
  const lead = hook && !angle.includes(hook) ? `The key moment that must land: ${hook}.` : '';
  return [lead, angle].filter(Boolean).join(' ').slice(0, max).trim();
}
/** One slide's source text as a headline and the lines under it, word for word. */
export function splitSlideText(text: unknown): { headline: string; body: string } {
  const lines = String(text ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (lines.length > 1) return { headline: lines[0] as string, body: lines.slice(1).join('\n') };
  const one = lines[0] ?? '', words = one.split(/\s+/).filter(Boolean);
  if (words.length <= 12) return { headline: one, body: '' };
  const stop = one.search(/[.!?:](\s|$)/);
  if (stop > 0 && one.slice(0, stop + 1).split(/\s+/).length <= 14 && stop + 1 < one.length) return { headline: one.slice(0, stop + 1).trim(), body: one.slice(stop + 1).trim() };
  return { headline: words.slice(0, 8).join(' '), body: words.slice(8).join(' ') };
}
/** The words on a source carousel or image, slide by slide, for "Keep words". Slides keep their positions, so a wordless slide stays wordless. */
export function sourceSlideWords(blueprint: any): { headline: string; body: string }[] {
  const slides = (blueprint?.slides ?? []).map((s: any) => String(s?.exactText ?? '').trim()).slice(0, 12);
  return slides.some(Boolean) ? slides.map(splitSlideText) : [];
}
/** The words shown on screen in a source video, in order, each once: what "Keep words" keeps when a video becomes slides. */
export function sourceScreenWords(blueprint: any): string[] {
  const out: string[] = [];
  for (const scene of blueprint?.scenes ?? []) {
    const raw = scene?.onScreenText, items = Array.isArray(raw) ? raw : [raw];
    for (const item of items) {
      const text = String((item && typeof item === 'object' ? item.text : item) ?? '').trim();
      if (text && !/^(none|n\/a|no text)$/i.test(text) && !out.includes(text)) out.push(text);
    }
  }
  return out.slice(0, 40);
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

/** What Home and Library say about a video that is still being made: the step, and how many clips are done out of how many. */
export function renderingNote(x: { animating: boolean; joining: boolean; clipsDone: number; clipsTotal: number }): string | null {
  if (x.joining) return 'Joining your clips';
  if (x.animating) return x.clipsTotal ? `Animating · ${Math.min(x.clipsDone, x.clipsTotal)} of ${x.clipsTotal} clips` : 'Animating';
  return null;
}

// ── Research → Create ────────────────────────────────────────────────
/** Reel / Carousel / Image from a scraped post type ("Video", "Sidecar", "Image") or an idea format ("Reel", "Story", "Post"). */
export function kindFromPostType(type: unknown): FlowKind {
  const t = String(type ?? '').toLowerCase();
  if (/sidecar|carousel|album|slide/.test(t)) return 'carousel';
  if (/video|reel|clip|story/.test(t)) return 'reel';
  if (/image|photo|picture|post/.test(t)) return 'image';
  return 'reel';
}
/** "Remake this post": the Create address fields for a research post, or null when it has no usable link. */
export function remakeSearch(post: { url?: unknown; type?: unknown } | null | undefined): { url: string; kind: FlowKind } | null {
  const url = String(post?.url ?? '').trim();
  if (url.length > 600 || !/^https:\/\/(?:[\w-]+\.)?(?:instagram\.com|facebook\.com|fb\.watch)\//i.test(url)) return null;
  return { url, kind: kindFromPostType(post?.type) };
}
export type RemakePost = { url: string; kind: FlowKind; labels: string[]; caption: string; engagement: number | null };
/** Every post in a report worth remaking (top posts, most liked, most commented, proven hooks), one entry per link. */
export function remakeCandidates(dna: any): RemakePost[] {
  const out = new Map<string, RemakePost>();
  const add = (post: any, label: string, caption?: unknown) => {
    const s = remakeSearch(post); if (!s) return;
    const had = out.get(s.url);
    if (had) { if (!had.labels.includes(label)) had.labels.push(label); if (!had.caption) had.caption = clean(caption, 240); return; }
    const n = Number(post?.engagement);
    out.set(s.url, { ...s, labels: [label], caption: clean(caption, 240), engagement: Number.isFinite(n) && post?.engagement != null ? n : null });
  };
  const perf = dna?.performanceMetrics ?? {};
  (Array.isArray(dna?.topPosts) ? dna.topPosts : []).forEach((p: any, i: number) => add(p, `Top post #${i + 1}`, p?.caption));
  for (const [key, label] of [['highestLikedPost', 'Most liked'], ['highestCommentedPost', 'Most commented']] as const) {
    const p = perf[key] ?? dna?.[key];
    if (p) add({ url: p.url, type: p.postType ?? p.type, engagement: p.likes != null && p.comments != null ? Number(p.likes) + Number(p.comments) : null }, label, p.captionExcerpt ?? p.caption);
  }
  for (const h of (Array.isArray(dna?.hookAnalysis?.provenHooks) ? dna.hookAnalysis.provenHooks : [])) {
    const url = h?.sourceUrl ?? h?.url;
    add({ url, type: h?.postType ?? out.get(String(url ?? ''))?.kind, engagement: h?.engagementOnThisPost }, 'Proven hook', h?.actualOpeningLine);
  }
  return [...out.values()];
}

export type IdeaSeed = { id?: string; reportId?: string; title: string; hook: string; format: string; description: string; captionOpener: string; cta: string; hashtags: string[] };
export function ideaSeed(idea: any): IdeaSeed {
  const tags: unknown[] = Array.isArray(idea?.hashtags) ? idea.hashtags : [];
  return {
    ...(idea?.id ? { id: String(idea.id) } : {}), ...(idea?.research_report_id ? { reportId: String(idea.research_report_id) } : {}),
    title: clean(idea?.title, 200), hook: clean(idea?.hook, 300), format: clean(idea?.format, 40), description: clean(idea?.description, 600),
    captionOpener: clean(idea?.caption_opener ?? idea?.captionOpener, 400), cta: clean(idea?.cta, 200),
    hashtags: tags.map(t => String(t).replace(/^#+/, '').replace(/\s+/g, '')).filter(Boolean).slice(0, 30),
  };
}
const hashLine = (tags: string[]) => tags.map(t => `#${t}`).join(' ');
/** The idea written out for the "Make it yours" notes box. */
export function ideaNotes(seed: IdeaSeed): string {
  return [seed.hook && `Hook: ${seed.hook}`, seed.format && `Format: ${seed.format}`, seed.description && `Concept: ${seed.description}`, seed.captionOpener && `Caption opener: ${seed.captionOpener}`, seed.cta && `Call to action: ${seed.cta}`, seed.hashtags.length && `Hashtags: ${hashLine(seed.hashtags)}`].filter(Boolean).join('\n').slice(0, 1200);
}
/** "Create this": a fresh Create run that starts from a research idea instead of a post link. */
export function ideaFlow(idea: any): FlowState {
  const seed = ideaSeed(idea);
  return { ...EMPTY_FLOW, kind: kindFromPostType(seed.format), title: seed.title, idea: seed, stepKey: 'breakdown', hook: { proposed: seed.hook, correction: '' }, changes: { ...DEFAULT_CHANGES, note: ideaNotes(seed) } };
}
/** The idea's words for each Publish card (the owner can still edit or rewrite them there). */
export function ideaPublishCopy(seed: IdeaSeed) {
  const caption = [seed.captionOpener, seed.cta].filter(Boolean).join('\n\n');
  return { title: seed.title.slice(0, 100), caption, description: caption, hashtags: hashLine(seed.hashtags) };
}
/** Publish cards saved on a new project so the idea's caption, call to action and hashtags are already there. */
export function ideaWrapup(seed: IdeaSeed) {
  const copy = ideaPublishCopy(seed);
  return { selected: [] as string[], copies: { instagram: copy, facebook: copy }, publishStage: 0 };
}
/** The saved-project fields the picture studios already read for an idea with no source post. */
export function ideaProjectData(seed: IdeaSeed, kind: FlowKind) {
  const common = { title: seed.title, concept: seed.description, textOverlay: seed.hook, caption: [seed.captionOpener, seed.cta].filter(Boolean).join('\n\n'), hashtags: seed.hashtags, cta: seed.cta, researchReportId: seed.reportId ?? null };
  if (kind !== 'carousel') return common;
  return { ...common, hook: seed.hook, slides: [
    { index: 1, role: 'hook', headline: seed.hook, body: '', visualNote: seed.description },
    { index: 2, role: 'value', headline: seed.title, body: seed.description, visualNote: seed.description },
    { index: 3, role: 'cta', headline: seed.cta, body: '', visualNote: '' },
  ], designBrief: { palette: '', typography: '', layout: '', mood: '', overlays: seed.hook } };
}

/** Research: when the Instagram data connection is rejected, say exactly what to do instead of a generic failure. */
export const RESEARCH_KEY_MESSAGE = 'Research can’t collect Instagram data right now because the data connection was rejected. Add your own Apify key in Settings → API keys, then run it again. No credits were taken.';
export function isDataKeyFailure(status: unknown): boolean { return status === 401 || status === 402 || status === 403; }
export const REPORT_KINDS = [
  { mode: 'competitor', title: 'Analyze a competitor', blurb: 'Profile, engagement, formats, posting times, proven hooks, pillars, gaps, a 30-day plan and hashtags.', label: '@handle or Instagram profile link', placeholder: '@alexhormozi or instagram.com/garyvee' },
  { mode: 'niche', title: 'Research a niche', blurb: 'What is working across a niche right now, and where the openings are.', label: 'Niche keywords', placeholder: 'e.g. fitness coaching for busy mums' },
  { mode: 'topic', title: 'Explore a topic', blurb: 'Angles, hooks and formats people respond to on one topic.', label: 'Topic', placeholder: 'e.g. lead generation, meal prep, credit repair' },
] as const;
export type ReportMode = (typeof REPORT_KINDS)[number]['mode'];
/** "@handle", "handle" or a profile link → the bare handle the report engine expects. */
export function reportSubject(mode: ReportMode, input: string): string {
  const v = input.trim();
  if (mode !== 'competitor') return v.slice(0, 200);
  const fromUrl = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i)?.[1];
  return (fromUrl ?? v).replace(/^@+/, '').replace(/\/+$/, '').trim().slice(0, 80);
}

/** The format the source post already is: the starting suggestion for "What are you making?". */
export function suggestedKind(analysis: any): FlowKind {
  const e = analysis?.evidence ?? {};
  if ((e.video?.shots ?? []).length || e.video) return 'reel';
  return (e.slides ?? []).length > 1 ? 'carousel' : 'image';
}
/** Each format asks only the questions that apply to it. */
export const KIND_QUESTIONS: Record<FlowKind, { title: string; outfit: boolean; sound: boolean; setting: string; text: string }> = {
  reel: { title: 'Your reel: what should change?', outfit: true, sound: true, setting: 'Setting', text: 'Text on screen' },
  carousel: { title: 'Your carousel: what should change?', outfit: false, sound: false, setting: 'Look and background', text: 'Words on the slides' },
  image: { title: 'Your image: what should change?', outfit: true, sound: false, setting: 'Background', text: 'Words on the picture' },
};
