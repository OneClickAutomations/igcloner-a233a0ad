import { useState, useRef, useEffect } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { startJob, finishJob } from "@/lib/generation-jobs";
import { Sparkles, Loader2, Link2, AlertCircle, X, Plus, ChevronDown, ChevronUp, Coins } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnalysisProgress } from "./AnalysisProgress";
import { analyzeInstagramPost, advanceAnalysis, getAnalysisById, getAnalysisStatus } from "@/lib/analyze.functions";
import { startFreshAnalysis } from "@/lib/analysis-refresh";
import { CloneVersionsPanel } from "@/components/CloneVersionsPanel";
import { CopyWorkbench } from "@/components/CopyWorkbench";
import { AnalysisEvidencePanel } from "@/components/AnalysisEvidencePanel";
import { ReviewPostPanel } from "@/components/ReviewPostPanel";
import { getCreditBalance } from "@/lib/credits.functions";
import { ACTION_COSTS, CREDIT_BALANCE_KEY, parseInsufficientCredits, type InsufficientCreditsInfo } from "@/lib/credits";
import { classifySourceUrl, linkProblem, linkProblemHelp, type LinkProblem } from "@/lib/source-ingest";
import { listProjects } from "@/lib/projects.functions";
import { ChannelIntelHeader } from "@/components/ChannelIntelHeader";
import { IntentFlow } from "@/components/IntentFlow";
import { DecisionCard } from "@/components/DecisionCard";
import type { ViralScoreResult } from "@/lib/scoring";

const PLACEHOLDERS = [
  "instagram.com/reel/...",
  "instagram.com/p/...",
  "facebook.com/.../posts/...",
  "facebook.com/reel/...",
];

/** One start per link at a time, even if this screen is rebuilt while the first request is still on its way. */
const startingByUrl = new Map<string, Promise<any>>();
function startOnce(url: string, start: () => Promise<any>): Promise<any> {
  const key = url.trim();
  const running = startingByUrl.get(key);
  if (running) return running;
  const task = start().finally(() => startingByUrl.delete(key));
  startingByUrl.set(key, task);
  return task;
}
/** Phones pause a page that is in the background; wait there instead of failing requests. */
function whenVisible(): Promise<void> {
  if (typeof document === 'undefined' || !document.hidden) return Promise.resolve();
  return new Promise(resolve => { const on = () => { if (!document.hidden) { document.removeEventListener('visibilitychange', on); resolve(); } }; document.addEventListener('visibilitychange', on); });
}

function isSupportedUrl(url: string): boolean {
  return /(instagram\.com|facebook\.com|fb\.watch|fb\.com)/i.test(url);
}

/** Honest type chip: /p/ is "Image or Carousel" until the scrape decides. */
function detectPostType(url: string): string | null {
  if (!isSupportedUrl(url)) return null;
  const c = classifySourceUrl(url.startsWith("http") ? url : `https://${url}`);
  if (!c) return null;
  if (c.shareLink) return "Share link — will resolve";
  if (c.provisional && c.platform === "instagram" && c.kind === "Image") return "Image or Carousel";
  if (c.provisional) return `${c.kind} (will confirm)`;
  return c.kind;
}

export function AppPage({ embedded = false, initialUrl = '', autoStart = true, sourceAnalysisId, onUrlChange, onAnalysisReady, onAnalysisStarted, onAnalysisFailed }: { onAnalysisFailed?: () => void; autoStart?: boolean; embedded?: boolean; initialUrl?: string; sourceAnalysisId?: string; onUrlChange?: (url: string) => void; onAnalysisReady?: (id: string) => void; onAnalysisStarted?: (id:string)=>Promise<void> } = {}) {
  const navigate = useNavigate();
  const search = useSearch({ strict: false });
  const analyzeFn = useServerFn(analyzeInstagramPost);
  const loadFn = useServerFn(getAnalysisById);
  const advanceFn = useServerFn(advanceAnalysis);
  const statusFn = useServerFn(getAnalysisStatus);
  const jobRef = useRef<string | null>(null);
  const balanceFn = useServerFn(getCreditBalance);
  const listProjectsFn = useServerFn(listProjects);
  const queryClient = useQueryClient();
  const { data: creditData } = useQuery({
    queryKey: CREDIT_BALANCE_KEY,
    queryFn: () => balanceFn(),
  });
  const creditBalance = creditData?.balance ?? null;

  const [url, setUrl] = useState(initialUrl);
  const [postType, setPostType] = useState<string | null>(null);
  const [phase, setPhase] = useState<"input" | "analyzing" | "results">("input");
  const [progress, setProgress] = useState(0);
  const [stepLabel, setStepLabel] = useState("");
  const [lastProgressAt, setLastProgressAt] = useState<string | null>(null);
  const [dna, setDna] = useState<any>(null);
  const [analyzedAt, setAnalyzedAt] = useState<string | null>(null);
  const [scraped, setScraped] = useState<any>(null);
  const [instagramUrl, setInstagramUrl] = useState("");
  const [analysisId, setAnalysisId] = useState<string | null>(null);
  const [viral, setViral] = useState<ViralScoreResult | null>(null);
  const [observed, setObserved] = useState<{ blueprint: any; transcript: string | null; analysisConfidence: number | null }>({ blueprint: null, transcript: null, analysisConfidence: null });
  const [clones, setClones] = useState<any[]>([]);
  const [fallbackMode, setFallbackMode] = useState(false);
  const [savedBadge, setSavedBadge] = useState<string | null>(null);

  const [insufficient, setInsufficient] = useState<InsufficientCreditsInfo | null>(null);
  const [verificationStarting, setVerificationStarting] = useState(false);
  const [scrapeError, setScrapeError] = useState<string | null>(null);
  const [linkHelp, setLinkHelp] = useState<LinkProblem | null>(null);

  const [dnaOpen, setDnaOpen] = useState(false);
  const [analysisProjects, setAnalysisProjects] = useState<any[]>([]);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const refreshCredits = () => queryClient.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY });

  useEffect(() => {
    if (!analysisId) { setAnalysisProjects([]); return; }
    (async () => {
      try {
        const res: any = await listProjectsFn();
        const all = res?.projects ?? [];
        setAnalysisProjects(all.filter((p: any) => p.analysis_id === analysisId));
      } catch {}
    })();
  }, [analysisId, listProjectsFn]);

  useEffect(() => {
    const t = setInterval(() => setPlaceholderIndex((i) => (i + 1) % PLACEHOLDERS.length), 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => { setPostType(linkProblem(url) ? null : detectPostType(url)); setLinkHelp(null); }, [url]);

  const showPayload = (p: any) => {
    setDna(p.dna ?? null);
    setAnalyzedAt(p.createdAt ?? null);
    setScraped(p.scraped ?? null);
    setInstagramUrl(p.instagramUrl ?? "");
    setAnalysisId(p.analysisId ?? null);
    setViral(p.viral ?? null);
    setObserved({ blueprint: p.blueprint ?? null, transcript: p.transcript ?? null, analysisConfidence: p.analysisConfidence ?? null });
    setClones(p.clones ?? []);
    setFallbackMode(Boolean(p.fallback));
    setPhase("results");
    if (p.analysisId) onAnalysisReady?.(p.analysisId);
  };

  const stagePct: Record<string, number> = { fetching_post: 10, saving_media: 25, reading_slides: 40, watching_video: 55, transcribing: 60, verifying_video: 75, building_blueprint: 90 };
  const stageWords: Record<string, string> = { fetching_post: 'Fetching the post', saving_media: 'Saving a private copy of the media', reading_slides: 'Reading the text on each slide', watching_video: 'Watching your reel', verifying_video: 'Checking the shot list', transcribing: 'Listening to what’s said', building_blueprint: 'Writing your breakdown' };

  /** Drive the job one stage per request. Work already done is saved server-side, so this can resume after a reload. */
  const runJob = async (id: string) => {
    jobRef.current = id;
    setPhase("analyzing");
    startJob({ id: `analysis-${id}`, kind: 'analysis', title: 'Your analysis', href: window.location.pathname + window.location.search, expectedSeconds: 90, doneLabel: 'Your analysis is ready' });
    // A stage request can take a while (the scrape especially) — show the live stage meanwhile.
    const poll = setInterval(async () => {
      try {
        const st: any = await statusFn({ data: { analysisId: id } });
        if (jobRef.current === id && st?.status === "processing" && st.stage) { setStepLabel(stageWords[st.stage] ?? st.label ?? 'Working'); setProgress(stagePct[st.stage] ?? 10); setLastProgressAt(st.lastProgressAt ?? null); }
      } catch {}
    }, 2500);
    try { await driveJob(id); } finally { clearInterval(poll); }
  };

  const driveJob = async (id: string) => {
    let netErrors = 0;
    while (jobRef.current === id) {
      // Switching apps or locking the phone pauses this page. Finished stages are saved, so wait and carry on.
      await whenVisible();
      if (jobRef.current !== id) return;
      let res: any;
      try {
        res = await advanceFn({ data: { analysisId: id } });
        netErrors = 0;
      } catch (e: any) {
        if (typeof document !== 'undefined' && document.hidden) continue;
        if (++netErrors === 4) setStepLabel('Reconnecting. Your progress is saved');
        if (netErrors > 40) { toast.error("We lost the connection. Your progress is saved — open this page again and it picks up where it stopped."); return; }
        await new Promise((r) => setTimeout(r, Math.min(3000 * netErrors, 15000)));
        continue;
      }
      if (res.status === "ready") {
        setProgress(100);
        showPayload(res.data);
        finishJob(`analysis-${id}`, true, { resultSelector: '.review-card' });
        toast.success(res.data?.cacheHit ? "Loaded your recent analysis of this post — no credits used" : "Saved to your dashboard");
        refreshCredits();
        return;
      }
      if (res.status === "failed") {
        setScrapeError(`${res.error || "Analysis failed."} Credits refunded.`);
        finishJob(`analysis-${id}`, false, { error: res.error || "Analysis failed.", refunded: true });
        setPhase("input");
        jobRef.current = null;
        refreshCredits();
        onAnalysisFailed?.();
        if (!embedded) navigate({ to: "/app", search: {} });
        return;
      }
      if (res.stage) setStepLabel(stageWords[res.stage] ?? res.label ?? 'Working');
      setProgress(stagePct[res.stage] ?? 10);
      // Another tab may hold the stage lease — wait before asking again.
      await new Promise((r) => setTimeout(r, 1500));
    }
  };

  useEffect(() => () => { jobRef.current = null; }, []);

  useEffect(() => {
    const id = sourceAnalysisId ?? (search as any)?.analysisId as string | undefined;
    if (!id || id === analysisId || id === jobRef.current) return;
    (async () => {
      try {
        setPhase("analyzing");
        setProgress(60);
        setStepLabel("Loading saved analysis…");
        const res: any = await loadFn({ data: { id } });
        if (res.status === "processing") {
          // Came back to a job that was still running: carry on from the last saved stage. Nothing is charged again.
          setStepLabel("Picking up where you left off");
          setProgress(stagePct[res.stage] ?? 10);
          await runJob(id);
          return;
        }
        if (res.status === "failed" || !res.dna) {
          toast.error(res.errorMessage || "That analysis didn't finish.");
          setPhase("input");
          onAnalysisFailed?.();
          return;
        }
        showPayload(res);
        setSavedBadge(
          res.createdAt
            ? new Date(res.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })
            : "Saved"
        );
      } catch (e: any) {
        toast.error(e?.message || "Couldn't load that analysis");
        setPhase("input");
      }
    })();
  }, [search, sourceAnalysisId, analysisId, loadFn]);

  const handleAnalyze = async () => {
    if (!isSupportedUrl(url)) {
      toast.error("Please enter a valid Instagram or Facebook URL");
      return;
    }
    setInsufficient(null);
    setScrapeError(null);
    // A profile or story link can't be analysed as one post: explain it here, before anything is sent or charged.
    const problem = linkProblem(url);
    if (problem) { setLinkHelp(problem); return; }
    setLinkHelp(null);
    setPhase("analyzing");
    setProgress(0);
    setStepLabel("Reading post URL…");
    setFallbackMode(false);
    setSavedBadge(null);
    try {
      const result: any = await startOnce(url, () => analyzeFn({ data: { url } }));
      if (result.ok === false) {
        const insuff = parseInsufficientCredits(result.error);
        if (insuff) setInsufficient(insuff);
        else if (result.link) setLinkHelp(result.link);
        else { setScrapeError(result.error || "Analysis failed."); toast.error(result.error || "Analysis failed."); }
        setPhase("input");
        refreshCredits();
        return;
      }
      if (result.status === "ready") {
        showPayload(result.data);
        toast.success("Loaded your recent analysis of this post — no credits used");
        return;
      }
      refreshCredits();
      if (result.label) setStepLabel(`${result.label}…`);
      setProgress(5);
      jobRef.current = result.analysisId;
      // Tell the wizard right away so a reopen resumes this job instead of starting a duplicate paid analysis.
      if (onAnalysisStarted) await onAnalysisStarted(result.analysisId);
      // Put the job in the URL so a reload or reopened tab resumes it.
      if (!embedded) navigate({ to: "/app", search: { analysisId: result.analysisId } as any, replace: true });
      await runJob(result.analysisId);
    } catch (err: any) {
      const msg: string = err?.message || "Analysis failed.";
      const insuff = parseInsufficientCredits(msg);
      if (insuff) setInsufficient(insuff);
      else { setScrapeError(msg); toast.error(msg); }
      setPhase("input");
      refreshCredits();
    }
  };

  // A URL carried in from the dashboard hero (or a restored draft) means the user already
  // asked for the analysis — start it instead of showing "Detected" and waiting for a second click.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStarted.current || !autoStart || !embedded || sourceAnalysisId || analysisId) return;
    if (!isSupportedUrl(initialUrl)) return;
    autoStarted.current = true;
    handleAnalyze();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    setUrl("");
    setDna(null);
    setScraped(null);
    setAnalysisId(null);
    setViral(null);
    setClones([]);
    jobRef.current = null;
    setPhase("input");
    navigate({ to: "/app", search: {} });
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  return (
    <div className="min-h-full">
      {!embedded && creditBalance !== null && (
        <div className="flex items-center justify-end border-b border-border px-4 py-2 lg:px-8">
          <div className="flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
            <Coins className="h-3.5 w-3.5" />
            {creditBalance} credits
          </div>
        </div>
      )}

      <div className={embedded ? 'embedded-analysis' : 'mx-auto max-w-[1100px] px-4 py-8 lg:py-12'}>
        {phase === "input" && (
          <div className={embedded ? 'flex flex-col items-start gap-4' : 'flex flex-col items-center justify-center py-20'}>
            {!embedded && <><h1 className="mb-2 text-center text-3xl font-bold tracking-tight sm:text-4xl">
              Paste any Instagram or Facebook URL
            </h1>
            <p className="mb-8 text-center text-muted-foreground">
              Review the real post first. Writing and making content are separate choices.
            </p></>}
            <div className="relative w-full max-w-xl">
              <div className="analysis-url-control flex items-center gap-2 rounded-lg border border-border bg-card p-2 shadow-sm focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/20">
                <Link2 className="ml-3 h-5 w-5 text-muted-foreground shrink-0" />
                <Input
                  ref={inputRef}
                  value={url}
                  onChange={(e) => { setUrl(e.target.value); onUrlChange?.(e.target.value); }}
                  onKeyDown={(e) => e.key === "Enter" && handleAnalyze()}
                  placeholder={PLACEHOLDERS[placeholderIndex]}
                  className="border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />
                <Button onClick={handleAnalyze} className="shrink-0 gap-1.5">
                  <Sparkles className="h-4 w-4" /> Analyze — {ACTION_COSTS.analysis} credits
                </Button>
              </div>
              {insufficient && (
                <div className="mt-3 rounded-xl border border-status-warning/30 bg-status-warning/10 p-4 text-sm animate-in fade-in">
                  <p className="font-semibold text-status-warning">
                    This analysis costs {insufficient.required} credits and you have {insufficient.available} — you're {insufficient.required - insufficient.available} short.
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="outline" disabled title="Payments aren't wired up yet">
                      Top up (coming soon)
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => navigate({ to: "/settings", search: { section: "subscription" } })}>
                      View plans
                    </Button>
                  </div>
                </div>
              )}
              {linkHelp && (() => { const help = linkProblemHelp(linkHelp), handle = linkHelp.kind === 'not_a_post' ? undefined : linkHelp.handle; return <div role="alert" className="mt-3 rounded-lg border border-status-warning/40 bg-card p-4 text-sm">
                <p className="break-words text-base font-semibold">{help.title}</p>
                <p className="mt-1 text-muted-foreground">We work from one post at a time. Nothing was charged.</p>
                <ol className="mt-3 list-decimal space-y-1 pl-5">{help.steps.map(step => <li key={step}>{step}</li>)}</ol>
                <div className="mt-4 flex flex-wrap gap-2">
                  {handle && <Button size="sm" onClick={() => navigate({ to: "/research", search: { competitor: handle } })}>Research @{handle} instead</Button>}
                  <Button size="sm" variant="outline" onClick={() => { setLinkHelp(null); setUrl(""); onUrlChange?.(""); inputRef.current?.focus(); }}>Paste a post link</Button>
                </div>
                {handle && <p className="mt-2 text-muted-foreground">Research opens with @{handle} filled in. It shows the price before you run it.</p>}
              </div>; })()}
              {scrapeError && <div role="alert" className="mt-3 rounded-lg border border-status-error/30 bg-card p-4 text-sm"><p>{scrapeError}</p><div className="mt-3 flex flex-wrap gap-2">{/scraper key in Settings/i.test(scrapeError) ? <Button size="sm" onClick={() => navigate({ to: "/settings", search: { section: "api-keys" } })}>Settings → API Keys</Button> : <Button size="sm" onClick={handleAnalyze}>Retry · {ACTION_COSTS.analysis} plan credits if started</Button>}<Button size="sm" variant="outline" onClick={() => { setScrapeError(null); inputRef.current?.focus(); }}>Try another link</Button></div></div>}
              {postType && (
                <div className="mt-2 flex items-center gap-2 text-sm text-emerald-500 dark:text-emerald-400 font-semibold animate-in fade-in slide-in-from-top-1 duration-300">
                  <span className="inline-block text-xl animate-bounce" style={{ animationDuration: '1.5s' }}>👍</span>
                  <span>Detected: {postType}</span>
                </div>
              )}
              {!postType && url && !isSupportedUrl(url) && (
                <div className="mt-2 text-sm text-status-error">Please enter a valid Instagram or Facebook URL</div>
              )}
            </div>
            <p className={embedded ? 'text-sm text-muted-foreground' : 'mt-6 text-xs text-muted-foreground'}>Reel · Carousel · Post · Video — any public Instagram or Facebook content</p>
          </div>
        )}

        {phase === "analyzing" && (
          <div className="mx-auto max-w-xl py-12">
            <AnalysisProgress percent={progress} label={progress >= 85 && progress < 100 ? `${stepLabel} — almost done` : stepLabel} lastProgressAt={lastProgressAt}/>
            {analysisId && jobRef.current !== analysisId && <div className="mt-4 text-center"><Button size="lg" onClick={() => runJob(analysisId)}>Continue this analysis · already paid for</Button></div>}
          </div>
        )}

        {phase === "results" && dna && (
          <div className="space-y-6">
            {!embedded && <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight gradient-text">Post Intelligence</h2>
                {savedBadge && (
                  <p className="text-xs text-muted-foreground">Saved · {savedBadge}</p>
                )}
              </div>
              <Button size="sm" variant="outline" onClick={reset} className="gap-1.5">
                <Plus className="h-4 w-4" /> New Analysis
              </Button>
            </div>}

            {/* Post Intelligence Card */}
            {embedded && sourceAnalysisId ? <><ReviewPostPanel analysisId={analysisId} scraped={scraped} dna={dna} blueprint={observed.blueprint} transcript={observed.transcript} analysisConfidence={observed.analysisConfidence} url={instagramUrl || url}/><div className="review-card review-refresh"><p className="flex flex-wrap items-center gap-2 text-base font-semibold"><span className="grid size-6 place-items-center rounded-full bg-status-success text-primary-foreground" aria-hidden>✓</span>Analyzed{analyzedAt ? ` ${new Date(analyzedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}{!dna?.videoVerification && ['Reel','Video'].includes(dna?.postType??scraped?.type) && <span className="text-sm font-normal text-review-muted">· before our two-pass video check</span>}</p>{['Reel','Video'].includes(dna?.postType??scraped?.type) && <div className="mt-3"><Button variant="link" className="h-auto min-h-0 p-0 text-base" disabled={verificationStarting} onClick={async()=>{setVerificationStarting(true);try{const freshId=await startFreshAnalysis(analyzeFn,instagramUrl || url);refreshCredits();if(onAnalysisStarted)await onAnalysisStarted(freshId);else await runJob(freshId);}catch(e){toast.error((e as Error).message);}finally{setVerificationStarting(false);}}}>{verificationStarting?<Loader2 className="size-4 animate-spin"/>:null}{verificationStarting?'Starting…':`Re-analyze for fresh metrics · ${ACTION_COSTS.analysis} credits`}</Button><p className="mt-1 text-sm text-review-muted">Use this if the post is older and you want updated views, likes and comments.</p></div>}</div></> : <>
            <ChannelIntelHeader scraped={scraped} dna={dna} url={instagramUrl || url} />

            {/* What we captured — the honesty layer: the user must always
                know whether we hold the real media or just a thumbnail. */}
            {scraped?.scrapeCoverage && (
              <CoverageStrip coverage={scraped.scrapeCoverage} audio={scraped.audio} storedMedia={scraped.storedMedia} />
            )}

            <AnalysisEvidencePanel
              analysisId={analysisId}
              dna={dna}
              blueprint={observed.blueprint}
              transcript={observed.transcript}
              analysisConfidence={observed.analysisConfidence}
            />
            </>}

            {fallbackMode && !(embedded && sourceAnalysisId) && (
              <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Limited data mode — analysis based on URL pattern.
              </div>
            )}

            {/* Collapsible Full DNA */}
            {!embedded && <div className="rounded-xl border border-border bg-card">
              <button
                onClick={() => setDnaOpen((o) => !o)}
                className="flex w-full items-center justify-between p-4 text-left"
              >
                <span className="text-sm font-semibold">Full DNA Analysis</span>
                {dnaOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {dnaOpen && (
                <div className="border-t border-border p-4 space-y-4 animate-in fade-in">
                  <div className="rounded-lg border border-accent-primary/30 bg-accent-primary/5 p-4">
                    <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-accent-primary">
                      What This Post Is
                    </p>
                    <p className="text-sm leading-relaxed text-secondary-foreground">
                      {dna.contentSummary}
                    </p>
                  </div>
                  <Section title="Why This Works">
                    <ul className="space-y-1.5">
                      {(dna.whyItWorks ?? []).map((p: string, i: number) => (
                        <li key={i} className="flex gap-2 text-sm text-secondary-foreground">
                          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent-primary" /> {p}
                        </li>
                      ))}
                    </ul>
                  </Section>
                  <Section title="Hook Breakdown">
                    <div className="mb-2 flex items-center gap-2">
                      <span className="rounded-md bg-accent-primary/10 px-2 py-0.5 text-xs font-medium text-accent-primary">
                        {dna.hookBreakdown?.type}
                      </span>
                      <span className="font-mono text-sm font-bold text-accent-primary">
                        {dna.hookBreakdown?.score}/10
                      </span>
                    </div>
                    <p className="text-sm text-secondary-foreground"><strong>What works:</strong> {dna.hookBreakdown?.whatWorks}</p>
                  </Section>
                  <Section title="Target Audience">
                    <p className="text-sm text-secondary-foreground"><strong>Who:</strong> {dna.targetAudience?.who}</p>
                    <p className="text-sm text-secondary-foreground"><strong>Desire:</strong> {dna.targetAudience?.desire}</p>
                    <p className="text-sm text-secondary-foreground"><strong>Trigger:</strong> {dna.targetAudience?.trigger}</p>
                  </Section>
                </div>
              )}
            </div>}

            {/* THE MAIN OUTPUT — Intent → Preferences → 5 Viral Angles → Format */}
            {!embedded && analysisProjects.length > 0 && (
              <div className="rounded-2xl border border-accent-primary/30 bg-accent-primary/5 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-accent-primary">
                      Your content from this post
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Pick up where you left off — or scroll down to start a new angle.
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => navigate({ to: "/projects" })}>
                    All projects →
                  </Button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {analysisProjects.slice(0, 6).map((p: any) => {
                    const route =
                      p.format === "reel"
                        ? "/studio/reel"
                        : p.format === "carousel"
                          ? "/studio/carousel"
                          : p.format === "image"
                            ? "/studio/image"
                            : p.format === "voiceover"
                              ? "/studio/voiceover"
                              : "/app";
                    return (
                      <button
                        key={p.id}
                        onClick={() => navigate({ to: route as any, search: { projectId: p.id } as any })}
                        className="group flex items-center gap-3 rounded-xl border border-border bg-card p-2.5 text-left transition hover:border-strong hover:shadow-sm"
                      >
                        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-muted">
                          {p.latest_asset_url && (
                            <img src={p.latest_asset_url} alt="" className="h-full w-full object-cover" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-1 text-sm font-semibold">{p.title}</p>
                          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                            {p.format} · {p.status?.replace("_", " ")}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!embedded && analysisId && <IntentFlow analysisId={analysisId} />}

            {!embedded && viral && (
              <DecisionCard
                score={viral.score}
                band={viral.band}
                bandLabel={viral.bandLabel}
                recommendation={viral.recommendation}
                topFactor={viral.factors?.topFactor}
                hasClones={clones.length > 0}
                onSkip={reset}
              />
            )}
          </div>
        )}
      </div>

    </div>
  );
}

/** "What we captured" strip — slides, video, transcript, audio, storage. */
function CoverageStrip({ coverage, audio, storedMedia }: { coverage: any; audio?: any; storedMedia?: any[] }) {
  const storedCount = Array.isArray(storedMedia) ? storedMedia.length : 0;
  const slides =
    coverage.slidesExpected > 1
      ? `${coverage.slidesCaptured} of ${coverage.slidesExpected} slides`
      : null;
  const parts: string[] = [];
  if (slides) parts.push(slides);
  parts.push(coverage.videoCaptured ? "video: yes" : "video: no");
  parts.push(coverage.transcriptCaptured ? "transcript: yes" : "transcript: no");
  if (audio?.title) parts.push(`audio: ${audio.original ? "original" : audio.title}`);
  if (storedCount > 0) parts.push(`${storedCount} file${storedCount === 1 ? "" : "s"} saved`);

  const warn = coverage.thumbnailOnly || coverage.slidesCaptured < coverage.slidesExpected;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
        warn
          ? "border-status-warning/30 bg-status-warning/10 text-status-warning"
          : "border-border bg-muted/30 text-muted-foreground"
      }`}
    >
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <div>
        <p className="font-medium">
          {coverage.thumbnailOnly ? "Thumbnail only — the video couldn't be downloaded. " : "What we captured: "}
          {parts.join(" • ")}
        </p>
        {(coverage.notes ?? []).length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {coverage.notes.map((n: string, i: number) => (
              <li key={i}>· {n}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{title}</h4>
      {children}
    </div>
  );
}
