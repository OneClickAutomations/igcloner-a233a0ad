import { friendlyVideoError } from '@/lib/friendly-errors';
import { PromptMagic } from './PromptMagic';
import { saveFilmShotReview } from '@/lib/film-review.functions';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { queryOptions, useQueryClient, useSuspenseQuery } from '@tanstack/react-query';
import { Film, Plus, Download, Check, ImagePlus, Play, Trash2, Save, Pencil, Loader2, AlertTriangle, Lock, Mic, ArrowLeft, RefreshCw } from 'lucide-react';
import { GenerationProgress } from './GenerationProgress';
import { ACTIVE_ANIMATION_STATUSES, animationProgress } from '@/lib/animation-progress';
import { ContentComparison } from './ContentComparison';
import { startJob, finishJob, slideTo, type JobItem } from '@/lib/generation-jobs';
import { readPending, savePending, clearPending } from '@/lib/pending-stills';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './ui/dialog';
import { Switch } from './ui/switch';
import { Checkbox } from './ui/checkbox';
import { ReviewCard } from './ReviewPostPrimitives';
import { AssemblyDelivery } from './AssemblyDelivery';
import { StudioCostWorksheet } from './StudioCostWorksheet';
import { supabase } from '@/integrations/supabase/client';
import { VIDEO_BALANCE_KEY,STUDIO_PRICING,videoBalanceQuote } from '@/lib/studio-pricing';
import { VideoPackAvailability } from './VideoPackAvailability';
import { CREDIT_BALANCE_KEY } from '@/lib/credits';
import { clipVideoCredits, type VideoModelChoice, type VideoResolution } from '@/lib/video-models';
import { STUDIO_MODELS, type SceneDraft, type ObjectCheck, priceFromWorkspaceCost, makeStage, sceneShowsPerson } from '@/lib/inspiration';
import { getInspirationStudio, createInspirationProject, saveInspirationScene, manageInspirationReference, approveInspirationStill, inspirationQuote, animateInspirationScene, queueInspirationAnimation, recoverInspirationClips, finishInspirationStill, writeInspirationStoryboard, splitInspirationScene, mergeInspirationScene, approveInspirationEndStill, setSceneNoPerson } from '@/lib/inspiration.functions';
import { stillFramesToMake, stillLabels, startApproved, endApproved, shotStillsApproved } from '@/lib/still-pairs';
import { saveCreationDraft } from '@/lib/creation-drafts.functions';
import { checkStillLook, setLookCorrection } from '@/lib/keyframes.functions';
import { EMPTY_CREATION } from '@/lib/creation-draft';

export const inspirationQuery = (projectId?: string) => queryOptions({ queryKey: ['inspiration-studio', projectId], queryFn: () => getInspirationStudio({ data: { projectId } }) });
type StudioData = Awaited<ReturnType<typeof getInspirationStudio>>;
type Scene = StudioData['scenes'][number];
const blank: SceneDraft = { environment: 'The same setting as the source shot', action: 'The new person performs the same action as the source shot', endState: 'The action finishes in the same final position as the source', camera: 'Static full shot at eye level', audio: 'Natural room ambience', duration: 8, objects: [{ name: 'person', state: 'in the starting position of the action' }] };
const LEGACY_FIXTURE = /pours water|open bottle|into the cup/i;
const kinds = [{ id: 'character_face', label: 'Face anchor' }, { id: 'character_body', label: 'Full body' }, { id: 'character_back', label: 'Back view' }, { id: 'product', label: 'Product' }, { id: 'logo', label: 'Logo' }, { id: 'setting', label: 'Setting' }] as const;

const More = ({ on, children }: { on: boolean; children: ReactNode }) => on ? <details className="rounded-lg border border-border p-3"><summary className="cursor-pointer text-sm font-semibold">More options</summary><div className="mt-3 space-y-4">{children}</div></details> : <>{children}</>;

export function InspirationStudio({ onContinue, makeFocus, deliverySection, projectId, wizardStage, wizardBrief = '', wizardDraft, onWizardDraft, speechMode, initialDelivery, onBackToMake, onPrepareScenes }: { onContinue?: (() => void) | undefined; makeFocus?: 'stills'|'animate'; deliverySection?: 'sound'|'review'; onPrepareScenes?: () => void; onBackToMake?: () => void; projectId?: string; wizardStage?: 'words'|'make'|'deliver'; wizardBrief?: string; wizardDraft?: Record<string, unknown>; onWizardDraft?: (draft: Record<string, unknown>) => void; speechMode?: 'voiceover'|'silent'; initialDelivery?: boolean }) {
  const { data } = useSuspenseQuery(inspirationQuery(projectId));
  const navigate = useNavigate(); const qc = useQueryClient();
  const saveCreation=useServerFn(saveCreationDraft);
  const saveRevision=useServerFn(saveFilmShotReview);
  const [regenerationPrompt,setRegenerationPrompt]=useState('');
  const lookCheck=useServerFn(checkStillLook), correct=useServerFn(setLookCorrection);
  const reviewAction=async(publish:boolean)=>{
    if(!data.selected)return;
    const tasks:Promise<unknown>[]=[];window.dispatchEvent(new CustomEvent('creation-save',{detail:{tasks}}));await Promise.all(tasks);
    const id=crypto.randomUUID();
    await saveCreation({data:{id,step:5,title:data.selected.title,state:{...EMPTY_CREATION,format:'film',title:data.selected.title,projectId:data.selected.id,analysisId:data.selected.analysis_id??undefined,production:{publishPlaceholder:publish}},completed:false}});
    toast.success('Video draft saved.');await navigate(publish?{to:'/app',search:{draftId:id}}:{to:'/projects'});
  };
  const create = useServerFn(createInspirationProject), save = useServerFn(saveInspirationScene), refs = useServerFn(manageInspirationReference), approve = useServerFn(approveInspirationStill), quote = useServerFn(inspirationQuote), animate = useServerFn(animateInspirationScene), queueAll = useServerFn(queueInspirationAnimation), recover = useServerFn(recoverInspirationClips), finish = useServerFn(finishInspirationStill), write = useServerFn(writeInspirationStoryboard);
  const [tab, setTab] = useState<'storyboard'|'references'|'observations'|'delivery'>(initialDelivery?'delivery':'storyboard');
  const [newProject, setNewProject] = useState(false), [title, setTitle] = useState(''), [analysisId, setAnalysisId] = useState('');
  const [editing, setEditing] = useState<Scene | 'new' | null>(null), [draft, setDraft] = useState<SceneDraft>(() => { const d = wizardDraft?.sceneDraft as SceneDraft | undefined; return d && !LEGACY_FIXTURE.test(`${d.action} ${d.environment}`) ? d : blank; });
  const [busy, setBusy] = useState(false), [checks, setChecks] = useState<Record<string,ObjectCheck[]>>((wizardDraft?.checks as Record<string,ObjectCheck[]>)??{});
  const [model, setModel] = useState<VideoModelChoice>((wizardDraft?.videoModel as VideoModelChoice)??'auto');
  const [resolution, setResolution] = useState<VideoResolution>(wizardDraft?.videoResolution==='1080p'?'1080p':'720p');
  const [audio, setAudio] = useState(wizardDraft?.videoAudio===true);
  const [animationQueue, setAnimationQueue] = useState<string[]>([]);
  const [animationError, setAnimationError] = useState('');
  // The waiting list is saved with the video, so it survives leaving the page; the local list only covers the moment before it is saved.
  const savedQueue = ((data.selected as any)?.animation_queue ?? {}) as { items?: { sceneId: string }[]; error?: string | null };
  const queuedIds = [...new Set([...(savedQueue.items ?? []).map(i => i.sceneId), ...animationQueue])];
  const progress = animationProgress(data.scenes, data.attempts, queuedIds);
  const sceneCredits = (x: { duration: number }) => clipVideoCredits({ seconds: x.duration, requested: model, hasEndFrame: Boolean((x as any).end_still_path), realPerson: Boolean((x as any).realPerson), resolution });
  const splitScene = useServerFn(splitInspirationScene), mergeScene = useServerFn(mergeInspirationScene), approveEnd = useServerFn(approveInspirationEndStill), noPersonFn = useServerFn(setSceneNoPerson);
  const [confirmation, setConfirmation] = useState<{ scene: Scene; operation: 'still'|'animate'; frame?: 'first'|'last'; pair?: boolean; q: Awaited<ReturnType<typeof inspirationQuote>> } | null>(null);
  useEffect(()=>{setRegenerationPrompt('');},[confirmation?.scene.id,confirmation?.operation,confirmation?.frame]);
  const exactLikeness = data.exactLikeness;
  const [partial, setPartial] = useState<Record<string,{ url: string; final: boolean }>>({});
  const [makePart, setMakePart] = useState<'stills'|'animate'>((wizardDraft?.makePart as 'stills'|'animate') ?? 'stills');
  useEffect(() => { if (wizardStage) setTab(wizardStage==='deliver'?'delivery':'storyboard'); }, [wizardStage]);
  useEffect(() => {
    if (!onWizardDraft) return;
    const clipsReady = data.attempts.filter(a => a.operation === 'animate' && a.status === 'completed').length;
    const next = { ...wizardDraft, sceneDraft: draft, makePart, videoModel: model, videoResolution: resolution, videoAudio: audio, checks, clipsReady, stillsApproved: data.scenes.filter(x => shotStillsApproved(x)).length };
    if (JSON.stringify(next)!==JSON.stringify(wizardDraft)) onWizardDraft(next);
  }, [draft, makePart, model, resolution, audio, checks, data.attempts]);
  const refresh = async () => { await qc.invalidateQueries({ queryKey: ['inspiration-studio'] }); await qc.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY }); await qc.invalidateQueries({queryKey:VIDEO_BALANCE_KEY}); };
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); } catch(e) { toast.error((e as Error).message); } finally { try { await refresh(); } finally { setBusy(false); } } };
  useEffect(() => {
    if (!progress.active) return;
    let checking = false;
    const check = async () => { if (checking) return; checking = true; try { await recover(); await refresh(); } catch { await refresh(); } finally { checking = false; } };
    const timer = setInterval(check, 8000);
    const visible = () => { if (!document.hidden) void check(); };
    window.addEventListener('focus', visible); document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(timer); window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible); };
  }, [progress.active, recover]);
  const edit = (s?: Scene) => { setEditing(s ?? 'new'); setDraft(s ? { ...(s.scene_input as unknown as SceneDraft), stillPrompt: s.still_prompt, motionPrompt: s.motion_prompt } : blank); };
  const upload = async (file: File, kind: (typeof kinds)[number]['id']) => {
    if (file.size > 10 * 1024 * 1024) throw new Error('Maximum reference size is 10MB.');
    const base64 = await new Promise<string>((resolve,reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result).split(',')[1]); r.onerror = reject; r.readAsDataURL(file); });
    await refs({ data: { action: 'upload', kind, filename: file.name, mime: file.type as 'image/png'|'image/jpeg'|'image/webp', base64 } });
  };
  const makeStill = async (scene: Scene, q: Awaited<ReturnType<typeof inspirationQuote>>, frame: 'first'|'last', requestKey = crypto.randomUUID(), note?: string) => {
      const { data: session } = await supabase.auth.getSession();
      if (!session.session) throw new Error('Sign in required.');
      const { streamImage } = await import('@/lib/inspiration-stream');
      let image = '';
      savePending(pid, { requestKey, sceneId: scene.id, label: `Scene ${scene.scene_order+1}`, startedAt: Date.now() });
      try {
        await streamImage('/api/public/inspiration-still', { sceneId: scene.id, requestKey, revision: q.revision, confirmedCredits: q.customerCredits, frame, ...(note ? { note } : {}) }, (url, final) => { if (frame !== 'last') setPartial(p => ({ ...p, [scene.id]: { url, final } })); if (final) image = url.split(',')[1]; }, undefined, { Authorization: `Bearer ${session.session.access_token}` });
        const done = await finish({ data: { requestKey, base64: image } });
        if (done?.outfitFallback) toast.info(`The image service declined the source outfit, so this still uses ${done.outfitUsed || 'fitted athletic wear in the same colours'}.`);
        if (frame !== 'last') lookCheck({ data: { sceneId: scene.id } }).then(r => { if (r.drifts.length) toast.warning(r.drifts[0]); return refresh(); }).catch(() => {});
        clearPending(pid, requestKey);
      } catch(e) {
        // Leaving or refreshing the page aborts the stream; the server keeps collecting the still, so don't fail it.
        if (leaving.current) throw e;
        clearPending(pid, requestKey);
        await finish({ data: { requestKey, error: (e as Error).message } }).catch(() => {}); throw e;
      }
  };
  const [batch, setBatch] = useState<{ kind: 'stills'|'animate'; items: JobItem[]; startedAt: number; status: 'running'|'error'|'done'; error?: string; refunded?: boolean } | null>(null);
  const pid = data.selected?.id ?? projectId ?? '';
  const leaving = useRef(false);
  useEffect(() => { const h = () => { leaving.current = true; }; window.addEventListener('pagehide', h); window.addEventListener('beforeunload', h); return () => { window.removeEventListener('pagehide', h); window.removeEventListener('beforeunload', h); }; }, []);
  /** Re-attach the ring to stills that were being drawn before a refresh, and collect them when the server saves them. */
  useEffect(() => {
    const pending = readPending(pid); if (!pending.length || batch) return;
    const statusOf = (k: string) => data.attempts.find(a => (a as any).request_key === k)?.status;
    const items: JobItem[] = pending.map(p => ({ label: p.label, state: statusOf(p.requestKey) === 'completed' ? 'done' : statusOf(p.requestKey) === 'failed' ? 'failed' : 'running' }));
    setBatch({ kind: 'stills', items, startedAt: Math.min(...pending.map(p => p.startedAt)), status: 'running' });
  }, [projectId]);
  useEffect(() => {
    const pending = readPending(pid); if (!pending.length) return;
    const statusOf = (k: string) => data.attempts.find(a => (a as any).request_key === k)?.status;
    const items: JobItem[] = pending.map(p => { const st = statusOf(p.requestKey); return { label: p.label, state: st === 'completed' ? 'done' : st === 'failed' ? 'failed' : 'running' }; });
    const settled = items.every(i => i.state !== 'running');
    if (!settled) { const t = setTimeout(() => { refresh(); }, 4000); setBatch(b => b && { ...b, items }); return () => clearTimeout(t); }
    pending.forEach(p => clearPending(pid, p.requestKey));
    const failed = items.some(i => i.state === 'failed');
    setBatch(b => b && { ...b, items, status: failed ? 'error' : 'done', error: failed ? 'A still could not be finished while you were away.' : undefined, refunded: failed });
    finishJob(`stills-${pid}`, !failed, { resultSelector: '#make-scenes', error: 'A still could not be finished while you were away.', refunded: true });
    if (!failed) setTimeout(() => setBatch(null), 2500);
  }, [data.attempts, projectId]);
  /** One click, cost shown on the button: draw every missing still in order, each with its own quote and refund-on-failure. */
  // A shot that already has a finished clip does not need an end still drawn after the fact.
  const hasClip = (id: string) => data.attempts.some(a => a.scene_id === id && a.operation === 'animate' && a.status === 'completed');
  const framesToMake = (s: Scene) => stillFramesToMake(s).filter(f => f === 'first' || !hasClip(s.id));
  // The guided flow keeps approval to one tap per shot: the owner looking at the picture is the check.
  const simple = wizardStage==='make';
  const canApprove = (s: Scene) => Boolean((s.still_path && !startApproved(s)) || ((s as any).end_still_path && !endApproved(s)));
  const approveShot = async (s: Scene) => {
    if (s.still_path && !startApproved(s)) await approve({ data: { sceneId: s.id, checks: (s.action_objects as unknown as SceneDraft['objects']).slice(0, 12).map(o => ({ name: o.name, state: o.state, present: true, reason: 'Owner approved the picture' })) } });
    if ((s as any).end_still_path && !endApproved(s)) await approveEnd({ data: { sceneId: s.id } });
  };
  const createStills = async () => {
    const todo = data.scenes.flatMap(s => framesToMake(s).map(frame => ({ s, frame }))); if (!todo.length) return;
    const name = (t: typeof todo[number]) => `Scene ${t.s.scene_order+1} ${stillLabels(t.s)[t.frame === 'first' ? 'start' : 'end'].toLowerCase()}`;
    const jobId = `stills-${projectId}`; const items: JobItem[] = todo.map(t => ({ label: name(t), state: 'waiting' }));
    // Remembered so a batch cut short by leaving the page continues when the owner comes back.
    try { localStorage.setItem(`stills-batch-${pid}`, '1'); } catch { /* private mode */ }
    setBatch({ kind: 'stills', items, startedAt: Date.now(), status: 'running' });
    startJob({ id: jobId, kind: 'stills', title: 'Your stills', href: window.location.pathname + window.location.search, expectedSeconds: 40 * todo.length, doneLabel: todo.length > 1 ? 'Your stills are ready' : 'Your still is ready' });
    setBusy(true);
    for (let k = 0; k < todo.length; k++) {
      const t = todo[k] as typeof todo[number];
      items[k] = { ...items[k], state: 'running' } as JobItem; setBatch(b => b && { ...b, items: [...items] });
      // Each picture gets a fresh quote: drawing the start still changes the shot, and the end still is drawn from it.
      try { const q = await quote({ data: { sceneId: t.s.id, model, operation: 'still' } }); if (!q.available) throw new Error(q.reason ?? 'This still cannot be priced right now.'); await makeStill(t.s, q, t.frame); items[k] = { ...items[k], state: 'done' } as JobItem; await refresh(); }
      catch (e) { items[k] = { ...items[k], state: 'failed' } as JobItem; setBatch(b => b && { ...b, items: [...items], status: 'error', error: (e as Error).message, refunded: true }); finishJob(jobId, false, { error: (e as Error).message, refunded: true }); if (!leaving.current) localStorage.removeItem(`stills-batch-${pid}`); setBusy(false); await refresh(); return; }
      setBatch(b => b && { ...b, items: [...items] });
    }
    localStorage.removeItem(`stills-batch-${pid}`);
    setBusy(false); setBatch(b => b && { ...b, status: 'done' }); finishJob(jobId, true, { resultSelector: '#make-scenes' }); setTimeout(() => setBatch(null), 2500);
  };
  const resumedStills = useRef(false);
  useEffect(() => {
    if (resumedStills.current || !pid || batch || busy || wizardStage !== 'make') return;
    if (localStorage.getItem(`stills-batch-${pid}`) !== '1' || readPending(pid).length) return;
    resumedStills.current = true;
    if (data.scenes.some(s => framesToMake(s).length)) { toast.info('Continuing your pictures where they stopped.'); void createStills(); }
    else localStorage.removeItem(`stills-batch-${pid}`);
  }, [pid, batch, busy, data.scenes]);
  /** One click, total shown on the button: every approved scene without a clip joins the saved queue and the server runs them in order. */
  const animateApproved = async () => {
    const todo = data.scenes.filter(s => shotStillsApproved(s) && !queuedIds.includes(s.id) && !data.attempts.some(a => a.scene_id === s.id && a.scene_revision === s.revision && a.operation === 'animate' && ['completed',...ACTIVE_ANIMATION_STATUSES].includes(a.status)));
    if (!todo.length) return;
    setAnimationQueue(todo.map(s => s.id)); setAnimationError(''); setTimeout(() => slideTo('#animation-progress'), 80);
    startJob({ id: `animate-${projectId}`, kind: 'animate', title: 'Your video clips', href: window.location.pathname + window.location.search, expectedSeconds: 180 * todo.length, doneLabel: 'Your video clips are ready', long: true });
    await run(async () => {
      try {
        const items: { sceneId: string; revision: number; confirmedCredits: number }[] = [];
        for (const s of todo) {
          const q = await quote({ data: { sceneId: s.id, model, operation: 'animate', resolution, audio } });
          if (!q.available) { if (!items.length) throw new Error(q.reason ?? 'Animation cannot be priced right now.'); break; }
          items.push({ sceneId: s.id, revision: q.revision, confirmedCredits: q.customerCredits ?? 0 });
        }
        await queueAll({ data: { projectId: pid, model, resolution, audio, items } });
        if (items.length < todo.length) setAnimationError(`${items.length} of ${todo.length} scenes were queued; the rest need more video credits.`);
        await refresh();
      } catch (e) { setAnimationError((e as Error).message); throw e; }
      finally { setAnimationQueue([]); }
    });
  };
  const confirm = async () => {
    if (!confirmation || confirmation.q.customerCredits === null) return;
    const c = confirmation; setConfirmation(null); const requestKey = crypto.randomUUID();
    await run(async () => {
      if (c.operation === 'animate') {
        setAnimationQueue([c.scene.id]); setAnimationError(''); setTimeout(() => slideTo('#animation-progress'), 80);
        startJob({ id: `animate-${projectId}`, kind: 'animate', title: 'Your video clips', href: window.location.pathname + window.location.search, expectedSeconds: 120, doneLabel: 'Your video clips are ready', long: true });
        try { const r = await animate({ data: { sceneId: c.scene.id, model, resolution, audio, requestKey, revision: c.q.revision, confirmedCredits: c.q.customerCredits ?? 0 } }); if (r.queued) toast.info(`Scene ${c.scene.scene_order+1} joined the queue. It starts when the current clip finishes.`); }
        catch(e) { setAnimationError((e as Error).message); throw e; }
        finally { await refresh(); setAnimationQueue([]); }
        return;
      }
      let stillQuote=c.q;
      const endOnly=c.frame==='last', note=regenerationPrompt.trim();
      if(note&&!endOnly){
        await saveRevision({data:{sceneId:c.scene.id,instruction:regenerationPrompt.trim()}});
        stillQuote=await quote({data:{sceneId:c.scene.id,model,operation:'still'}});
        if(stillQuote.customerCredits!==c.q.customerCredits)throw new Error('The price changed. Open regeneration again to review the updated quote; nothing was charged.');
      }
      const jobId = `still-${c.scene.id}`; const label = `Scene ${c.scene.scene_order+1}${c.pair?' start + end':endOnly?` ${stillLabels(c.scene).end.toLowerCase()}`:''}`;
      setBatch({ kind: 'stills', items: [{ label, state: 'running' }], startedAt: Date.now(), status: 'running' });
      startJob({ id: jobId, kind: 'stills', title: 'Your still', href: window.location.pathname + window.location.search, expectedSeconds: 40, doneLabel: 'Your still is ready' });
      try {
        await makeStill(c.scene, stillQuote, c.frame ?? 'first', requestKey, endOnly&&note?note:undefined);
        // The end still is redrawn from the new start still so the person, outfit and setting keep matching.
        if (c.pair) { await refresh(); const again = await quote({ data: { sceneId: c.scene.id, model, operation: 'still' } }); if (!again.available) throw new Error(again.reason ?? 'The end still cannot be priced right now.'); await makeStill(c.scene, again, 'last'); }
      }
      catch (e) { setBatch(b => b && { ...b, items: [{ label, state: 'failed' }], status: 'error', error: (e as Error).message, refunded: true }); finishJob(jobId, false, { error: (e as Error).message, refunded: true }); throw e; }
      setBatch(b => b && { ...b, items: [{ label, state: 'done' }], status: 'done' }); finishJob(jobId, true, { resultSelector: '#make-scenes' }); setTimeout(() => setBatch(null), 2500);
    });
  };
  const downloadClips = async () => {
    const files: Record<string, Uint8Array> = {};
    for (const s of data.scenes) {
      const a = data.attempts.find(a => a.scene_id === s.id && a.operation === 'animate' && a.status === 'completed' && a.preview);
      if (a?.preview) { const res = await fetch(a.preview); if (!res.ok) throw new Error('Clip download failed.'); files[`scene-${String(s.scene_order+1).padStart(2,'0')}.mp4`] = new Uint8Array(await res.arrayBuffer()); }
    }
    const { zipSync } = await import('fflate'); const bytes = zipSync(files, { level: 0 });
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/zip' })); const link = document.createElement('a'); link.href = url; link.download = 'inspiration-clips.zip'; link.click(); URL.revokeObjectURL(url);
  };
  const completed = data.attempts.filter(a => a.operation === 'animate' && a.status === 'completed');
  // Tell the wizard how many finished clips exist so Next can't skip to an empty review.
  // Announce animation completion (also after a refresh, since the job is remembered).
  const liveAnim = progress.active;
  useEffect(() => { if (!liveAnim && progress.total > 0 && progress.done === progress.total) finishJob(`animate-${projectId}`, true, { resultSelector: '#make-scenes' }); }, [liveAnim, progress.done, progress.total]);
  return <div className={wizardStage ? "wizard-production space-y-6" : "mx-auto max-w-7xl px-4 py-8 sm:px-8"}>
    {(progress.active || progress.done > 0) && <section id="animation-progress" aria-label="Video animation progress" className="scroll-mt-20 space-y-2"><GenerationProgress inline exact status={progress.done === progress.total && !progress.active ? 'done' : 'running'} stage={progress.stage} percent={progress.percent} startedAt={progress.startedAt} expectedSeconds={120} items={progress.items} note={`${progress.done} of ${progress.total} clips ready · Progress advances as clips finish. ${progress.uncertain ? 'Submission needs attention; no automatic paid retry.' : queuedIds.length ? 'Scenes run one at a time and keep going if you leave this page.' : progress.active ? 'Submitted clips keep running after you leave.' : progress.done < progress.total ? 'Use Animate to continue the remaining scenes.' : ''}`}/><Button size="sm" variant="outline" disabled={busy} onClick={() => run(async () => { await recover(); })}><RefreshCw className="size-4"/>Check status</Button>{progress.total>0&&progress.done===progress.total&&!progress.active&&makeFocus==='animate'&&onContinue&&<div className="make-step" data-state="current"><span className="make-step-num"><Check className="size-4"/></span><div className="min-w-0 flex-1"><p className="text-lg font-bold">All {progress.total} clips are ready</p><p className="text-sm">They are separate clips until you join them. Add sound if you want it, then put them together into one video.</p><div className="mt-3"><Button size="lg" onClick={onContinue}><Film className="size-5"/>Next: sound, then join my video</Button></div></div></div>}</section>}
    {(animationError || savedQueue.error) && <p role="alert" className="text-sm text-destructive">{animationError || savedQueue.error} Finished clips stay saved. Use Animate to continue the remaining scenes.</p>}
    {!wizardStage && <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
      <div><div className="mb-2 flex items-center gap-2 text-sm text-muted-foreground"><Film className="size-4"/> Production / Structure-only inspiration</div><h1 className="text-3xl font-bold">Video Inspiration Studio</h1><p className="mt-2 text-sm text-muted-foreground">We match the look and the moves. The face is new unless it’s you or you have permission.</p></div>
      <Button onClick={() => navigate({to:'/app',search:{format:'film'}})}><Plus className="size-4"/> New video</Button>
    </div>}
    {!wizardStage && <div className="flex flex-wrap items-center justify-between gap-4 py-5">
      <select aria-label="Film" className="max-w-full rounded-md border border-input bg-background p-2 text-sm" value={data.selected?.id ?? ''} onChange={e => navigate({ to: '/studio/inspiration', search: { projectId: e.target.value } })}><option value="" disabled>Select a video</option>{data.projects.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select>
      <span className="text-sm font-semibold">{data.videoBalance} video credits · separate balance</span><span className="text-sm text-muted-foreground">9:16 · {resolution} · {data.scenes.length} scenes · {completed.length} clips</span>
    </div>}
    {!wizardStage && <div className="mb-6 flex flex-wrap gap-1 border-b border-border">{(['storyboard','references','observations','delivery'] as const).map(t => <Button key={t} variant={tab === t ? 'secondary' : 'ghost'} className="mb-2 capitalize" onClick={() => setTab(t)}>{t}</Button>)}</div>}
    {wizardStage==='words' && <div className="mb-6 flex flex-wrap gap-2"><Button variant={tab==='storyboard'?'secondary':'outline'} onClick={()=>setTab('storyboard')}>Scene words</Button><Button variant={tab==='references'?'secondary':'outline'} onClick={()=>setTab('references')}>Your reference photos</Button></div>}
    {wizardStage==='make' && (()=>{
      const n=data.scenes.length, stills=data.scenes.filter(x=>x.still_path).length, approved=data.scenes.filter(x=>shotStillsApproved(x)).length, missing=data.scenes.reduce((t,x)=>t+framesToMake(x).length,0), allMissing=stills===0;
      const perStill=data.stillWorkspaceQuote===null?null:priceFromWorkspaceCost(data.stillWorkspaceQuote,data.usdPerWorkspaceCredit);
      const toAnimate=data.scenes.filter(x=>shotStillsApproved(x)&&!queuedIds.includes(x.id)&&!data.attempts.some(t=>t.scene_id===x.id&&t.scene_revision===x.revision&&t.operation==='animate'&&['completed',...ACTIVE_ANIMATION_STATUSES].includes(t.status)));
      const animCost=toAnimate.reduce((t,x)=>t+sceneCredits(x),0);
      const cur=missing>0&&stills>0&&approved===0?1:makeStage(n,stills,approved,completed.length);
      if(cur===0)return <div role="status" className="review-card space-y-4"><h2 className="text-xl font-bold">Prepare your scenes first</h2><p className="text-review-muted">No scenes have been saved yet. Go back to Step 4 and choose “Use this direction in my storyboard · 0 credits”. Then return here to create and approve your stills.</p>{onPrepareScenes&&<Button size="lg" onClick={onPrepareScenes}><ArrowLeft className="size-5"/>Prepare scenes · 0 credits</Button>}</div>;
      if(makeFocus==='stills'){
        const waiting=data.scenes.filter(canApprove), running=busy||(!!batch&&batch.status==='running'), price=perStill!==null?` · ${perStill*missing} credit${perStill*missing===1?'':'s'}`:'';
        const view=missing>0
          ? {state:'current',title:allMissing?'Create your pictures':`${missing} picture${missing>1?'s':''} still to make`,body:'We draw a start and an end picture for every shot, matched to the original. You check them before anything is animated.',action:<Button size="lg" disabled={running} onClick={createStills}><ImagePlus className="size-5"/>{allMissing?'Create my pictures':`Create ${missing} more`}{price}</Button>}
          : waiting.length
          ? {state:'current',title:'Check your pictures',body:'Tap “Looks good” on each shot, or approve them all at once. Not happy with one? Tap Redo and say what to change.',action:<Button size="lg" disabled={running} onClick={()=>run(async()=>{for(const x of waiting)await approveShot(x);toast.success('All pictures approved.');})}><Check className="size-5"/>Approve all {waiting.length} shot{waiting.length>1?'s':''} · free</Button>}
          : {state:'done',title:'All pictures approved',body:'Next, turn them into moving video. You see the price before anything runs.',action:onContinue?<Button size="lg" onClick={onContinue}><Play className="size-5"/>Continue to Animate</Button>:null};
        return <div role="status" className="make-step" data-state={view.state}><span className="make-step-num">{view.state==='done'?<Check className="size-4"/>:<ImagePlus className="size-4"/>}</span><div className="min-w-0 flex-1"><p className="text-lg font-bold">{view.title}</p><p className="text-sm">{view.body}</p>{view.action&&<div className="mt-3">{view.action}</div>}</div></div>;
      }
      const steps=[
        {n:1,title:'Create stills',body:missing?`${allMissing?'Draw the start and end picture for each shot':`Draw the ${missing} picture${missing>1?'s':''} still missing`}. The end picture is made from the start picture, so they match.`:'Every shot has its start and end still.',lock:'',action:missing>0&&<Button size="lg" disabled={busy||!!batch&&batch.status==='running'} onClick={createStills}><ImagePlus className="size-5"/>Create {missing} still{missing>1?'s':''}{allMissing?' (start + end)':''}{perStill!==null?` · ${perStill*missing} credit${perStill*missing===1?'':'s'}`:' · priced at the next step'}</Button>},
        {n:2,title:'Approve stills',body:'Approve the start and the end picture of each shot on the cards below. A shot can only be animated once both are approved.',lock:'Unlocks after your first still is made',action:cur===2&&<Button size="lg" onClick={()=>slideTo('#make-scenes')}><Check className="size-5"/>Go to my stills</Button>},
        {n:3,title:'Animate',body:approved?`Turn ${toAnimate.length||approved} approved still${(toAnimate.length||approved)>1?'s':''} into moving clips.`:'',lock:'Unlocks after you approve both stills of at least one shot',action:approved>0&&toAnimate.length>0&&<Button size="lg" disabled={busy||data.videoBalance===0} onClick={animateApproved}><Play className="size-5"/>{makeFocus==='animate'?`This will use ${animCost} video credits · `:''}Animate {toAnimate.length} scene{toAnimate.length>1?'s':''} · {animCost} video credits</Button>},
        {n:4,title:'Add voice & music (optional)',body:'Press Next to add a voiceover or music and put your video together.',lock:'Unlocks after your first clip is finished',action:null},
      ];
      return <ol className="grid gap-3" aria-label="Make your video in four steps">{steps.filter(st=>!makeFocus||st.n===3).map(st=>{const state=st.n===1&&missing>0?'current':st.n<cur||(st.n===1&&missing===0)?'done':st.n===cur?'current':st.n===4&&cur>=4?'current':st.n>cur?'locked':'done';return <li key={st.n} className="make-step" data-state={state} aria-current={state==='current'?'step':undefined}>
        <span className="make-step-num">{state==='done'?<Check className="size-4"/>:state==='locked'?<Lock className="size-4"/>:st.n}</span>
        <div className="min-w-0 flex-1"><p className="text-lg font-bold">{st.title}{state==='done'&&<span className="ml-2 text-sm font-medium text-status-success">Done</span>}</p>
        <p className="text-sm">{state==='locked'?st.lock:st.body}</p>
        {state!=='locked'&&st.action&&<div className="mt-3">{st.action}</div>}</div></li>;})}</ol>;
    })()}
    {wizardStage==='make' && batch && <GenerationProgress status={batch.status} stage={batch.status==='error'?'':(()=>{const k=batch.items.findIndex(i=>i.state==='running');return k<0?'Finishing…':batch.items.length>1?`Drawing scene ${k+1} of ${batch.items.length}…`:`Drawing ${batch.items[0].label.toLowerCase()}…`;})()} startedAt={batch.startedAt} expectedSeconds={40*batch.items.length} items={batch.items} error={batch.error} refunded={batch.refunded} onRetry={batch.items.length>1||data.scenes.some(x=>!x.preview)?()=>{setBatch(null);createStills();}:()=>setBatch(null)}/>}
    {data.videoBalance===0&&<div role="status" className="mb-5 flex flex-wrap items-center gap-4 border-b border-border pb-5"><div><p className="font-semibold">You need video credits to animate scenes, narrate and render.</p><p className="text-sm text-muted-foreground">Storyboards and stills use plan credits and still work. Everything you make stays saved; nothing is charged.</p></div><VideoPackAvailability/></div>}
    {data.selected?.pause_reason && <p role="alert" className="mb-5 text-destructive">Paused: {data.selected.pause_reason}</p>}
    {!data.selected && tab !== 'references' ? <div className="py-16 text-center"><Film className="mx-auto mb-5 size-12 text-muted-foreground"/><h2 className="text-xl font-semibold">Your first video</h2><Button className="mt-5" onClick={() => navigate({to:'/app',search:{format:'film'}})}><Plus className="size-4"/> Create video</Button></div> : null}
    {tab === 'storyboard' && data.selected && <>
      {wizardStage!=='words' && data.scenes.some(s=>s.preview) && <ContentComparison analysisId={data.sourceAnalysis?.id} sourceUrl={data.sourceAnalysis?.instagram_url} generated={data.scenes.flatMap<{url:string;type:'image'|'video'}>(s=>{const clip=data.attempts.find(a=>a.scene_id===s.id&&a.operation==='animate'&&a.status==='completed'&&a.preview);return clip?.preview?[{url:clip.preview,type:'video'}]:s.preview?[{url:s.preview,type:'image'}]:[];})}/>}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">{wizardStage ? 'Your scenes' : data.selected.title}</h2>{!wizardStage && <p className="text-xs text-muted-foreground">{data.sourceAnalysis ? <>Inspired by <a className="underline" href={data.sourceAnalysis.instagram_url} target="_blank" rel="noreferrer">{data.sourceAnalysis.source_account ?? data.sourceAnalysis.instagram_url}</a></> : 'No source post recorded'}</p>}</div><div className="flex min-w-0 max-w-full flex-wrap gap-2">{makeFocus!=='stills' && (!wizardStage || (wizardStage==='make' && data.scenes.some(x=>x.approved_at))) && <select aria-label="Animation model" value={model} onChange={e => setModel(e.target.value as typeof model)} className="w-full min-w-0 max-w-full rounded-md border border-input bg-background p-2 text-sm sm:w-auto">{STUDIO_MODELS.map(m => <option key={m.id} value={m.id}>{m.label} — {m.note}</option>)}</select>}{makeFocus!=='stills' && (!wizardStage || (wizardStage==='make' && data.scenes.some(x=>x.approved_at))) && <><select aria-label="Video quality" value={resolution} onChange={e => setResolution(e.target.value as VideoResolution)} className="rounded-md border border-input bg-background p-2 text-sm"><option value="720p">720p</option><option value="1080p">1080p · costs more</option></select><label className="flex max-w-full flex-wrap items-center gap-2 text-sm"><Checkbox aria-label="Add AI sound to clips" checked={audio} onCheckedChange={v => setAudio(v === true)}/>Add AI sound <span className="text-muted-foreground">(clips are silent by default)</span></label></>}{data.sourceAnalysis && !data.scenes.length && (!wizardStage || wizardStage==='words') && <Button disabled={busy} onClick={() => run(async () => { const r = await write({ data: { projectId: data.selected?.id ?? '', brief: wizardBrief, speechMode } }); toast.success(`${r.scenes} scenes written · ${r.charged} plan credits. Edit any field before generating stills.`); })}>{busy ? <Loader2 className="size-4 animate-spin"/> : <Pencil className="size-4"/>} Write storyboard with AI · {data.storyboardPlanCredits} plan credits</Button>}{(!wizardStage || wizardStage==='words') && <Button variant="outline" onClick={() => edit()}><Plus className="size-4"/> Add scene</Button>}</div></div>
      {!wizardStage && (()=>{const seconds=data.scenes.reduce((n,s)=>n+s.duration,0);if(!seconds)return null;const v=videoBalanceQuote(data.scenes.reduce((n,s)=>n+sceneCredits(s),0)+Math.ceil(seconds/60*STUDIO_PRICING.renderUsdPerMinute/STUDIO_PRICING.video.unitCostUsd),data.videoBalance,seconds);return <div className="mb-5 space-y-2 text-sm"><p className="font-semibold">{STUDIO_PRICING.video.approved?'Approved':'Proposed'} clip + render budget: {v.equivalent}</p><p>{v.afterwards}</p><p className="text-muted-foreground">Plan credits separately: stills priced per still · AI storyboard {data.storyboardPlanCredits} · manual storyboard 0 · cached analysis import 0 (new analysis 3). Generated voiceover cost unset and excluded. No total is final.</p></div>;})()}
      <div id="make-scenes" className={`grid items-start gap-5 ${wizardStage==='make' ? 'lg:grid-cols-2' : 'md:grid-cols-2 xl:grid-cols-3'}`}>{data.scenes.map(s => {
        const objects = s.action_objects as unknown as SceneDraft['objects']; const checked = checks[s.id] ?? s.object_checks as unknown as ObjectCheck[];
        const clip = data.attempts.find(a => a.scene_id === s.id && a.operation === 'animate'); const image = partial[s.id]?.url ?? s.preview;
        const labels = stillLabels(s), part = Boolean((s.scene_input as any)?.segment), shared = (s.scene_input as any)?.startsFromPreviousEnd === true, keyFirst = (s.scene_input as any)?.keyMomentEnd === true, canMake = !wizardStage || wizardStage==='make' || wizardStage==='deliver';
        const perStill = data.stillWorkspaceQuote===null?null:priceFromWorkspaceCost(data.stillWorkspaceQuote,data.usdPerWorkspaceCredit), cost = (count: number) => perStill===null?'view price':`${perStill*count} credit${perStill*count===1?'':'s'}`;
        const slot = (which: 'start'|'end') => { const start = which==='start', src = start ? image : (s as any).endPreview as string|null, ok = start ? startApproved(s) : endApproved(s), label = labels[which];
          return <figure className="min-w-0 space-y-2">
            <figcaption className="flex items-center justify-between gap-2 text-sm font-semibold"><span>{label}</span><span className={`whitespace-nowrap ${ok?'text-status-success':'text-muted-foreground'}`}>{ok?'Approved':src?'To approve':'Not made'}</span></figcaption>
            <div className="aspect-[9/16] w-full overflow-hidden rounded-lg bg-muted">{src ? <img src={src} alt={`Scene ${s.scene_order+1} ${label.toLowerCase()} still`} className={`h-full w-full object-contain ${start && partial[s.id] && !partial[s.id]?.final ? 'blur-2xl' : ''}`}/> : <div className="flex h-full items-center justify-center"><ImagePlus className="size-8 text-muted-foreground"/></div>}</div>
            {canMake && !simple && <div className="flex flex-col gap-2">
              {src && !ok && <Button size="sm" disabled={busy} aria-label={`Approve scene ${s.scene_order+1} ${label.toLowerCase()} still`} onClick={() => run(() => start ? approve({ data: { sceneId: s.id, checks: checked.map(c => ({ ...c, present: c.present === true })) } }) : approveEnd({ data: { sceneId: s.id } }))}><Check className="size-3"/> Approve</Button>}
              {start ? (shared ? <p className="text-xs text-muted-foreground">{part ? 'Same picture as the end of the shot before. Redo it there.' : 'Same picture as the key moment of the shot before. Redo it there.'}</p>
                : <Button size="sm" variant="outline" className="h-auto whitespace-normal py-1.5" disabled={busy} aria-label={`${src?'Redo':'Make'} scene ${s.scene_order+1} start and end stills`} onClick={() => run(async () => setConfirmation({ scene: s, operation: 'still', pair: true, q: await quote({ data: { sceneId: s.id, model, operation: 'still' } }) }))}>{src?'Redo':'Make'} start + end · {cost(2)}</Button>)
                : s.still_path ? <Button size="sm" variant="outline" className="h-auto whitespace-normal py-1.5" disabled={busy} aria-label={`${src?'Redo':'Make'} scene ${s.scene_order+1} ${label.toLowerCase()} still`} onClick={() => run(async () => setConfirmation({ scene: s, operation: 'still', frame: 'last', q: await quote({ data: { sceneId: s.id, model, operation: 'still' } }) }))}>{src?'Redo':'Make'} {label.toLowerCase()} · {cost(1)}</Button> : null}
            </div>}
          </figure>; };
        return <article key={s.id} className={wizardStage ? "review-card wizard-scene" : "overflow-hidden rounded-lg border border-border bg-card"}>
          <div className="flex items-center justify-between border-b border-border px-4 py-3"><h3 className="flex items-center gap-2 text-xl font-bold"><Film className="size-5 text-review-accent"/>{simple?'Shot':'Scene'} {s.scene_order+1}</h3><span className="text-xs text-muted-foreground">{s.duration}s{simple?'':` · ${s.status.replaceAll('_',' ')}`}</span></div>
          {wizardStage!=='words' && makeFocus!=='stills' && clip?.status === 'completed' && clip.preview && <div className="mx-auto aspect-[9/16] w-full max-w-64 bg-muted"><video controls playsInline src={clip.preview} className="h-full w-full object-contain"/></div>}
          {wizardStage!=='words' && <div className="grid grid-cols-2 gap-3 px-4 pt-4" role="group" aria-label={`Scene ${s.scene_order+1} start and end stills`}>{slot('start')}{slot('end')}</div>}
          {simple && (()=>{const has=Boolean(s.preview||(s as any).endPreview), redo=()=>run(async()=>setConfirmation({scene:s,operation:'still',...(shared?{frame:'last' as const}:{pair:true}),q:await quote({data:{sceneId:s.id,model,operation:'still'}})}));
            return <div className="flex flex-wrap items-center gap-3 px-4 pt-4">
              {shotStillsApproved(s)?<p className="flex min-h-11 items-center gap-1.5 font-semibold text-status-success"><Check className="size-5"/>Approved</p>:canApprove(s)?<Button size="lg" className="flex-1" disabled={busy} aria-label={`Approve shot ${s.scene_order+1} pictures`} onClick={()=>run(()=>approveShot(s))}><Check className="size-5"/>Looks good</Button>:null}
              <Button size="lg" variant="outline" className={shotStillsApproved(s)?'ml-auto':''} disabled={busy} aria-label={`${has?'Redo':'Make'} shot ${s.scene_order+1} pictures`} onClick={redo}>{has?'Redo':'Make pictures'} · {cost(shared?1:2)}</Button>
            </div>;})()}
          <div className="space-y-4 p-4">{wizardStage!=='words' && !simple && <div><p className="mb-2 text-xs font-semibold uppercase text-muted-foreground">This still contains</p>{objects.map(o => {
            const value = checked.some(c => c.name === o.name && c.state === o.state && c.present);
            return <label key={o.name} className="mb-2 flex items-start gap-2 text-sm"><Checkbox disabled={!s.preview || Boolean(s.approved_at)} checked={value} onCheckedChange={v => setChecks(old => ({ ...old, [s.id]: [...checked.filter(c => c.name !== o.name), { ...o, present: v === true, reason: 'User visually confirmed the approved still' }] }))}/><span>{o.name} {value ? '✓' : '— not verified'}<small className="block text-muted-foreground">{o.state}</small></span></label>;
          })}</div>}
          {wizardStage!=='words' && !simple && objects.some(o => !checked.some(c => c.name === o.name && c.state === o.state && c.present)) && <p className="flex gap-2 text-xs text-status-warning"><AlertTriangle className="size-4 shrink-0"/> Action objects must be visible in their stated initial states.</p>}
          <More on={simple}><details open={wizardStage==='words'}><summary className="cursor-pointer text-sm font-medium">Scene words</summary>{(s.scene_input as unknown as SceneDraft)?.voiceover&&<p className="mt-3 text-sm"><strong>Spoken line: </strong>{(s.scene_input as unknown as SceneDraft).voiceover}</p>}<p className="mt-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">{s.still_prompt}</p><p className="mt-3 whitespace-pre-wrap break-words text-xs">{s.motion_prompt}</p></details>
          <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => edit(s)}><Pencil className="size-3"/> Edit</Button>{(keyFirst || (s.duration>=6 && !shared && !part)) && (!wizardStage || wizardStage==='make') && <label className="flex w-full items-center gap-2 text-sm"><Checkbox aria-label={`Key moment still in scene ${s.scene_order+1}`} checked={keyFirst} disabled={busy} onCheckedChange={v => run(async () => { if (v === true) { const r = await splitScene({ data: { sceneId: s.id } }); toast.success(`Key moment added: this shot is now two clips (${r.seconds[0]}s + ${r.seconds[1]}s) joined in your video.`); } else { await mergeScene({ data: { sceneId: s.id } }); toast.success('Key moment removed: back to one clip from start to end.'); } })}/>Key moment still<span className="text-muted-foreground">({keyFirst ? 'start → key moment → end, joined as one shot' : 'adds a picture of the exact instant in the middle'})</span></label>}
          {shared && (!wizardStage || wizardStage==='make') && <p className="w-full text-sm text-muted-foreground">{part ? 'Continues the shot before: it starts on that shot’s last picture, so the two join as one.' : 'Second half of the shot before: it starts on the key moment.'}</p>}
          {wizardStage==='make' && <label className="flex items-center gap-2 text-sm"><Checkbox aria-label={`No person in scene ${s.scene_order+1}`} checked={!sceneShowsPerson(s.scene_input)} disabled={busy} onCheckedChange={v=>run(()=>noPersonFn({data:{sceneId:s.id,noPerson:v===true}}))}/>No person in this shot<span className="text-muted-foreground">({sceneShowsPerson(s.scene_input)?'person detected':'long takes can use the long-shot model'})</span></label>}</div></More><div className="flex flex-wrap gap-2">{shotStillsApproved(s) && makeFocus!=='stills' && (!wizardStage || wizardStage==='make') && <Button size="sm" variant={wizardStage?'outline':'default'} disabled={busy} onClick={() => run(async () => setConfirmation({ scene: s, operation: 'animate', q: await quote({ data: { sceneId: s.id, model, operation: 'animate', resolution, audio } }) }))}><Play className="size-3"/> Quote animation{wizardStage ? ` · ${sceneCredits(s)} video credits` : ''}</Button>}</div>
          {(()=>{const lc=(s as any).look_check;if(!lc?.checked||!lc.drifts?.length||lc.stillPath!==s.still_path||(!wizardStage||wizardStage==='make')===false)return null;return <div role="status" className="rounded-md border border-status-warning/40 bg-status-warning/10 p-3 text-sm"><p className="flex gap-2 font-semibold"><AlertTriangle className="size-4 shrink-0 text-status-warning"/>Look check: this frame differs from the written brief</p><ul className="mt-1 list-disc pl-6 text-xs">{lc.drifts.map((d:string)=><li key={d}>{d}</li>)}</ul><Button size="sm" variant="outline" className="mt-2" disabled={busy} onClick={()=>run(async()=>{await correct({data:{sceneId:s.id,correction:`${lc.drifts.join(' ')} Fix this: follow the requested skin depth, undertone, build, hair and outfit colour exactly.`}});setConfirmation({scene:s,operation:'still',pair:!shared,q:await quote({data:{sceneId:s.id,model,operation:'still'}})});})}><ImagePlus className="size-3"/>Redo with correction · {cost(shared?1:2)}</Button><p className="mt-1 text-xs text-muted-foreground">You can still approve this still as it is.</p></div>;})()}
          {clip?.failure_reason && <p className="break-words text-xs text-destructive">{friendlyVideoError(clip.failure_reason)}</p>}</div>
        </article>;
      })}</div>
    </>}
    {tab === 'references' && <><h2 className="mb-5 text-xl font-semibold">Reference library</h2><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{kinds.map(k => <section key={k.id} className="border-t border-border py-4"><h3 className="mb-3 font-semibold">{k.label}</h3>{data.references.filter(r => r.kind === k.id).map(r => <div key={r.id} className="mb-4"><img src={r.preview ?? ''} alt={r.filename} className="mb-2 aspect-square w-32 rounded-md object-contain bg-muted"/><div className="flex items-center gap-3"><Switch aria-label={`Use ${r.filename}`} checked={r.enabled} onCheckedChange={enabled => run(() => refs({ data: { action: 'toggle', id: r.id, enabled } }))}/><span className="min-w-0 truncate text-xs">{r.filename}</span><Button variant="ghost" size="icon" aria-label={`Delete ${r.filename}`} onClick={() => run(() => refs({ data: { action: 'delete', id: r.id } }))}><Trash2 className="size-4"/></Button></div></div>)}<Input aria-label={`Upload ${k.label}`} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => { const f=e.target.files?.[0]; if(f) run(() => upload(f,k.id)); }}/></section>)}</div></>}
    {tab === 'observations' && data.selected && <div className="grid gap-8 lg:grid-cols-2"><section><h2 className="mb-4 text-xl font-semibold">Visual-only evidence</h2><pre className="max-h-[600px] overflow-auto whitespace-pre-wrap break-words border-t border-border py-4 text-xs">{JSON.stringify(data.selected.visual_observations,null,2)}</pre></section><section><h2 className="mb-4 text-xl font-semibold">Audio-only evidence</h2><pre className="max-h-[600px] overflow-auto whitespace-pre-wrap break-words border-t border-border py-4 text-xs">{JSON.stringify(data.selected.audio_observations,null,2)}</pre><p className="text-xs text-muted-foreground">{(data.selected.observation_notes as string[]).join(' ')}</p></section></div>}
    {tab === 'delivery' && data.selected && wizardStage==='deliver' && completed.length===0 && <div className="review-card py-12 text-center"><Film className="mx-auto mb-4 size-12 text-review-muted"/><h2 className="text-2xl font-bold">Nothing to review yet</h2><p className="mx-auto mt-2 max-w-md text-review-muted">Make and animate at least one scene first. Your video shows up here once a clip is finished.</p>{onBackToMake&&<Button size="lg" className="mt-6" onClick={onBackToMake}><ArrowLeft className="size-5"/>Back to Make the content</Button>}</div>}
    {tab === 'delivery' && data.selected && !(wizardStage==='deliver' && completed.length===0) && <><AssemblyDelivery section={deliverySection} onEditStills={()=>{if(onBackToMake)onBackToMake();else setTab('storyboard');}} wizard={!!wizardStage} key={data.selected.id} speechMode={speechMode} direction={{direction:wizardDraft?.remixDirection,instructions:wizardDraft?.remixInstructions}} wizardDraft={wizardDraft?.assembly as Record<string, unknown> | undefined} onWizardDraft={onWizardDraft ? assembly => onWizardDraft({ ...wizardDraft, assembly }) : undefined} data={data} busy={busy} run={run} refresh={refresh} downloadClips={downloadClips}/>{!wizardStage && <><StudioCostWorksheet allowance={data.monthlyAllowance}/><footer className="sticky bottom-3 z-30 flex justify-between gap-3 rounded-lg border border-border bg-card p-3"><Button variant="outline" disabled={busy} onClick={()=>run(()=>reviewAction(false))}><Save className="size-4"/>Save as draft</Button><Button disabled={busy} onClick={()=>run(()=>reviewAction(true))}>Publish</Button></footer></>}</>}
    <Dialog open={newProject} onOpenChange={setNewProject}><DialogContent><DialogHeader><DialogTitle>New inspiration video</DialogTitle></DialogHeader><label className="text-sm">Video title<Input aria-label="Film title" value={title} onChange={e => setTitle(e.target.value)}/></label><label className="text-sm">Saved source analysis<select aria-label="Saved source analysis" value={analysisId} onChange={e => setAnalysisId(e.target.value)} className="mt-2 w-full rounded-md border border-input bg-background p-2"><option value="">Blank storyboard</option>{data.analyses.map(a => <option key={a.id} value={a.id}>{a.source_account ?? a.instagram_url}</option>)}</select></label><Button disabled={!title.trim() || busy} onClick={() => run(async () => { const p=await create({ data: { title, analysisId: analysisId || undefined } }); setNewProject(false); navigate({ to: '/studio/inspiration', search: { projectId: p.id } }); })}>Create video</Button></DialogContent></Dialog>
    <Dialog open={editing !== null} onOpenChange={v => { if(!v)setEditing(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>{editing === 'new' ? 'Add scene' : 'Edit scene · approval resets'}</DialogTitle></DialogHeader>{(['environment','action','endState','camera','audio'] as const).map(key => <label key={key} className="text-sm capitalize">{key.replace('endState','End state')}<Textarea aria-label={key} value={draft[key]} onChange={e => setDraft(p => ({ ...p, [key]:e.target.value, stillPrompt: undefined, motionPrompt: undefined }))}/></label>)}<label className="text-sm">Spoken line<Textarea aria-label="Spoken line" value={draft.voiceover??''} onChange={e=>setDraft(p=>({...p,voiceover:e.target.value}))}/></label><label className="text-sm">On-screen text<Input aria-label="On-screen text" value={draft.onScreenText ?? ''} onChange={e => setDraft(p => ({ ...p, onScreenText: e.target.value }))}/></label><label className="text-sm">Duration<select aria-label="Scene duration" value={draft.duration} onChange={e => setDraft(p => ({ ...p,duration:Number(e.target.value) }))} className="ml-3 rounded-md border border-input bg-background p-2">{[4,6,8,10,12,15,20,30].map(n => <option key={n} value={n}>{n} seconds{n>10?' · long single take':''}</option>)}</select></label><label className="text-sm">Action objects (one per line: object | initial state)<Textarea aria-label="Action objects" value={draft.objects.map(o => `${o.name} | ${o.state}`).join('\n')} onChange={e => setDraft(p => ({ ...p, objects:e.target.value.split('\n').map(l => { const [name,...state]=l.split('|'); return { name, state:state.join('|') }; }),stillPrompt:undefined }))}/></label><label className="text-sm">Still prompt<Textarea aria-label="Still prompt" value={draft.stillPrompt ?? ''} placeholder="Built from scene and every required object" onChange={e => setDraft(p => ({ ...p,stillPrompt:e.target.value }))}/></label><PromptMagic projectId={pid} sceneId={editing!=='new'?editing?.id:undefined} target="still" value={draft.stillPrompt??''} disabled={busy} onChange={text=>setDraft(p=>({...p,stillPrompt:text}))}/><label className="text-sm">Motion prompt<Textarea aria-label="Motion prompt" value={draft.motionPrompt ?? ''} placeholder="Built from action, end state, camera and audio" onChange={e => setDraft(p => ({ ...p,motionPrompt:e.target.value }))}/></label><PromptMagic projectId={pid} sceneId={editing!=='new'?editing?.id:undefined} target="motion" value={draft.motionPrompt??''} disabled={busy} onChange={text=>setDraft(p=>({...p,motionPrompt:text}))}/><Button disabled={busy} onClick={() => run(async () => { if(!data.selected)return; await save({ data: { projectId:data.selected.id,sceneId:editing !== 'new' ? editing?.id : undefined,scene:{ ...draft,stillPrompt:draft.stillPrompt || undefined,motionPrompt:draft.motionPrompt || undefined } } }); setEditing(null); })}><Save className="size-4"/> Save scene</Button></DialogContent></Dialog>
    <Dialog open={confirmation !== null} onOpenChange={v => {if(!v)setConfirmation(null);}}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{confirmation?.operation === 'still' && simple ? ((confirmation.scene.preview ? 'Redo' : 'Make') + ' these pictures') : confirmation?.operation === 'still' ? (confirmation.pair ? 'Start + end stills · one price' : confirmation.frame === 'last' ? `${stillLabels(confirmation.scene).end} still` : 'Start still') : 'Animation quote'}</DialogTitle></DialogHeader>{confirmation && <>{confirmation.operation==='still' && <div className="space-y-3"><label className="block text-sm font-medium">What should change? (optional)<Textarea aria-label="Still regeneration instructions" className="mt-2 min-h-28" value={regenerationPrompt} onChange={e=>setRegenerationPrompt(e.target.value)} placeholder="Describe the skin, hair, outfit, pose, lighting or setting you want to change." disabled={busy}/></label>{!simple&&<PromptMagic projectId={pid} sceneId={confirmation.scene.id} target="still" value={regenerationPrompt} disabled={busy} onChange={setRegenerationPrompt}/>}<p className="text-sm text-muted-foreground">{confirmation.pair ? 'Both pictures are redrawn: the end still is made from the new start still so the person, outfit and setting match. ' : confirmation.frame === 'last' ? 'Drawn from this shot’s start still so the person, outfit and setting match. ' : ''}Anything you don’t mention stays the same.</p></div>}<p className={`break-words text-sm ${simple&&confirmation.operation==='still'?'hidden':''}`}>{confirmation.operation==='still' && exactLikeness ? 'google/gemini-3-pro-image · same person (you confirmed permission)' : confirmation.q.model}{confirmation.operation==='animate' && <> · {confirmation.q.resolution} · {confirmation.q.audio ? 'with AI sound' : 'silent'}{confirmation.q.endFrame ? ' · start still to end frame' : ''}</>}</p>{confirmation.operation==='animate' && confirmation.q.shortened && <p role="status" className="text-sm text-status-warning">This model's longest clip is {confirmation.q.seconds} seconds, so this shot will be {confirmation.q.seconds} seconds and you pay for {confirmation.q.seconds}.</p>}{confirmation.operation==='animate' && confirmation.q.provisional && <p className="text-sm text-muted-foreground">Provisional price for this model.</p>}{confirmation.operation==='animate' && <p className="text-sm">{confirmation.q.seconds} billable seconds × {confirmation.q.rate ?? 'input-dependent'} workspace credits/s</p>}<p className="font-semibold">Total: {confirmation.operation==='still' ? `${confirmation.pair ? 2 : 1} picture${confirmation.pair ? 's' : ''} · ${confirmation.q.customerCredits === null ? 'unset' : confirmation.q.customerCredits * (confirmation.pair ? 2 : 1)}` : `${confirmation.q.totalWorkspaceCredits ?? 'unset'} workspace credits · ${confirmation.q.customerCredits ?? 'unset'}`} {confirmation.q.billingBalance} credits {confirmation.q.billingBalance==='video'?(STUDIO_PRICING.video.approved?'· approved':'· proposed'):''}</p>{confirmation.q.video&&<><p>{confirmation.q.video.equivalent}</p><p>{confirmation.q.video.afterwards}</p><p className="text-sm text-muted-foreground">Plan credits separately: {confirmation.q.planCharges.stills}; {confirmation.q.planCharges.storyboardWriting}; {confirmation.q.planCharges.analysis}. No plan charge in this animation.</p>{!confirmation.q.video.sufficient&&<VideoPackAvailability/>}</>}{confirmation.q.monthlyEquivalent && !simple && <p>{confirmation.q.monthlyEquivalent}</p>}{confirmation.q.usdCost!==null && !wizardStage && <p className="text-sm">Direct cost: ${(confirmation.q.usdCost*(confirmation.operation==='still'&&confirmation.pair?2:1)).toFixed(4)}</p>}{confirmation.q.reason && <p role="alert" className="text-sm text-status-warning">{confirmation.q.reason}</p>}<Button disabled={!confirmation.q.available || busy} onClick={confirm}>{busy ? <Loader2 className="size-4 animate-spin"/> : <Play className="size-4"/>} {simple&&confirmation.operation==='still'?(confirmation.scene.preview?'Redo pictures':'Make pictures'):'Confirm generation'}</Button></>}</DialogContent></Dialog>
  </div>;
}