import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Film, MapPin, Mic, Music, ScanSearch, Type, User, Image as ImageIcon, LayoutGrid, Lightbulb, Link2, Loader2, Save, Search, Sparkles, Wand2, X } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { ReviewCard } from './ReviewPostPrimitives';
import { AppPage } from './AppPage';
import { InspirationStudio } from './InspirationStudio';
import { ImageStudio } from './ImageStudio';
import { CarouselStudio } from './CarouselStudio';
import { ReviewAndPublish } from './ReviewAndPublish';
import { FilmPublishScreen } from './FilmPublishScreen';
import { getAnalysisById } from '@/lib/analyze.functions';
import { creationSources, listCreationDrafts, loadCreationDraft, saveCreationDraft } from '@/lib/creation-drafts.functions';
import { createProject, updateProject } from '@/lib/projects.functions';
import { createInspirationProject } from '@/lib/inspiration.functions';
import { prefillRemixStoryboard } from '@/lib/video-remake.functions';
import { applyKeyMoment } from '@/lib/inspiration.functions';
import { writeHookSentence } from '@/lib/create-flow.functions';
import { faithfulDirection, sourceShots } from '@/lib/remix-directions';
import { REEL_MAX_SECONDS, REEL_MIN_SECONDS, planReelSegments, reelFrameTimes, reelPlanSeconds, reelTargetSeconds, sourceReelSeconds } from '@/lib/reel-plan';
import { captureVideoFrames } from '@/lib/source-frames';
import { getSourceKeyframes, saveSourceFrames } from '@/lib/keyframes.functions';
import { clipVideoCredits } from '@/lib/video-models';
import { Slider } from './ui/slider';
import { getLibraryContent, saveLibraryContent } from '@/lib/content-library.functions';
import { listResearchReports, getResearchReport, createResearchReport, generateContentIdeas, getContentIdea } from '@/lib/research.functions';
import { confirmRights, getCopyModeContext } from '@/lib/clone-copy.functions';
import { LIKENESS_MODE, LIKENESS_OFF_MODE, LIKENESS_OFF_STATEMENT, LIKENESS_STATEMENT } from '@/lib/clone-rules';
import { ACTION_COSTS, CREDIT_BALANCE_KEY, parseInsufficientCredits } from '@/lib/credits';
import { takePendingSourceUrl } from '@/lib/pending-source-url';
import { REPORT_KINDS, ideaFlow, ideaProjectData, ideaSeed, ideaWrapup, remakeCandidates, reportSubject, type IdeaSeed, type ReportMode } from '@/lib/create-flow';
import { EMPTY_FLOW, KIND_QUESTIONS, suggestedKind, beatCards, changeSummary, confirmedHook, draftStepNumber, flowInstructions, flowSteps, hookConfirmed, isFlowDraft, proposedHook, remakeEdits, restoreFlow, resumeStepKey, speechModeFor, stepBlocker, stepLabel, type FlowChanges, type FlowKind, type FlowState, type StepKey } from '@/lib/create-flow';

const route = getRouteApi('/_authenticated/create');
const KINDS = [
  { id: 'reel', label: 'Reel', note: 'A short video, shot by shot.', Icon: Film },
  { id: 'carousel', label: 'Carousel', note: 'A swipe-through set of slides.', Icon: LayoutGrid },
  { id: 'image', label: 'Image', note: 'One picture with your message.', Icon: ImageIcon },
] as const;
const HELP: Record<StepKey, string> = {
  start: 'Paste a post link or find an idea.',
  breakdown: 'Choose what you want to create, then confirm the hook below.',
  yours: 'Pick what you’re making, then answer a few quick questions for it.',
  stills: 'We draw a start and an end picture for each shot. Tap “Looks good” on each one, or redo it with a note.',
  animate: 'Turn your approved pictures into moving shots. The total is shown before anything runs, and you can redo any single shot.',
  sound: 'Add a voiceover or music. Everything here is optional.',
  generate: 'Make your content. Each button shows its price before it runs.',
  review: 'Check the result, redo anything you like, then download or go on to publish.',
  publish: 'Choose where to post, edit the words, then post now or schedule.',
};

function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">{options.map(o => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold transition-colors ${value === o.id ? 'border-accent-primary bg-accent-primary/15 text-foreground ring-1 ring-accent-primary' : 'border-border bg-card text-foreground hover:border-accent-primary/60'}`}>{value === o.id && <Check className="mr-1.5 inline size-4 text-accent-primary"/>}{o.label}</button>)}</div>;
}
function Group({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 border-b border-border pb-5 last:border-0 last:pb-0"><h3 className="text-lg font-bold">{title}</h3>{children}</section>;
}

/** Research inside Create: run a new report or open a saved one, then pick a post to remake or an idea to make. */
function IdeaPicker({ onPick, onPickIdea }: { onPick: (url: string, kind: FlowKind) => void; onPickIdea: (idea: any) => void }) {
  const qc = useQueryClient();
  const list = useServerFn(listResearchReports), get = useServerFn(getResearchReport), run = useServerFn(createResearchReport), ideasFn = useServerFn(generateContentIdeas);
  const [reportId, setReportId] = useState(''), [mode, setMode] = useState<ReportMode>('competitor'), [subject, setSubject] = useState(''), [busy, setBusy] = useState<'' | 'report' | 'ideas'>('');
  const { data: reports, isLoading } = useQuery({ queryKey: ['create-idea-reports'], queryFn: () => list() });
  const ready = (reports?.reports ?? []).filter(r => r.status === 'ready' || r.status === 'completed' || r.status === 'complete');
  const { data: report, isFetching } = useQuery({ queryKey: ['create-idea-report', reportId], queryFn: () => get({ data: { id: reportId } }), enabled: !!reportId });
  const posts = remakeCandidates(report?.report.dna_report);
  const ideas = [...((report as any)?.ideas ?? [])].sort((x: any, y: any) => Number(y.virality_score ?? 0) - Number(x.virality_score ?? 0)).slice(0, 9);
  const kind = REPORT_KINDS.find(k => k.mode === mode) ?? REPORT_KINDS[0];
  const fail = (e: unknown) => { const short = parseInsufficientCredits(e); toast.error(short ? `Not enough credits: this costs ${short.required} and you have ${short.available}.` : (e as Error).message); };
  const runNew = async () => {
    const value = reportSubject(mode, subject);
    if (!value) { toast.error('Type what to research first.'); return; }
    setBusy('report');
    try { const { id } = await run({ data: { mode, subject: value } }); await qc.invalidateQueries({ queryKey: ['create-idea-reports'] }); setReportId(id); toast.success('Report ready. Pick a post or an idea below.'); }
    catch (e) { fail(e); } finally { setBusy(''); qc.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY }); }
  };
  const makeIdeas = async () => {
    setBusy('ideas');
    try { await ideasFn({ data: { id: reportId, mode: 'replace', preferences: { goal: '', niche: '', toneOfVoice: '', keywords: [] } } }); await qc.invalidateQueries({ queryKey: ['create-idea-report', reportId] }); }
    catch (e) { fail(e); } finally { setBusy(''); qc.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY }); }
  };
  return <div className="mt-4 space-y-5 rounded-xl border border-border bg-card p-4">
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); if (!busy) void runNew(); }}>
      <p className="text-base font-semibold">Run a new report</p>
      <div role="radiogroup" aria-label="Report type" className="flex flex-wrap gap-2">{REPORT_KINDS.map(k => <button key={k.mode} type="button" role="radio" aria-checked={mode === k.mode} onClick={() => setMode(k.mode)} className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${mode === k.mode ? 'border-accent-primary bg-accent-primary/15 ring-1 ring-accent-primary' : 'border-border hover:border-accent-primary/60'}`}>{k.title}</button>)}</div>
      <div className="flex flex-col gap-3 sm:flex-row"><Input aria-label={kind.label} className="min-h-11 flex-1 text-base" placeholder={kind.placeholder} value={subject} onChange={e => setSubject(e.target.value)}/><Button type="submit" className="min-h-11" disabled={!!busy}>{busy === 'report' ? <><Loader2 className="size-4 animate-spin"/>Working… up to a minute</> : `Run report · ${ACTION_COSTS.report} credits`}</Button></div>
      <p className="text-sm text-muted-foreground">Free when you ran the same subject in the last 12 hours.</p>
    </form>
    <div className="border-t border-border pt-4">
      {isLoading ? <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin"/>Loading your research…</p> : ready.length === 0 ? <p className="text-sm text-muted-foreground">You have no finished reports yet. Run one above.</p> : <label className="block text-sm font-semibold">Or open a report you already ran<select aria-label="Research report" className="mt-2 w-full rounded-md border border-input bg-background p-3 text-base" value={reportId} onChange={e => setReportId(e.target.value)}><option value="">Choose a report</option>{ready.map(r => <option key={r.id} value={r.id}>{r.subject} ({r.mode})</option>)}</select></label>}
    </div>
    {isFetching && <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin"/>Loading the report…</p>}
    {reportId && !isFetching && report && <>
      <section aria-label="Posts to remake" className="space-y-3">
        <h4 className="text-base font-bold">Posts to remake</h4>
        <p className="text-sm text-muted-foreground">Choosing one fills the link and starts its breakdown ({ACTION_COSTS.analysis} plan credits; free if you analyzed it recently).</p>
        {posts.length === 0 && <p className="text-sm">This report has no post links saved.</p>}
        <ul className="grid gap-3 sm:grid-cols-2">{posts.map(p => <li key={p.url} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{p.labels.join(' · ')} · {p.kind}{p.engagement != null ? ` · ${p.engagement} interactions` : ''}</p><p className="line-clamp-3 break-words text-sm">{p.caption || 'No caption saved'}</p><div className="mt-auto flex flex-wrap gap-2"><Button size="sm" onClick={() => onPick(p.url, p.kind)}>Remake this post · {ACTION_COSTS.analysis} credits</Button><Button size="sm" variant="outline" asChild><a href={p.url} target="_blank" rel="noreferrer">View</a></Button></div></li>)}</ul>
      </section>
      <section aria-label="Ideas to make" className="space-y-3 border-t border-border pt-4">
        <h4 className="text-base font-bold">Ideas to make</h4>
        {ideas.length === 0 ? <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 text-sm text-muted-foreground">No ideas written for this report yet.</p><Button variant="outline" disabled={!!busy} onClick={makeIdeas}>{busy === 'ideas' ? <><Loader2 className="size-4 animate-spin"/>Writing ideas…</> : `Write 25 ideas · ${ACTION_COSTS.ideas} credits`}</Button></div>
          : <ul className="grid gap-3 sm:grid-cols-2">{ideas.map((i: any) => <li key={i.id} className="flex min-w-0 flex-col gap-2 rounded-lg border border-border p-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{i.format}{i.virality_score != null ? ` · viral score ${i.virality_score}` : ''}</p><p className="break-words font-semibold">{i.title}</p><p className="line-clamp-3 break-words text-sm text-muted-foreground">{i.hook}</p><div className="mt-auto pt-1"><Button size="sm" onClick={() => onPickIdea(i)}>Create this · free to start</Button></div></li>)}</ul>}
      </section>
    </>}
    <Button variant="link" className="h-auto p-0" asChild><Link to="/research">Open the full Research page</Link></Button>
  </div>;
}

/** The research idea a project is built from, shown wherever the source post would be. */
function IdeaSummary({ idea }: { idea: IdeaSeed }) {
  const rows = [['Hook', idea.hook], ['Format', idea.format], ['Concept', idea.description], ['Caption opener', idea.captionOpener], ['Call to action', idea.cta], ['Hashtags', idea.hashtags.map(t => `#${t}`).join(' ')]].filter(r => r[1]);
  return <dl className="grid gap-3 text-base">{rows.map(([k, v]) => <div key={k} className="grid gap-1 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3"><dt className="text-xs font-semibold uppercase tracking-wide text-review-muted sm:pt-1">{k}</dt><dd className="whitespace-pre-line break-words">{v}</dd></div>)}</dl>;
}

function PersonChoice({ analysisId, changes, onChange }: { analysisId: string; changes: FlowChanges; onChange: (p: Partial<FlowChanges>) => void }) {
  const qc = useQueryClient(), context = useServerFn(getCopyModeContext), confirm = useServerFn(confirmRights);
  const key = ['exact-likeness', analysisId];
  const { data: confirmed = false } = useQuery({ queryKey: key, queryFn: async () => (await context({ data: { analysisId } })).exactLikeness });
  const [saving, setSaving] = useState(false);
  const record = async (allowed: boolean) => {
    setSaving(true);
    try { await confirm({ data: { analysisId, mode: allowed ? LIKENESS_MODE : LIKENESS_OFF_MODE, statement: allowed ? LIKENESS_STATEMENT : LIKENESS_OFF_STATEMENT } }); qc.setQueryData(key, allowed); toast.success(allowed ? 'Saved. Your content will keep the exact same person.' : 'Saved. Your content will use a new face.'); }
    catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };
  return <Group title="Person">
    <Chips label="Person" value={changes.person} options={[{ id: 'same', label: 'Same look, new face' }, { id: 'me', label: 'It’s me or I have permission' }, { id: 'change', label: 'Change the person' }]} onChange={person => { onChange({ person }); if (person !== 'me' && confirmed) void record(false); }}/>
    {changes.person === 'me' && <label className="flex items-start gap-3 text-sm"><input type="checkbox" aria-label={LIKENESS_STATEMENT} className="mt-1 size-4 shrink-0 accent-primary" checked={confirmed} disabled={saving || confirmed} onChange={e => { if (e.target.checked) void record(true); }}/><span className="font-medium">{LIKENESS_STATEMENT}{!confirmed && <span className="block font-normal text-muted-foreground">Until you tick this, your content uses a new face.</span>}</span></label>}
    {changes.person === 'change' && <Input aria-label="Describe the new person" placeholder="Ethnicity, hair, age, gender, build — e.g. a Black woman in her 30s with short curls, athletic build" value={changes.personNote} onChange={e => onChange({ personNote: e.target.value })}/>}
    <p className="text-sm text-muted-foreground">We match the look and the moves. The face is new unless it’s you or you have permission.</p>
  </Group>;
}

export function CreateFlow() {
  const search = route.useSearch();
  const navigate = useNavigate(), qc = useQueryClient();
  const saveFn = useServerFn(saveCreationDraft), loadFn = useServerFn(loadCreationDraft), draftsFn = useServerFn(listCreationDrafts), sourcesFn = useServerFn(creationSources);
  const analysisFn = useServerFn(getAnalysisById), libraryFn = useServerFn(getLibraryContent);
  const framesFn = useServerFn(getSourceKeyframes), saveFramesFn = useServerFn(saveSourceFrames);
  /** Free: saves a frame of the original video at the start and end of every clip, so each picture copies the real moment. */
  const captureFrames = async (analysisId: string, times: number[]) => {
    const have = await framesFn({ data: { analysisId } });
    const missing = times.filter(t => !have.frames.some(f => Math.abs(f.time - t) <= 0.35));
    if (!missing.length) return;
    if (!have.videoUrl) throw new Error('No saved video.');
    let batch: { time: number; base64: string }[] = [];
    const flush = async () => { if (batch.length) { const frames = batch; batch = []; await saveFramesFn({ data: { analysisId, frames } }); } };
    await captureVideoFrames(have.videoUrl, missing, async (time, base64) => { batch.push({ time, base64 }); if (batch.length >= 4) await flush(); });
    await flush();
  };
  const createFn = useServerFn(createProject), updateFn = useServerFn(updateProject), filmFn = useServerFn(createInspirationProject), prepareFn = useServerFn(prefillRemixStoryboard), ideaFn = useServerFn(getContentIdea), wrapupFn = useServerFn(saveLibraryContent), keyMomentFn = useServerFn(applyKeyMoment), hookFn = useServerFn(writeHookSentence);
  const [hookWriting, setHookWriting] = useState(false), hookAsked = useRef('');
  const [state, setState] = useState<FlowState>(EMPTY_FLOW), [id, setId] = useState('');
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [saved, setSaved] = useState('');
  const [analyzing, setAnalyzing] = useState(false), [ideas, setIdeas] = useState(false), [autoUrl, setAutoUrl] = useState(''), [fullOpen, setFullOpen] = useState(false);
  const current = useRef(state); current.current = state;
  const queue = useRef<Promise<unknown>>(Promise.resolve()), closing = useRef(false), hasDraftUrl = useRef(false), ownDraftId = useRef('');
  const patch = (p: Partial<FlowState>) => setState(s => ({ ...s, ...p }));
  const change = (p: Partial<FlowChanges>) => setState(s => ({ ...s, changes: { ...s.changes, ...p } }));
  const { data: sources = [] } = useQuery({ queryKey: ['creation-sources'], queryFn: () => sourcesFn(), enabled: ready && state.stepKey === 'start' });
  const { data: analysis } = useQuery({ queryKey: ['writing-source', state.analysisId], queryFn: () => analysisFn({ data: { id: state.analysisId ?? '' } }), enabled: !!state.analysisId });

  useEffect(() => {
    // Our own first autosave puts this draft's id in the address. The page already holds that
    // draft, so reloading it would restart a running analysis and unmount the link box mid-typing.
    if (search.draftId && search.draftId === ownDraftId.current) return;
    ownDraftId.current = '';
    let live = true; setReady(false);
    (async () => {
      try {
        if (search.draftId) {
          const d = await loadFn({ data: { id: search.draftId } });
          if (!live) return;
          if (!isFlowDraft(d.state)) { await navigate({ to: '/app', search: { draftId: search.draftId }, replace: true }); return; }
          hasDraftUrl.current = true; setId(d.id); setState(restoreFlow(d.state));
        } else if (search.projectId) {
          const drafts = await draftsFn();
          const match = drafts.find((d: any) => isFlowDraft(d.state) && d.state?.projectId === search.projectId);
          if (match) { await navigate({ to: '/create', search: { draftId: match.id }, replace: true }); return; }
          const { item } = await libraryFn({ data: { id: search.projectId } });
          if (!live) return;
          const kind: FlowKind = item.format === 'film' ? 'reel' : item.format === 'carousel' ? 'carousel' : 'image';
          // An older project has no saved hook answer; it resumes at review rather than being sent back.
          setId(crypto.randomUUID());
          setState(restoreFlow({ ...EMPTY_FLOW, kind, title: item.title ?? '', analysisId: item.analysis_id ?? undefined, projectId: item.id, hook: { proposed: '', answer: 'yes', correction: '' }, production: { clipsReady: item.media?.length ? 1 : 0 }, stepKey: 'review' }));
        } else if (search.ideaId) {
          const { idea } = await ideaFn({ data: { id: search.ideaId } });
          if (!live) return;
          setId(crypto.randomUUID()); setState({ ...ideaFlow(idea), kindPicked: true });
        } else {
          if (!live) return;
          const kind: FlowKind = search.kind === 'carousel' || search.kind === 'image' ? search.kind : 'reel';
          setId(crypto.randomUUID()); setAutoUrl(search.url ?? '');
          setState({ ...EMPTY_FLOW, kind, kindPicked: !!search.kind, url: search.url ?? takePendingSourceUrl(), analysisId: search.analysisId, stepKey: search.analysisId ? 'breakdown' : 'start' });
        }
        if (live) setReady(true);
      } catch (e) { toast.error((e as Error).message); }
    })();
    return () => { live = false; };
  }, [search.draftId, search.projectId, search.ideaId]);

  // The AI's one-sentence hook is proposed once per source, from the saved breakdown.
  // A short AI call writes it so it reads naturally; if that fails, the sentence built from the breakdown is used.
  useEffect(() => {
    const analysisId = state.analysisId;
    if (!analysis || (analysis as any).status !== 'ready' || !analysisId || state.hook.proposed || state.hook.answer || hookAsked.current === analysisId) return;
    hookAsked.current = analysisId; setHookWriting(true);
    const use = (proposed: string) => { if (proposed) setState(s => s.analysisId === analysisId && !s.hook.proposed && !s.hook.answer ? { ...s, hook: { ...s.hook, proposed } } : s); };
    hookFn({ data: { analysisId } }).then(r => use(r.hook || proposedHook(analysis))).catch(() => use(proposedHook(analysis))).finally(() => setHookWriting(false));
  }, [analysis, state.analysisId, state.hook.proposed, state.hook.answer]);

  // The format starts on what the original post is; the owner can switch it on "Make it yours".
  useEffect(() => {
    if (!analysis || (analysis as any).status !== 'ready' || state.kindPicked || state.projectId || (state.stepKey !== 'start' && state.stepKey !== 'breakdown')) return;
    setState(s => s.kindPicked || s.projectId ? s : { ...s, kind: suggestedKind(analysis), kindPicked: true });
  }, [analysis, state.kindPicked, state.projectId, state.stepKey]);

  // Reopened while the post was still being read (closed tab, phone switched apps, reload):
  // show the progress again and carry on from the last saved stage. Nothing is charged twice.
  useEffect(() => {
    if (!ready || analyzing || state.projectId || state.stepKey !== 'start' || (analysis as any)?.status !== 'processing') return;
    setAnalyzing(true);
  }, [ready, analyzing, analysis, state.projectId, state.stepKey]);

  const title = (s: FlowState) => s.title.trim() || (analysis?.dna as any)?.sourceAccount || 'Untitled project';
  const persist = (next = current.current) => {
    if (!id) return Promise.resolve();
    setSaved('Saving…');
    const task = queue.current.catch(() => {}).then(() => saveFn({ data: { id, step: draftStepNumber(next), state: next as unknown as Record<string, unknown>, title: String(title(next)).slice(0, 200), completed: false } }));
    queue.current = task;
    return task.then(() => { setSaved('Draft saved'); qc.invalidateQueries({ queryKey: ['creation-drafts'] }); if (!hasDraftUrl.current && !closing.current) { hasDraftUrl.current = true; ownDraftId.current = id; navigate({ to: '/create', search: { draftId: id }, replace: true }); } }).catch(e => { setSaved('Not saved'); throw e; });
  };
  useEffect(() => {
    if (!ready) return;
    const s = current.current;
    if (!hasDraftUrl.current && !s.analysisId && !s.idea && !s.url.trim()) return; // nothing worth saving yet
    const timer = setTimeout(() => { if (!closing.current) persist().catch(e => toast.error(`Draft not saved: ${e.message}`)); }, 700);
    return () => clearTimeout(timer);
  }, [state, ready]);

  const steps = flowSteps(state.kind), index = Math.max(0, steps.indexOf(state.stepKey));
  /** The reel's length and clip plan, shown before anything is made. Defaults to the original's length. */
  const reel = (() => {
    const shots = sourceShots(analysis); if (!shots.length) return null;
    const source = sourceReelSeconds(analysis, shots), seconds = reelTargetSeconds(source, state.changes.seconds); if (seconds === null) return null;
    const plan = planReelSegments(shots, seconds, state.changes.detail ?? 'shots'), original = source === null ? null : Math.round(source);
    return { seconds, original, matches: seconds === reelTargetSeconds(source), planned: reelPlanSeconds(plan), clips: plan.length, pictures: plan.reduce((n, p) => n + (p.part === 0 ? 2 : 1), 0), credits: plan.reduce((n, p) => n + clipVideoCredits({ seconds: p.duration, hasEndFrame: true }), 0) };
  })();
  const flushEngines = async () => { const tasks: Promise<unknown>[] = []; window.dispatchEvent(new CustomEvent('creation-save', { detail: { tasks } })); await Promise.all(tasks); };

  /** One project per Create run, linked to the source analysis; made when the owner leaves "Make it yours". */
  const ensureProject = async (s: FlowState): Promise<FlowState> => {
    if (!s.analysisId && !s.idea) throw new Error('Paste a link or pick an idea first.');
    const key = JSON.stringify([confirmedHook(s.hook), s.changes]);
    if (s.projectId && s.preparedKey === key) return s;
    const instructions = flowInstructions(s);
    // An idea with no source post: nothing to copy, so the project starts from the idea's own words.
    const ideaOnly = !s.analysisId ? s.idea : undefined;
    // The idea's caption, call to action and hashtags are saved once as the Publish cards (still editable there).
    const seedPublish = async (projectId: string) => { if (s.idea && !s.projectId) await wrapupFn({ data: { id: projectId, wrapup: ideaWrapup(s.idea) } }).catch(() => toast.warning('Your idea’s caption and hashtags could not be pre-filled on the Publish step. They are still in your notes.')); };
    if (s.kind !== 'reel') {
      const hook = confirmedHook(s.hook);
      const prefs = ideaOnly
        ? { angle: instructions, angleConcept: ideaOnly.description, hook, textOverlay: hook, cta: ideaOnly.cta, captionOpener: ideaOnly.captionOpener, selectedFormats: [s.kind], selectedPlatforms: ['instagram'], confirmedHook: hook, researchReportId: ideaOnly.reportId }
        : { intent: 'A2', cloneMethod: 'A2', angle: instructions, selectedPlatforms: ['instagram'], confirmedHook: hook, slideWords: s.changes.text, newSlideWords: s.changes.text === 'rewrite' ? s.changes.textNote.trim().slice(0, 600) : '', ...(s.idea ? { cta: s.idea.cta, captionOpener: s.idea.captionOpener, researchReportId: s.idea.reportId } : {}) };
      const projectId = s.projectId ?? (await createFn({ data: { analysisId: s.analysisId, format: s.kind, title: String(title(s)), userPreferences: prefs, ...(ideaOnly ? { cloneMode: 'inspired' as const } : {}) } })).project.id;
      if (s.projectId) await updateFn({ data: { id: projectId, patch: { user_preferences: prefs } } });
      else if (ideaOnly) await updateFn({ data: { id: projectId, patch: { project_data: { ...ideaProjectData({ ...ideaOnly, hook }, s.kind), wrapup: ideaWrapup(ideaOnly) } } } });
      if (!ideaOnly) await seedPublish(projectId);
      return { ...s, projectId, preparedKey: key };
    }
    const projectId = s.projectId ?? (await filmFn({ data: { title: String(title(s)), ...(s.analysisId ? { analysisId: s.analysisId } : {}) } })).id;
    await seedPublish(projectId);
    if (ideaOnly) {
      // No source shots to copy: the scenes are written from the idea on the next step.
      const old = s.production ?? {}, speechMode = speechModeFor(s.changes);
      await qc.invalidateQueries({ queryKey: ['inspiration-studio'] });
      return { ...s, projectId, preparedKey: key, production: { ...old, noShots: true, remixInstructions: instructions, prepared: true, speechMode, assembly: old['assembly'] ?? { addVoice: s.changes.sound === 'voiceover', addMusic: s.changes.sound === 'music' } } };
    }
    const direction = { ...faithfulDirection(analysis), edits: remakeEdits(s.changes) };
    const speechMode = speechModeFor(s.changes);
    let noShots = false;
    const shots = sourceShots(analysis), seconds = reelTargetSeconds(sourceReelSeconds(analysis, shots), s.changes.seconds), detail = s.changes.detail ?? 'shots';
    if (shots.length && s.analysisId) await captureFrames(s.analysisId, reelFrameTimes(planReelSegments(shots, seconds, detail))).catch(() => toast.warning('We could not read frames from the original video, so your pictures will be drawn from its description instead.'));
    try { await prepareFn({ data: { projectId, direction, instructions, referenceIds: [], speechMode, replace: !!s.preparedKey, detail, ...(seconds ? { seconds } : {}) } }); }
    catch (e) { if (/No source shots/i.test((e as Error).message)) noShots = true; else throw e; }
    // When the confirmed hook turns on one instant, that shot gets a key-moment still (free; the owner can switch it off per shot).
    if (!noShots) await keyMomentFn({ data: { projectId, hook: confirmedHook(s.hook) } }).catch(() => {});
    await qc.invalidateQueries({ queryKey: ['inspiration-studio'] });
    const old = s.production ?? {};
    return { ...s, projectId, preparedKey: key, production: { ...old, noShots, remixDirectionId: direction.id, remixDirection: direction, remixInstructions: instructions, prepared: true, speechMode, assembly: old['assembly'] ?? { addVoice: s.changes.sound === 'voiceover', addMusic: s.changes.sound === 'music' } } };
  };

  const go = async (key: StepKey) => {
    setBusy(true);
    try {
      let next = current.current;
      const target = flowSteps(next.kind).indexOf(key);
      if (target >= 3 && hookConfirmed(next.hook)) next = await ensureProject(next);
      next = { ...next, stepKey: key };
      const blocker = stepBlocker(next, key);
      if (blocker) throw new Error(blocker);
      await flushEngines();
      setState(next); await persist(next); window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  const close = async () => {
    closing.current = true; setBusy(true);
    try { await flushEngines(); if (current.current.analysisId || current.current.idea || current.current.url.trim()) await persist(); toast.success('Saved. Pick it up any time from Library.'); await navigate({ to: '/library' }); }
    catch (e) { closing.current = false; toast.error((e as Error).message); } finally { setBusy(false); }
  };

  if (!ready) return <div className="flex justify-center py-20"><Loader2 className="size-6 animate-spin"/></div>;
  const nextKey = steps[index + 1], nextBlocker = nextKey ? stepBlocker({ ...state, projectId: state.projectId ?? (index === 2 ? 'pending' : undefined) }, nextKey) : '';
  const production = state.production ?? {};
  const setProduction = (p: Record<string, unknown>) => patch({ production: p });
  const studio = (props: { stage: 'make' | 'deliver'; focus?: 'stills' | 'animate'; section?: 'sound' | 'review' }) => state.projectId ? <Suspense fallback={<p className="flex items-center gap-2 py-10"><Loader2 className="size-4 animate-spin"/>Loading your project…</p>}>
    {state.kind === 'reel' ? <InspirationStudio projectId={state.projectId} wizardStage={props.stage} makeFocus={props.focus} deliverySection={props.section} speechMode={speechModeFor(state.changes)} wizardDraft={production} onWizardDraft={setProduction} onContinue={props.focus === 'stills' ? () => go('animate') : props.focus === 'animate' ? () => go('sound') : undefined} onBackToMake={() => go('animate')} onPrepareScenes={() => go('yours')}/>
      : state.kind === 'image' ? <ImageStudio embeddedProjectId={state.projectId} wizardStage={props.stage}/> : <CarouselStudio embeddedProjectId={state.projectId} wizardStage={props.stage}/>}
  </Suspense> : null;
  const beats = analysis ? beatCards(analysis) : [];
  const useSource = (analysisId: string) => { const next: FlowState = { ...current.current, analysisId, projectId: undefined, preparedKey: undefined, production: {}, hook: { proposed: '', correction: '' } }; setState(next); return next; };

  const ideaOnly = !state.analysisId && !!state.idea;
  const hookCard = (
            <ReviewCard title="Did we get the hook right?" icon={Sparkles}>
              <div id="hook-confirmation" className="space-y-5">
                <figure className="hook-quote"><figcaption className="beat-label">{ideaOnly ? 'The hook this idea is built on' : 'The twist we think makes this work'}</figcaption><blockquote className="mt-2 break-words text-xl font-bold leading-snug sm:text-2xl">{state.hook.proposed ? `“${state.hook.proposed}”` : hookWriting ? 'Reading the breakdown…' : 'We could not put the hook into one sentence. Tell us what it is below.'}</blockquote></figure>
                <div className="flex flex-wrap items-center gap-3">
                  <p className="w-full font-semibold sm:mr-1 sm:w-auto">Is that right?</p>
                  <button type="button" className="hook-answer" aria-pressed={state.hook.answer === 'yes'} disabled={!state.hook.proposed} onClick={() => patch({ hook: { ...state.hook, answer: 'yes' } })}><Check className="size-4"/>Yes</button>
                  <button type="button" className="hook-answer" aria-pressed={state.hook.answer === 'no'} onClick={() => patch({ hook: { ...state.hook, answer: 'no' } })}>No — it’s actually…</button>
                </div>
                {state.hook.answer === 'no' && <label className="block font-medium">What actually makes it work?<Textarea aria-label="The real hook" className="mt-2 min-h-24 text-base" placeholder="e.g. She tries to kick the bottles but misses and kicks the table, then celebrates anyway" value={state.hook.correction} onChange={e => patch({ hook: { ...state.hook, correction: e.target.value.slice(0, 300) } })}/></label>}
                <p role="status" className={`flex items-center gap-2 text-sm ${hookConfirmed(state.hook) ? 'font-semibold text-status-success' : 'text-review-muted'}`}>{hookConfirmed(state.hook) && <Check className="size-4"/>}{hookConfirmed(state.hook) ? 'Confirmed. We’ll build everything around this.' : 'Answer this to continue. It is used in every step that follows.'}</p>
              </div>
            </ReviewCard>
  );

  return <div className="review-screen creation-wizard create-flow min-h-full">
    <div className="wizard-container mx-auto max-w-6xl px-4 py-6 text-base sm:px-8">
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><p className="mb-1 text-sm font-medium text-review-muted">Create · Step {index + 1} of {steps.length}</p><h1 className="break-words text-3xl font-bold sm:text-[40px] sm:leading-tight">{stepLabel(state.kind, state.stepKey)}</h1></div>
        <div className="flex shrink-0 items-center gap-3">{saved && <span role="status" className="hidden whitespace-nowrap text-sm text-review-muted lg:inline">{saved}</span>}<Button variant="outline" aria-label="Save and close" disabled={busy} onClick={close}><Save className="size-4"/><span className="hidden sm:inline">Save and close</span></Button></div>
      </div>

      <nav aria-label="Progress" className="review-card wizard-progress mb-6">
        <div className="wizard-progress-track" role="progressbar" aria-label="Create progress" aria-valuemin={1} aria-valuemax={steps.length} aria-valuenow={index + 1}><div className="wizard-progress-fill" style={{ width: `${Math.round(((index + 1) / steps.length) * 100)}%` }}/></div>
        <p className="wizard-progress-note xl:hidden"><span><strong>{Math.round(((index + 1) / steps.length) * 100)}%</strong> done</span>{nextKey && <span className="min-w-0 truncate">Next: {stepLabel(state.kind, nextKey)}</span>}</p>
        <ol aria-label="Create steps" className="mt-4 hidden gap-2 xl:grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>{steps.map((key, i) => {
          const done = i < index, cur = i === index, open = i <= index || !stepBlocker(state, key);
          return <li key={key} aria-current={cur ? 'step' : undefined}><button type="button" disabled={busy || !open || cur} onClick={() => go(key)} className="flex w-full flex-col items-start gap-2 text-left disabled:cursor-default">
            <span className={`grid size-9 place-items-center rounded-full text-sm font-bold ${cur ? 'bg-gradient-to-br from-accent-primary to-accent-secondary text-primary-foreground shadow-lg' : done ? 'bg-status-success/15 text-status-success' : 'bg-muted text-muted-foreground'}`}>{done ? <Check className="size-4"/> : i + 1}</span>
            <span className={`text-sm leading-snug ${cur ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>{stepLabel(state.kind, key)}</span></button></li>;
        })}</ol>
      </nav>

      {state.stepKey !== 'start' && <p className="mb-5 max-w-3xl text-base leading-relaxed text-review-muted">{HELP[state.stepKey]}</p>}

      <section className="min-h-64 space-y-6">
        {(state.stepKey === 'breakdown' || state.stepKey === 'yours') && (state.analysisId || state.idea) && <ReviewCard title="What are you making?" icon={Wand2}>
          <div role="radiogroup" aria-label="What are you making?" className="grid grid-cols-3 gap-2 sm:gap-4">{KINDS.map(k => <Button key={k.id} type="button" role="radio" aria-checked={state.kind === k.id} variant="outline" disabled={!!state.projectId} className={`wizard-choice !min-h-28 !gap-2 !p-3 sm:!min-h-44 sm:!gap-4 sm:!p-6 ${state.kind === k.id ? 'wizard-selected' : ''}`} onClick={() => patch({ kind: k.id, kindPicked: true })}><span className="flex w-full items-center justify-between"><k.Icon className="size-6 shrink-0 text-review-accent"/>{analysis && suggestedKind(analysis) === k.id && state.kind !== k.id && <span className="hidden text-xs font-semibold text-review-muted sm:inline">Same as the original</span>}{state.kind === k.id && <Check className="size-4 shrink-0 text-review-accent sm:size-5"/>}</span><span className="text-sm font-bold sm:text-xl">{k.label}</span><span className="hidden text-sm font-normal leading-relaxed text-review-muted sm:block">{k.note}</span></Button>)}</div>
          {state.projectId && <p className="mt-4 text-sm text-review-muted">The format is set for this project. Start a new one from Create to make something else.</p>}
        </ReviewCard>}
        {state.stepKey === 'start' && <>
          {state.idea && !state.analysisId && <div role="status" className="review-card flex flex-wrap items-center gap-3 !p-5"><Lightbulb className="size-5 shrink-0 text-review-accent"/><p className="min-w-0 flex-1 break-words"><span className="font-semibold">Idea selected:</span> {state.idea.title || state.idea.hook}. Press Next to continue, or paste a post link below to model it on a real post.</p><Button variant="outline" aria-label="Remove this idea" disabled={!!state.projectId} onClick={() => patch({ idea: undefined, title: '', hook: { proposed: '', correction: '' }, changes: { ...state.changes, note: '' } })}><X className="size-4"/>Remove</Button></div>}
          <ReviewCard title="Paste an Instagram or Facebook link" icon={Link2}>
            {!state.analysisId || analyzing
              ? <AppPage key={autoUrl} embedded autoStart={!!autoUrl} initialUrl={autoUrl || state.url} sourceAnalysisId={analyzing ? state.analysisId : undefined} onUrlChange={url => patch({ url })}
                  onAnalysisFailed={() => { setAnalyzing(false); setAutoUrl(''); patch({ analysisId: undefined }); }}
                  onAnalysisStarted={async analysisId => { setAnalyzing(true); await persist(useSource(analysisId)); }}
                  onAnalysisReady={analysisId => { setAnalyzing(false); setAutoUrl(''); qc.invalidateQueries({ queryKey: ['writing-source', analysisId] }); const next = { ...useSource(analysisId), stepKey: 'breakdown' as StepKey }; setState(next); persist(next).catch(e => toast.error(e.message)); window.scrollTo({ top: 0, behavior: 'instant' }); }}/>
              : <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 break-all text-review-muted"><Check className="mr-2 inline size-5 text-status-success"/>Post selected{analysis?.instagramUrl ? `: ${analysis.instagramUrl}` : '.'}</p><Button variant="outline" disabled={!!state.projectId} onClick={() => { setAutoUrl(''); patch({ url: '', analysisId: undefined, hook: { proposed: '', correction: '' } }); }}>Use a different link</Button></div>}
            {!state.analysisId && !analyzing && <div className="mt-5 border-t border-border pt-5">
              <div className="flex flex-wrap gap-3"><Button variant="outline" aria-expanded={ideas} onClick={() => setIdeas(v => !v)}><Search className="size-4"/>Find ideas</Button>
                {sources.length > 0 && <select aria-label="Pick a post you already analyzed" className="min-h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm" value="" onChange={e => { if (e.target.value) { const next = { ...useSource(e.target.value), stepKey: 'breakdown' as StepKey }; setState(next); } }}><option value="">Or pick a post you already analyzed · free</option>{sources.map((s, i) => <option key={s.id} value={s.id}>{s.source_account || `Saved post ${i + 1}`} — {s.instagram_url}</option>)}</select>}</div>
              {ideas && <IdeaPicker onPick={(url, kind) => { patch({ url, kind, kindPicked: true }); setAutoUrl(url); setIdeas(false); }} onPickIdea={idea => { const next = { ...ideaFlow(idea), kindPicked: true }; setIdeas(false); setState(next); persist(next).catch(e => toast.error(e.message)); window.scrollTo({ top: 0, behavior: 'instant' }); }}/>}
            </div>}
          </ReviewCard>
        </>}

        {state.stepKey === 'breakdown' && !state.analysisId && state.idea && <ReviewCard title="Your idea from Research" icon={Lightbulb}><IdeaSummary idea={state.idea}/></ReviewCard>}
        {state.stepKey === 'breakdown' && <>
          {!state.analysisId && state.idea ? hookCard : !analysis ? <p className="flex items-center gap-2 py-10"><Loader2 className="size-4 animate-spin"/>Loading the breakdown…</p> : <>
            {beats.length === 0 && <ReviewCard title="No shot-by-shot list was saved for this post" icon={Film}><p className="text-review-muted">Open the full analysis below to see everything we found.</p></ReviewCard>}
            {beats.length > 0 && <div className="flex items-center justify-between gap-3"><h2 className="text-xl font-bold">{beats[0]?.range.startsWith('Slide') ? 'Slide by slide' : 'Shot by shot'}</h2><span className="beat-count">{beats.length} {beats[0]?.range.startsWith('Slide') ? (beats.length === 1 ? 'slide' : 'slides') : (beats.length === 1 ? 'shot' : 'shots')}</span></div>}
            <ol aria-label="Beats in time order" className="grid gap-4 lg:grid-cols-2">{beats.map((b, i) => <li key={i} className="review-card beat-card">
              <div className="flex items-center gap-3"><span className="beat-number">{i + 1}</span><span className="beat-time">{b.range}</span>{b.cut && !/^(none|n\/a)$/i.test(b.cut) && <span className="beat-cut">{b.cut}</span>}</div>
              <p className="mt-4 break-words text-lg font-bold leading-snug">{b.happens || 'No description saved'}</p>
              {b.text.length > 0 && <div className="mt-4"><p className="beat-label"><Type className="size-3.5"/>On-screen text</p><ul className="mt-2 flex flex-wrap gap-2">{b.text.map((t, n) => <li key={n} className="beat-quote">“{t}”</li>)}</ul></div>}
              <dl className="beat-facts">{([['Spoken words', b.spoken, Mic], ['Audio / music', b.audio, Music], ['People', b.look.split(' · ').filter(v => !/^(none|unclear|unknown|n\/a)( visible)?$/i.test(v.trim())).join(' · '), User], ['Setting', b.setting, MapPin], ['Camera', b.camera, Camera]] as const).filter(r => r[1] && !/^(none|unclear|unknown|n\/a)$/i.test(r[1].trim())).map(([k, v, Icon]) => <div key={k} className="beat-fact"><span className="beat-fact-icon"><Icon className="size-4"/></span><div className="min-w-0"><dt className="beat-label">{k}</dt><dd className="mt-0.5 break-words text-[15px] leading-relaxed">{v}</dd></div></div>)}</dl>
            </li>)}</ol>
            <details className="review-card group !p-5" onToggle={e => setFullOpen((e.target as HTMLDetailsElement).open)}><summary className="flex cursor-pointer list-none items-center gap-4 [&::-webkit-details-marker]:hidden"><span className="beat-fact-icon !size-11 !rounded-xl"><ScanSearch className="size-5"/></span><span className="min-w-0 flex-1"><span className="block text-lg font-bold">See the full analysis</span><span className="mt-0.5 block text-sm text-review-muted">Scores, numbers and everything else we found.</span></span><ChevronDown className="size-5 shrink-0 text-review-muted transition-transform group-open:rotate-180"/></summary>{fullOpen && state.analysisId && <div className="mt-5 border-t border-review-border pt-5"><AppPage key={state.analysisId} embedded sourceAnalysisId={state.analysisId}/></div>}</details>
            {hookCard}
          </>}
        </>}

        {state.stepKey === 'yours' && (state.analysisId || state.idea) && <>
          {state.idea && <ReviewCard title="From your research idea" icon={Lightbulb}><IdeaSummary idea={state.idea}/><p className="mt-4 text-sm text-review-muted">These words are in your notes below and will already be filled in on the Publish step.</p></ReviewCard>}
          {!state.analysisId ? <ReviewCard title="Your notes" icon={Wand2}><div className="space-y-5">
            {state.kind === 'reel' && <Group title="Sound"><Chips label="Sound" value={state.changes.sound} options={[{ id: 'music', label: 'New music' }, { id: 'voiceover', label: 'Voiceover' }, { id: 'none', label: 'None' }]} onChange={sound => change({ sound })}/></Group>}
            <Group title="What to make"><Textarea aria-label="Notes for this idea" className="min-h-48 text-base" placeholder="Describe what to make, in your own words." value={state.changes.note} onChange={e => change({ note: e.target.value.slice(0, 1200) })}/></Group>
          </div></ReviewCard> : <ReviewCard title={KIND_QUESTIONS[state.kind].title} icon={Wand2}><div className="space-y-5">
            <PersonChoice analysisId={state.analysisId} changes={state.changes} onChange={change}/>
            {KIND_QUESTIONS[state.kind].outfit && <Group title="Outfit"><Chips label="Outfit" value={state.changes.outfit} options={[{ id: 'keep', label: 'Keep' }, { id: 'color', label: 'Change color' }, { id: 'style', label: 'Change style' }]} onChange={outfit => change({ outfit })}/>{state.changes.outfit !== 'keep' && <Input aria-label="Describe the outfit change" placeholder={state.changes.outfit === 'color' ? 'e.g. the same set in deep red' : 'e.g. a tailored cream suit'} value={state.changes.outfitNote} onChange={e => change({ outfitNote: e.target.value })}/>}</Group>}
            <Group title={KIND_QUESTIONS[state.kind].setting}><Chips label={KIND_QUESTIONS[state.kind].setting} value={state.changes.setting} options={[{ id: 'keep', label: 'Keep' }, { id: 'change', label: 'Change' }]} onChange={setting => change({ setting })}/>{state.changes.setting === 'change' && <Input aria-label="Describe the new setting" placeholder={state.kind === 'carousel' ? 'e.g. clean cream background with bold black type' : 'e.g. a rooftop at sunset'} value={state.changes.settingNote} onChange={e => change({ settingNote: e.target.value })}/>}</Group>
            <Group title={KIND_QUESTIONS[state.kind].text}><Chips label={KIND_QUESTIONS[state.kind].text} value={state.changes.text} options={[{ id: 'keep', label: 'Keep words' }, { id: 'rewrite', label: 'Rewrite' }]} onChange={text => change({ text })}/>{state.changes.text === 'rewrite' && <Input aria-label="New on-screen words" placeholder="The new words to show" value={state.changes.textNote} onChange={e => change({ textNote: e.target.value })}/>}</Group>
            {state.kind === 'reel' && <Group title="Sound"><Chips label="Sound" value={state.changes.sound} options={[{ id: 'music', label: 'Keep style with new music' }, { id: 'voiceover', label: 'Voiceover' }, { id: 'none', label: 'None' }]} onChange={sound => change({ sound })}/></Group>}
            {state.kind === 'reel' && reel && <>
              <Group title="Length"><div className="flex flex-wrap items-baseline justify-between gap-2"><p className="text-2xl font-bold tabular-nums">{reel.seconds} seconds</p><p className="text-sm text-review-muted">{reel.original === null ? 'Up to one minute' : reel.matches ? 'Same length as the original' : `The original is ${reel.original} seconds`}</p></div>
                <Slider aria-label="Reel length in seconds" className="py-3" min={REEL_MIN_SECONDS} max={REEL_MAX_SECONDS} step={2} value={[reel.seconds]} onValueChange={v => change({ seconds: v[0] ?? 0 })}/>
                {!reel.matches && reel.original !== null && <Button variant="outline" size="sm" className="self-start" onClick={() => change({ seconds: 0 })}>Match the original</Button>}</Group>
              <Group title="How closely to copy it"><Chips label="How closely to copy it" value={state.changes.detail ?? 'shots'} options={[{ id: 'shots', label: 'Shot by shot' }, { id: 'frames', label: 'Frame by frame' }]} onChange={detail => change({ detail })}/>
                <p className="text-sm text-review-muted">{(state.changes.detail ?? 'shots') === 'frames' ? 'A new pair of pictures about every 4 seconds, each copied from that exact moment of the original. Closest match, more pictures to approve.' : 'One clip for each stretch of the original, up to 10 seconds each. Fewer pictures to approve.'}</p>
                <p className="text-sm font-medium">Your reel: {reel.planned} seconds in {reel.clips} clip{reel.clips === 1 ? '' : 's'} · {reel.pictures} pictures to approve · about {reel.credits} video credits to animate.</p></Group>
            </>}
            <Group title="Anything else?"><Textarea aria-label="Anything else to change" className="min-h-24 text-base" placeholder="Optional. Say it in your own words." value={state.changes.note} onChange={e => change({ note: e.target.value.slice(0, 1200) })}/></Group>
          </div></ReviewCard>}
          <div role="status" aria-live="polite" className="review-card !p-5"><p className="text-xs font-semibold uppercase tracking-wide text-review-muted">Your plan</p><p className="mt-2 break-words text-lg font-semibold leading-snug">{changeSummary(state.changes, state.kind, ideaOnly)}</p>{confirmedHook(state.hook) && <p className="mt-2 break-words text-sm text-review-muted">Built around: “{confirmedHook(state.hook)}”</p>}{state.projectId && <p className="mt-3 text-sm text-status-warning">Changing these choices rebuilds your shot list. Pictures you already made stay in your history.</p>}</div>
          <p className="text-sm text-review-muted">Next sets up your project. That part is free; pictures and video show their price before they run.</p>
        </>}

        {state.stepKey === 'stills' && <>{production['noShots'] === true && <Suspense fallback={null}><InspirationStudio projectId={state.projectId} wizardStage="words" speechMode={speechModeFor(state.changes)} wizardBrief={flowInstructions(state).slice(0, 600)} wizardDraft={production} onWizardDraft={setProduction}/></Suspense>}{studio({ stage: 'make', focus: 'stills' })}</>}
        {state.stepKey === 'animate' && studio({ stage: 'make', focus: 'animate' })}
        {state.stepKey === 'sound' && studio({ stage: 'deliver', section: 'sound' })}
        {state.stepKey === 'generate' && studio({ stage: 'make' })}
        {state.stepKey === 'review' && (state.kind === 'reel' ? studio({ stage: 'deliver', section: 'review' }) : studio({ stage: 'deliver' }))}
        {state.stepKey === 'publish' && state.projectId && (state.kind === 'reel' ? <FilmPublishScreen projectId={state.projectId} draftId={id} returnBase="/create" onSaveDraft={close}/> : <ReviewAndPublish wizard projectId={state.projectId}/>)}
      </section>

      <footer className="review-card wizard-footer sticky bottom-3 z-30 mt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {nextBlocker && <p className="wizard-nav-hint">{nextBlocker}</p>}
        <Button variant="outline" size="lg" className="wizard-nav" disabled={index === 0 || busy} onClick={() => go(steps[index - 1] as StepKey)}><ChevronLeft className="size-4"/>Back</Button>
        {nextKey ? <Button size="lg" className="wizard-nav" disabled={busy || !!nextBlocker} onClick={() => go(nextKey)}>{busy ? <Loader2 className="size-4 animate-spin"/> : null}{state.stepKey === 'breakdown' ? `Customize ${state.kind === 'image' ? 'image' : state.kind}` : 'Next'}<ChevronRight className="size-4"/></Button>
          : <Button size="lg" className="wizard-nav" disabled={busy} onClick={close}><Check className="size-4"/>Done</Button>}
      </footer>
    </div>
  </div>;
}
