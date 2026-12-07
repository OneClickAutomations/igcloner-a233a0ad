import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  PieChart,
  Pie,
  RadialBarChart,
  RadialBar,
  PolarAngleAxis,
} from "recharts";
import {
  Search,
  Users,
  Hash,
  Wand2,
  Loader2,
  Sparkles,
  Plus,
  Star,
  Trash2,
  ArrowLeft,
  RefreshCw,
  Lightbulb,
  CalendarPlus,
  LayoutDashboard,
  TriangleAlert,
  TrendingUp,
  Radar,
  Layers3,
  CalendarClock,
  Rocket,
  BarChart3,
  BrainCircuit,
  Send,
  Download,
  Share2,
  Target,
  CheckCircle2,
  ArrowRight,
  CircleDot,
  Gauge,
  Palette,
  MessageSquare,
  Type,
  MousePointerClick,
  Eye,
  Bookmark,
  ShieldAlert,
  ShieldCheck,
  Compass,
  ChevronRight,
  Film,
  Images,
  Image as ImageIcon,
  StickyNote,
  Filter,
  ArrowUpDown,
  Copy,
} from "lucide-react";
import {
  createResearchReport,
  listResearchReports,
  getResearchReport,
  toggleSaveResearch,
  deleteResearchReport,
  generateContentIdeas,
  saveIdeaToPlanner,
  retryResearchAnalysis,
  getResearchDashboard,
  getResearchAccess,
  addCompetitor,
  removeCompetitor,
} from "@/lib/research.functions";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { REPORT_KINDS, RESEARCH_KEY_MESSAGE, remakeCandidates, remakeSearch, reportSubject, type ReportMode } from "@/lib/create-flow";
import { ACTION_COSTS, CREDIT_BALANCE_KEY, parseInsufficientCredits, type InsufficientCreditsInfo } from "@/lib/credits";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IDEA_CATEGORIES, sampleConfidence, MAX_IDEAS_PER_REPORT } from "@/lib/intel-analytics";
import { createProject, updateProject } from "@/lib/projects.functions";
import { exportResearchPdf } from "@/lib/research-pdf";

const routeApi = getRouteApi("/_authenticated/research");

const NICHES = [
  "Fitness","Real Estate","Automotive","Marketing","Law","Finance",
  "Beauty","Travel","Cooking","Coaching","SaaS","E-commerce",
] as const;

type Report = {
  id: string;
  mode: string;
  subject: string;
  status: string;
  opportunity_score: number | null;
  is_saved?: boolean;
  error_message?: string | null;
  created_at: string | null;
};

// ─── Icon tile ─────────────────────────────────────────────────────
type Tone = "blue" | "green" | "amber" | "purple" | "rose" | "gray";
const TONE: Record<Tone, string> = {
  blue:   "bg-blue-500/10   text-blue-600   dark:text-blue-400   border-blue-500/20",
  green:  "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  amber:  "bg-amber-500/10  text-amber-600  dark:text-amber-400  border-amber-500/20",
  purple: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
  rose:   "bg-rose-500/10   text-rose-600   dark:text-rose-400   border-rose-500/20",
  gray:   "bg-muted         text-muted-foreground border-border",
};
function IconTile({
  icon: Icon, tone = "blue", size = 20,
}: { icon: React.ComponentType<{ className?: string }>; tone?: Tone; size?: 16 | 20 | 24 }) {
  const box = size === 24 ? "h-10 w-10" : size === 20 ? "h-9 w-9" : "h-7 w-7";
  const ico = size === 24 ? "h-5 w-5" : size === 20 ? "h-[18px] w-[18px]" : "h-[14px] w-[14px]";
  return (
    <div className={cn("flex shrink-0 items-center justify-center rounded-lg border", box, TONE[tone])}>
      <Icon className={ico} />
    </div>
  );
}

// ─── Main ──────────────────────────────────────────────────────────
export function ResearchPage() {
  const search = routeApi.useSearch();
  const navigate = useNavigate();

  const listFn = useServerFn(listResearchReports);
  const createFn = useServerFn(createResearchReport);
  const getFn = useServerFn(getResearchReport);
  const saveFn = useServerFn(toggleSaveResearch);
  const delFn = useServerFn(deleteResearchReport);
  const ideasFn = useServerFn(generateContentIdeas);
  const retryFn = useServerFn(retryResearchAnalysis);
  const queryClient = useQueryClient();
  // Every action below can move credits (debit, refund, or the list's lazy
  // stale-run sweep), so refetch the shared balance after each one.
  const refreshCredits = () => queryClient.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY });

  const [reports, setReports] = useState<Report[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<{ report: any; ideas: any[] } | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [ideasBusy, setIdeasBusy] = useState(false);

  const [tab, setTab] = useState<"niche" | "competitor" | "topic">("competitor");
  const [niche, setNiche] = useState<string>("");
  const [competitor, setCompetitor] = useState(search.competitor ?? "");
  const [topic, setTopic] = useState("");
  const [preferences, setPreferences] = useState({ goal: "", niche: "", toneOfVoice: "", keywords: "" });
  const [insufficient, setInsufficient] = useState<InsufficientCreditsInfo | null>(null);
  const dashFn = useServerFn(getResearchDashboard), accessFn = useServerFn(getResearchAccess), addFn = useServerFn(addCompetitor), removeFn = useServerFn(removeCompetitor);
  const { data: dash } = useQuery({ queryKey: ["research-watchlist"], queryFn: () => dashFn(), staleTime: 30_000 });
  const { data: access } = useQuery({ queryKey: ["research-access"], queryFn: () => accessFn(), staleTime: 5 * 60_000 });
  const [keyProblem, setKeyProblem] = useState(false);
  const [newHandle, setNewHandle] = useState(""), [watchBusy, setWatchBusy] = useState("");
  const refreshWatch = () => queryClient.invalidateQueries({ queryKey: ["research-watchlist"] });
  const showError = (e: unknown) => { const m = (e as Error).message; if (m === RESEARCH_KEY_MESSAGE) setKeyProblem(true); toast.error(m); };
  async function addWatch() {
    const handle = reportSubject("competitor", newHandle);
    if (!handle) { toast.error("Type an Instagram @handle first"); return; }
    setWatchBusy("add");
    try { await addFn({ data: { handle } }); setNewHandle(""); await refreshWatch(); toast.success(`@${handle} added to your watchlist`); }
    catch (e) { toast.error((e as Error).message); } finally { setWatchBusy(""); }
  }
  async function removeWatch(id: string) {
    setWatchBusy(id);
    try { await removeFn({ data: { id } }); await refreshWatch(); } catch (e) { toast.error((e as Error).message); } finally { setWatchBusy(""); }
  }

  // Returns true when the error was an insufficient-credits rejection, which
  // gets a dedicated panel instead of a generic "failed" toast.
  function creditError(e: unknown): boolean {
    const info = parseInsufficientCredits(e);
    if (info) setInsufficient(info);
    return !!info;
  }

  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (search.reportId) openReport(search.reportId);
    else setDetail(null);
  }, [search.reportId]);

  async function refresh() {
    setLoadingList(true);
    try { const { reports } = await listFn(); setReports(reports as any); }
    catch (e) { toast.error((e as Error).message); }
    refreshCredits();
    setLoadingList(false);
  }
  async function openReport(id: string) {
    setLoadingDetail(true);
    try { const res = await getFn({ data: { id } }); setDetail(res as any); }
    catch (e) { toast.error((e as Error).message); }
    setLoadingDetail(false);
  }
  async function runReport(mode: ReportMode, input: string) {
    const subject = reportSubject(mode, input);
    if (!subject) { toast.error(mode === "competitor" ? "Type an Instagram @handle or profile link" : mode === "niche" ? "Type your niche keywords" : "Type a topic"); return; }
    setCreating(true);
    setInsufficient(null);
    try {
      const { id } = await createFn({ data: { mode, subject } });
      toast.success("Research report ready");
      setKeyProblem(false);
      await refresh();
      refreshWatch();
      navigate({ to: "/research", search: { reportId: id } });
    } catch (e) { if (!creditError(e)) { showError(e); refresh(); } }
    refreshCredits();
    setCreating(false);
  }
  const submit = () => runReport(tab, tab === "niche" ? niche : tab === "competitor" ? competitor : topic);
  const keyBlocked = keyProblem || access?.usable === false;
  async function runIdeas(mode: "replace" | "append" = "replace") {
    if (!detail?.report?.id) return;
    setIdeasBusy(true);
    setInsufficient(null);
    try {
      const { ideas } = await ideasFn({ data: { id: detail.report.id, mode, preferences: { goal: preferences.goal, niche: preferences.niche, toneOfVoice: preferences.toneOfVoice, keywords: preferences.keywords.split(",").map(v => v.trim()).filter(Boolean) } } });
      setDetail({ ...detail, ideas });
      toast.success(mode === "append" ? `Added 25 more ideas — ${ideas.length} total` : `Generated ${ideas.length} content ideas`);
    } catch (e) { if (!creditError(e)) toast.error((e as Error).message); }
    refreshCredits();
    setIdeasBusy(false);
  }
  async function retryAnalysis() {
    if (!detail?.report?.id) return;
    setInsufficient(null);
    try {
      await retryFn({ data: { id: detail.report.id } });
      toast.success("Analysis complete — reused the existing sample");
      await openReport(detail.report.id);
      refresh();
    } catch (e) { if (!creditError(e)) toast.error((e as Error).message); }
    refreshCredits();
  }
  async function forceRefresh() {
    if (!detail?.report) return;
    setCreating(true);
    setInsufficient(null);
    try {
      const { id } = await createFn({ data: { mode: detail.report.mode, subject: detail.report.subject, forceRefresh: true } });
      toast.success("Fresh sample collected");
      await refresh();
      navigate({ to: "/research", search: { reportId: id } });
    } catch (e) { if (!creditError(e)) toast.error((e as Error).message); }
    refreshCredits();
    setCreating(false);
  }

  if (search.reportId) {
    return (
      <>
      {insufficient && <InsufficientCreditsPanel info={insufficient} onDismiss={() => setInsufficient(null)} />}
      <ReportDetail
        detail={detail}
        loading={loadingDetail}
        onBack={() => navigate({ to: "/research", search: {} })}
        onNewResearch={() => navigate({ to: "/research", search: {} })}
        onSave={async () => {
          if (!detail?.report?.id) return;
          await saveFn({ data: { id: detail.report.id } });
          await refresh();
          await openReport(detail.report.id);
        }}
        onDelete={async () => {
          if (!detail?.report?.id) return;
          if (!confirm("Delete this research report?")) return;
          await delFn({ data: { id: detail.report.id } });
          toast.success("Deleted");
          navigate({ to: "/research", search: {} });
          refresh();
        }}
        ideasBusy={ideasBusy}
        onGenerateIdeas={() => runIdeas("replace")}
        onAppendIdeas={() => runIdeas("append")}
        onRetryAnalysis={retryAnalysis}
        onForceRefresh={forceRefresh}
        refreshBusy={creating}
        preferences={preferences}
        setPreferences={setPreferences}
        onGenerateCampaign={() => navigate({ to: "/calendar" })}
      />
      </>
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 lg:py-12">
      <div className="mb-8 flex items-center gap-3">
        <IconTile icon={BrainCircuit} tone="purple" size={24} />
        <div>
          <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">Research</h1>
          <p className="text-sm text-muted-foreground">
            Uncover the audience, angles, and formats that actually convert.
          </p>
        </div>
      </div>

      {insufficient && <InsufficientCreditsPanel info={insufficient} onDismiss={() => setInsufficient(null)} />}

      {keyBlocked && (
        <div role="alert" className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-status-warning/50 bg-card p-4">
          <TriangleAlert className="h-5 w-5 shrink-0 text-status-warning" />
          <p className="min-w-0 flex-1 text-sm font-medium">Research can’t collect Instagram data right now because the data connection was rejected. Add your own Apify key in Settings → API keys, then run your report again. Nothing is charged until a report runs.</p>
          <Button asChild variant="outline"><Link to="/settings" search={{ section: "api-keys" } as any}>Open API keys</Link></Button>
        </div>
      )}

      <div role="radiogroup" aria-label="Report type" className="mb-4 grid gap-3 md:grid-cols-3">
        {REPORT_KINDS.map((k) => {
          const Icon = k.mode === "competitor" ? Users : k.mode === "niche" ? Hash : Lightbulb;
          const on = tab === k.mode;
          return (
            <button key={k.mode} type="button" role="radio" aria-checked={on} onClick={() => setTab(k.mode)}
              className={cn("flex min-w-0 flex-col items-start gap-3 rounded-xl border bg-card p-5 text-left transition", on ? "border-accent-primary ring-2 ring-accent-primary/40" : "border-border hover:border-accent-primary/50")}>
              <span className="flex w-full items-center justify-between"><IconTile icon={Icon} tone={k.mode === "competitor" ? "purple" : k.mode === "niche" ? "rose" : "amber"} size={24} />{on && <CheckCircle2 className="h-5 w-5 text-accent-primary" />}</span>
              <span className="text-xl font-bold leading-tight">{k.title}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{k.blurb}</span>
            </button>
          );
        })}
      </div>

      <Card className="mb-10 p-5 lg:p-6">
        {(() => {
          const k = REPORT_KINDS.find((r) => r.mode === tab) ?? REPORT_KINDS[0];
          const value = tab === "niche" ? niche : tab === "competitor" ? competitor : topic;
          const set = tab === "niche" ? setNiche : tab === "competitor" ? setCompetitor : setTopic;
          return (
            <form onSubmit={(e) => { e.preventDefault(); if (!creating) submit(); }}>
              <Label htmlFor="research-subject" className="mb-2 block text-base font-semibold">{k.label}</Label>
              {tab === "niche" && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {NICHES.map((n) => (
                    <button key={n} type="button" onClick={() => setNiche(n)}
                      className={cn("rounded-full border px-3 py-1 text-sm transition", niche === n ? "border-accent-primary bg-accent-primary/10 text-accent-primary" : "border-border hover:border-border-default")}>{n}</button>
                  ))}
                </div>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                <Input id="research-subject" className="min-h-11 flex-1 text-base" value={value} onChange={(e) => set(e.target.value)} placeholder={k.placeholder} />
                <Button type="submit" disabled={creating} className="min-h-11 gap-2">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {creating ? "Working… up to a minute" : `Run report · ${ACTION_COSTS.report} credits`}
                </Button>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">Costs {ACTION_COSTS.report} plan credits. Free when you ran the same subject in the last 12 hours.</p>
            </form>
          );
        })()}
      </Card>

      <section aria-label="Competitor watchlist" className="mb-10">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Competitor watchlist</h2>
          <form className="flex min-w-0 gap-2" onSubmit={(e) => { e.preventDefault(); addWatch(); }}>
            <Input aria-label="Add a competitor @handle" className="min-h-10 w-44 sm:w-56" value={newHandle} onChange={(e) => setNewHandle(e.target.value)} placeholder="@handle" />
            <Button type="submit" variant="outline" disabled={watchBusy === "add"}>{watchBusy === "add" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add"}</Button>
          </form>
        </div>
        {(dash?.watchlist ?? []).length === 0 ? (
          <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">No competitors yet. Add an @handle, or run a competitor report and it is added for you.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(dash?.watchlist ?? []).map((c: any) => (
              <li key={c.id} className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 truncate text-base font-semibold">@{c.handle}</p>
                  <Button variant="ghost" size="sm" aria-label={`Remove @${c.handle}`} disabled={watchBusy === c.id} onClick={() => removeWatch(c.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
                <div className="mt-auto flex flex-wrap gap-2">
                  {c.last_report_id && <Button size="sm" variant="outline" onClick={() => navigate({ to: "/research", search: { reportId: c.last_report_id } })}>Open last report</Button>}
                  <Button size="sm" disabled={creating} onClick={() => runReport("competitor", c.handle)}>{c.last_report_id ? "Re-run" : "Run report"} · {ACTION_COSTS.report} credits</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Your reports</h2>
        <Button variant="ghost" size="sm" onClick={refresh} className="gap-1">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {loadingList ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Loading…</div>
      ) : reports.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center">
          <IconTile icon={Compass} tone="purple" size={24} />
          <p className="mt-3 text-sm text-muted-foreground">No research yet. Run your first one above.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {reports.map((r) => (
            <button
              key={r.id}
              onClick={() => navigate({ to: "/research", search: { reportId: r.id } })}
              className="group min-w-0 rounded-lg border border-border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-accent-primary/40 hover:shadow-md"
            >
              <div className="mb-3 flex items-center justify-between">
                <Badge variant="secondary" className="uppercase text-[10px] tracking-wide">{r.mode}</Badge>
                {r.opportunity_score != null && (
                  <div className="flex items-baseline gap-1">
                    <span className="font-mono text-lg font-bold text-accent-primary">{r.opportunity_score}</span>
                    <span className="text-[10px] text-muted-foreground">/100</span>
                  </div>
                )}
              </div>
              <p className="mb-1 truncate text-base font-semibold">{r.subject}</p>
              <p className="flex items-start gap-1 break-words text-xs text-muted-foreground [&_svg]:shrink-0">
                {r.status === "ready"
                  ? <><CheckCircle2 className="h-3 w-3 text-emerald-500" /> Ready to explore</>
                  : r.status === "failed"
                  ? <><TriangleAlert className="h-3 w-3 text-rose-500" /> {r.error_message ?? "Failed"}</>
                  : <><Loader2 className="h-3 w-3 animate-spin" /> {r.status}</>}
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════
// REPORT DETAIL — the redesigned dashboard
// ═══════════════════════════════════════════════════════════════════

function InsufficientCreditsPanel({ info, onDismiss }: { info: InsufficientCreditsInfo; onDismiss: () => void }) {
  const short = Math.max(info.required - info.available, 0);
  return (
    <Card className="mb-6 flex items-start gap-3 border-amber-500/40 bg-amber-500/5 p-4">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Not enough credits</p>
        <p className="text-xs text-muted-foreground">
          This action costs {info.required} credits and you have {info.available} — you're {short} short.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {/* Placeholders until Stripe checkout is wired — honestly inert. */}
          <Button size="sm" variant="outline" disabled title="Top-ups are coming once billing is connected">
            Top up (coming soon)
          </Button>
          <Button size="sm" variant="outline" disabled title="Plan upgrades are coming once billing is connected">
            Upgrade plan (coming soon)
          </Button>
          <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
        </div>
      </div>
    </Card>
  );
}

function ReportDetail({
  detail, loading, onBack, onNewResearch, onSave, onDelete, onGenerateIdeas, onAppendIdeas, ideasBusy, onGenerateCampaign, preferences, setPreferences, onRetryAnalysis, onForceRefresh, refreshBusy,
}: {
  detail: { report: any; ideas: any[] } | null;
  loading: boolean;
  onBack: () => void;
  onNewResearch: () => void;
  onSave: () => void;
  onDelete: () => void;
  onGenerateIdeas: () => void;
  onAppendIdeas: () => void;
  ideasBusy: boolean;
  onGenerateCampaign: () => void;
  preferences: { goal: string; niche: string; toneOfVoice: string; keywords: string };
  setPreferences: (v: { goal: string; niche: string; toneOfVoice: string; keywords: string }) => void;
  onRetryAnalysis: () => Promise<void>;
  onForceRefresh: () => Promise<void>;
  refreshBusy: boolean;
}) {
  // ── Content Opportunity Engine local state ──────────────────────────
  const saveIdeaFn = useServerFn(saveIdeaToPlanner);
  const [savedIdeas, setSavedIdeas] = useState<Set<string>>(new Set());
  const [savingIdea, setSavingIdea] = useState<string | null>(null);
  const [ideaFormatFilter, setIdeaFormatFilter] = useState<string>("all");
  const [ideaSort, setIdeaSort] = useState<"confidence" | "virality" | "easy">("virality");
  const [retrying, setRetrying] = useState(false);

  if (loading || !detail) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-24 text-center text-sm text-muted-foreground">
        <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" /> Loading report…
      </div>
    );
  }
  const { report, ideas } = detail;
  const dna = (report?.dna_report ?? {}) as any;
  const score = Number(report?.opportunity_score ?? 0);
  const perf = (dna?.performanceMetrics ?? {}) as any;
  const fmt  = (dna?.contentFormatDistribution ?? {}) as any;
  const limited = !!report?.limited_data || !!dna.reportFlags?.limitedData;
  const postsAnalyzed = Number(report?.posts_analyzed ?? dna.profileSummary?.postsAnalyzed ?? perf?.postsAnalyzed ?? 0);

  // ── Sample provenance (stored on the scrape, computed in code) ──────
  const raw = (report?.raw_data ?? {}) as any;
  const sampleSize = Number(raw?.sampleSize ?? postsAnalyzed) || 0;
  const confidence = sampleConfidence(sampleSize);
  const sources: string[] = Array.isArray(raw?.sources) ? raw.sources : [];
  const dateRange = raw?.dateRange ?? null;
  const reuse = raw?.sampleReuse ?? null;
  const hasRawPosts = Array.isArray(raw?.posts) && raw.posts.length > 0;
  const rangeText = dateRange
    ? `, ${fmtDay(dateRange.earliest)} – ${fmtDay(dateRange.latest)}`
    : "";
  const cutoffMeta = raw?.cutoff ?? null;
  const cutoffClause = !cutoffMeta
    ? ""
    : cutoffMeta.relaxed
      ? " Includes older posts because this account posts infrequently."
      : cutoffMeta.skipped
        ? " Includes older posts because this topic has sparse recent activity."
        : cutoffMeta.appliedAt === "none"
          ? ""
          : ` Posts from the last ${Math.round((cutoffMeta.windowDays ?? 180) / 30)} months only.`;
  const sampleLine = sampleSize > 0
    ? `Based on ${sampleSize} posts from ${sources.join(", ") || report.subject}${rangeText}.${cutoffClause} Sample confidence: ${confidence}.`
    : null;

  async function handleRetry() {
    setRetrying(true);
    try { await onRetryAnalysis(); } finally { setRetrying(false); }
  }

  async function handleSaveIdea(idea: any) {
    if (savedIdeas.has(idea.id)) return;
    setSavingIdea(idea.id);
    try {
      const res = await saveIdeaFn({ data: { idea_id: idea.id } });
      setSavedIdeas((s) => new Set(s).add(idea.id));
      const when = (res as any)?.item?.scheduled_for ?? "planner";
      toast.success(`Saved to Calendar · ${when}`, {
        action: { label: "Open Calendar", onClick: () => window.location.assign("/calendar") },
      });
    } catch (e) {
      toast.error((e as Error).message || "Could not save to planner");
    }
    setSavingIdea(null);
  }

  const handleExportPdf = () => {
    try {
      exportResearchPdf(report, ideas);
      toast.success("PDF downloaded");
    } catch (e) {
      toast.error((e as Error).message || "Failed to export PDF");
    }
  };

  const pillars: any[] = Array.isArray(dna.contentPillars) ? dna.contentPillars : [];
  const pillarData = pillars.map((p) => ({
    name: String(p?.name ?? p?.pillarName ?? "").slice(0, 20),
    value: Number(p?.share ?? p?.percentage) || 0,
  }));

  const CHART_COLORS = ["#8134AF", "#DD2A7B", "#3B82F6", "#22C55E", "#F59E0B", "#8B5CF6", "#EC4899", "#10B981"];

  const growthOpp = arr(dna.growthOpportunities)[0];
  const topRisk = arr(dna.weaknesses)[0] ?? arr(dna.missedOpportunities)[0];
  const topPillar = pillars[0]?.name;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-32 pt-8 lg:pt-10">
      {/* ── Top nav row (mobile-optimized) ─────────────────────── */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" size="sm" onClick={onBack} className="w-fit gap-1 -ml-2">
          <ArrowLeft className="h-4 w-4" /> Back to Research
        </Button>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:overflow-visible sm:px-0 sm:pb-0">
          <Button size="sm" onClick={onNewResearch} className="shrink-0 gap-1">
            <Sparkles className="h-4 w-4" /> New Research
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportPdf} className="shrink-0 gap-1">
            <Download className="h-4 w-4" /> Export PDF
          </Button>
          <Button variant="outline" size="sm" onClick={onSave} className="shrink-0 gap-1">
            <Star className={cn("h-4 w-4", report?.is_saved && "fill-current text-amber-500")} />
            {report?.is_saved ? "Saved" : "Save"}
          </Button>
          <Button variant="outline" size="sm" onClick={onDelete} className="shrink-0 gap-1 text-status-error">
            <Trash2 className="h-4 w-4" /> Delete
          </Button>
        </div>
      </div>

      {/* ── HERO SUMMARY ────────────────────────────────────────── */}
      <Card className="mb-6 overflow-hidden border-border/60">
        <div className="grid gap-6 p-6 lg:grid-cols-[1fr_auto] lg:p-8">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="uppercase tracking-wide">{report.mode}</Badge>
              {report.status === "failed" ? (
                <Badge variant="outline" className="gap-1 text-rose-600 dark:text-rose-400">
                  <TriangleAlert className="h-3 w-3" /> Failed
                </Badge>
              ) : (
                <Badge variant="outline" className="gap-1 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Ready
                </Badge>
              )}
              {topPillar && <Badge variant="outline" className="gap-1"><Target className="h-3 w-3" /> {topPillar}</Badge>}
            </div>
            <h1 className="mb-3 text-3xl font-bold tracking-tight lg:text-4xl">{report.subject}</h1>
            {dna.executiveSummary && (
              <p className="max-w-3xl text-[15px] leading-relaxed text-muted-foreground">
                {dna.executiveSummary}
              </p>
            )}
            {sampleLine && (
              <p className="mt-3 text-xs text-muted-foreground">{sampleLine}</p>
            )}
            {reuse && (
              <p className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Sample reused from a scrape {hoursAgo(reuse.originalCollectedAt)}.</span>
                <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={onForceRefresh} disabled={refreshBusy}>
                  {refreshBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Fetch fresh data — {ACTION_COSTS.report} credits
                </Button>
              </p>
            )}
            <div className="mt-6 flex flex-wrap gap-2">
              <Button onClick={onGenerateCampaign} className="gap-2">
                <Rocket className="h-4 w-4" /> Generate 30-Day Campaign
              </Button>
              <Button variant="outline" onClick={onGenerateIdeas} disabled={ideasBusy} className="gap-2">
                {ideasBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {ideas.length > 0 ? `Regenerate 25 ideas — ${ACTION_COSTS.ideas} credits` : `Generate 25 ideas — ${ACTION_COSTS.ideas} credits`}
              </Button>
              {ideas.length > 0 && ideas.length < MAX_IDEAS_PER_REPORT && (
                <Button variant="outline" onClick={onAppendIdeas} disabled={ideasBusy} className="gap-2">
                  {ideasBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  Add 25 more — {ACTION_COSTS.ideas} credits
                </Button>
              )}
              {ideas.length >= MAX_IDEAS_PER_REPORT && (
                <Button variant="outline" disabled className="gap-2" title={`This report already has the maximum of ${MAX_IDEAS_PER_REPORT} ideas.`}>
                  <Plus className="h-4 w-4" /> Idea limit reached ({MAX_IDEAS_PER_REPORT})
                </Button>
              )}
            </div>
          </div>

          <OpportunityGauge score={score} />
        </div>
      </Card>

      {/* ── FAILED ANALYSIS BANNER ──────────────────────────────── */}
      {report.status === "failed" && (
        <Card className="mb-6 flex items-start gap-3 border-rose-500/40 bg-rose-500/5 p-4">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">Analysis failed</p>
            <p className="text-xs text-muted-foreground">{report.error_message ?? "Something went wrong while analyzing this report."}</p>
            {hasRawPosts ? (
              <Button size="sm" variant="outline" className="mt-3 gap-1" onClick={handleRetry} disabled={retrying}>
                {retrying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Retry analysis — {ACTION_COSTS.retry} credits, reuses the data already collected
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="mt-3 gap-1" onClick={onForceRefresh} disabled={refreshBusy}>
                {refreshBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                Run again with a fresh scrape — {ACTION_COSTS.report} credits
              </Button>
            )}
          </div>
        </Card>
      )}

      {/* ── SMALL SAMPLE CAUTION ────────────────────────────────── */}
      {sampleSize > 0 && (confidence === "low" || confidence === "very low") && report.status !== "failed" && (
        <div className="mb-6">
          <InsightCallout tone="amber" icon={TriangleAlert} title="Small sample">
            Only {sampleSize} posts were collected, so the percentages in this report are indicative only — treat them as observed tendencies in the sample, not this account's strategy.
          </InsightCallout>
        </div>
      )}

      {/* ── LIMITED DATA BANNER ─────────────────────────────────── */}
      {limited && (
        <Card className="mb-6 flex items-start gap-3 border-amber-500/40 bg-amber-500/5 p-4">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
          <div className="min-w-0">
            <p className="text-sm font-semibold">Limited data mode</p>
            <p className="text-xs text-muted-foreground">
              {report?.limited_data_reason ??
                "Some post metrics are unavailable for this account. Content ideas and hook analysis are based on niche research and profile intelligence rather than post-level data."}
            </p>
          </div>
        </Card>
      )}

      {/* ── PERFORMANCE METRIC CARDS ──────────────────────────── */}
      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          tone={engagementTone(perf?.engagementBenchmark)}
          icon={Gauge}
          label="Engagement rate"
          value={String(perf?.engagementRate ?? (limited ? "—" : "—"))}
          hint={perf?.engagementBenchmark ? capitalize(String(perf.engagementBenchmark)) : "Not available"}
        />
        <KpiCard
          tone="blue"
          icon={TrendingUp}
          label="Avg likes"
          value={numOrDash(limited ? null : perf?.avgLikesPerPost)}
          hint={postsAnalyzed ? `${postsAnalyzed} posts analyzed` : "No posts scraped"}
        />
        <KpiCard
          tone="purple"
          icon={MessageSquare}
          label="Avg comments"
          value={numOrDash(limited ? null : perf?.avgCommentsPerPost)}
          hint={perf?.avgViewsPerReel ? `${numOrDash(perf.avgViewsPerReel)} avg reel views` : undefined}
        />
        <KpiCard
          tone={Number(perf?.viralPostCount) > 0 ? "green" : "gray"}
          icon={Rocket}
          label="Viral posts"
          value={numOrDash(limited ? null : perf?.viralPostCount)}
          hint={perf?.viralThreshold ? "3× avg engagement threshold" : undefined}
          sub={postsAnalyzed ? `/ ${postsAnalyzed}` : undefined}
        />
      </div>

      {!limited && <details className="mb-8 rounded-lg border border-border p-4 text-sm">
        <summary className="cursor-pointer font-semibold">Engagement calculation & source evidence</summary>
        <p className="mt-3 break-words text-muted-foreground">{perf.engagementRateFormula}</p>
        <p className="mt-2 text-muted-foreground">Likes: {numOrDash(perf.totalLikesAnalyzed)} · Comments: {numOrDash(perf.totalCommentsAnalyzed)} · Posts: {postsAnalyzed} · Followers: {numOrDash(dna.profileSummary?.followerCount)}</p>
      </details>}
      {!limited && arr(dna.topPosts).length > 0 && <section className="mb-8">
        <SectionHead icon={TrendingUp} tone="green" title="Top posts by engagement" sub="Ranked by observed likes + comments" />
        <div className="mt-4 grid gap-3 md:grid-cols-3">{arr(dna.topPosts).map((post: any, index: number) => <Card key={post.url ?? index} className="min-w-0 p-4">
          <div className="mb-3 flex justify-between gap-2"><Badge variant="secondary">#{index+1} · {post.type}</Badge><span className="text-xs font-mono">{numOrDash(post.engagement)} interactions</span></div>
          <p className="whitespace-pre-line break-words text-sm">{String(post.caption || "Caption not available").slice(0,240)}{String(post.caption ?? "").length > 240 ? "…" : ""}</p>
          {String(post.caption ?? "").length > 240 && <details className="mt-3 text-sm"><summary className="cursor-pointer text-accent-primary">Full caption</summary><p className="mt-2 whitespace-pre-line break-words">{post.caption}</p></details>}
          <p className="mt-3 text-xs text-muted-foreground">{post.timestamp ? new Date(post.timestamp).toLocaleString("en-US", { timeZone: "UTC" }) + " UTC" : "Timestamp not available"}</p>
          {remakeSearch(post) && <Button asChild className="mt-3 min-h-11 w-full"><Link to="/create" search={remakeSearch(post) as any}><Wand2 className="h-4 w-4" />Remake this post</Link></Button>}
          {post.url && <Button asChild variant="outline" className="mt-2 min-h-11 w-full"><a href={post.url} target="_blank" rel="noreferrer">View source post <ArrowRight className="h-4 w-4" /></a></Button>}
        </Card>)}</div>
      </section>}
      {(() => {
        const top = new Set(arr(dna.topPosts).map((p: any) => p?.url));
        const all = remakeCandidates(dna), extra = all.filter(p => !top.has(p.url));
        if (!extra.length) return null;
        return <section className="mb-8" aria-label="Posts worth remaking">
          <SectionHead icon={Wand2} tone="purple" title="Posts worth remaking" sub={`Most liked, most commented and proven hooks. Remaking opens Create and breaks the post down (${ACTION_COSTS.analysis} credits; free if you analyzed it recently).`} />
          <div className="mt-4 grid gap-3 md:grid-cols-3">{extra.map(p => <Card key={p.url} className="flex min-w-0 flex-col p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">{p.labels.map(l => <Badge key={l} variant="secondary">{l}</Badge>)}<Badge variant="outline" className="capitalize">{p.kind}</Badge>{p.engagement != null && <span className="ml-auto text-xs font-mono">{numOrDash(p.engagement)} interactions</span>}</div>
            <p className="whitespace-pre-line break-words text-sm">{p.caption ? `“${p.caption}”` : "Caption not available"}</p>
            <div className="mt-auto pt-3"><Button asChild className="min-h-11 w-full"><Link to="/create" search={{ url: p.url, kind: p.kind } as any}><Wand2 className="h-4 w-4" />Remake this post</Link></Button>
            <Button asChild variant="outline" className="mt-2 min-h-11 w-full"><a href={p.url} target="_blank" rel="noreferrer">View source post <ArrowRight className="h-4 w-4" /></a></Button></div>
          </Card>)}</div>
        </section>;
      })()}
      {/* ── OPPORTUNITY + CADENCE strip ───────────────────────── */}
      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard tone="green" icon={Target} label="Opportunity" value={`${score || "—"}`} sub="/ 100"
                 hint={score >= 70 ? "High" : score >= 40 ? "Moderate" : "Low"} />
        <KpiCard tone="rose"  icon={Radar}  label="Competition"
                 value={capitalize(String(dna?.competitivePosition?.competitionLevel ?? inferCompetition(score)))}
                 hint="Supply vs demand" />
        <KpiCard tone="blue"  icon={Users}  label="Audience"
                 value={firstWord(dna?.audienceProfile?.who) || "Defined"}
                 hint={shortText(dna?.audienceProfile?.who, 40) || "—"} />
        <KpiCard tone="amber" icon={CalendarClock} label="Cadence"
                 value={limited ? "Unavailable" : firstWord(dna?.postingFrequency) || "—"}
                 hint={shortText(dna?.postingFrequency, 34)} />
      </div>

      {/* ── CONTENT FORMAT DISTRIBUTION ───────────────────────── */}
      {(fmt?.imagePercent != null || fmt?.reelPercent != null || fmt?.carouselPercent != null) && !limited && (
        <Card className="mb-8 p-5">
          <SectionHead icon={Layers3} tone="purple" title="Content format mix" sub={fmt?.formatInsight || "Format distribution across scraped posts"} />
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <FormatBar label="Image"    value={Number(fmt?.imagePercent) || 0}    color="from-blue-500 to-blue-600" />
            <FormatBar label="Reel"     value={Number(fmt?.reelPercent) || 0}     color="from-violet-500 to-pink-500" />
            <FormatBar label="Carousel" value={Number(fmt?.carouselPercent) || 0} color="from-amber-500 to-orange-500" />
          </div>
        </Card>
      )}

      {/* ── AI INSIGHTS callouts ───────────────────────────────── */}
      {(growthOpp || topRisk) && (
        <div className="mb-8 grid gap-3 lg:grid-cols-2">
          {growthOpp && (
            <InsightCallout tone="green" icon={TrendingUp} title="Biggest opportunity">
              {String(growthOpp)}
            </InsightCallout>
          )}
          {topRisk && (
            <InsightCallout tone="amber" icon={ShieldAlert} title="Biggest risk">
              {String(topRisk)}
            </InsightCallout>
          )}
        </div>
      )}

      {/* ── CHARTS ─────────────────────────────────────────────── */}
      {pillarData.length > 0 && !limited && (
        <div className="mb-8 grid gap-4 lg:grid-cols-3">
          <Card className="p-5 lg:col-span-2">
            <SectionHead icon={Layers3} tone="purple" title="Content pillar mix" sub="Share of voice by pillar" />
            <div className="mt-4 h-[260px] w-full">
              <ResponsiveContainer>
                <BarChart data={pillarData} layout="vertical" margin={{ left: 12, right: 24, top: 4, bottom: 4 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="name" width={140} tick={{ fontSize: 12 }} stroke="currentColor" className="text-muted-foreground" />
                  <Tooltip
                    cursor={{ fill: "rgba(129,52,175,0.06)" }}
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                  />
                  <Bar dataKey="value" radius={[6, 6, 6, 6]}>
                    {pillarData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
          <Card className="p-5">
            <SectionHead icon={BarChart3} tone="blue" title="Distribution" sub="Content mix by topic weight" />
            <div className="mt-4 h-[260px] w-full">
              <ResponsiveContainer>
                <PieChart>
                  <Tooltip
                    contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }}
                  />
                  <Pie data={pillarData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={90} paddingAngle={2}>
                    {pillarData.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </div>
      )}

      {/* ── COLLAPSIBLE RESEARCH SECTIONS ──────────────────────── */}
      <Accordion type="multiple" defaultValue={["exec"]} className="space-y-3">
        <SectionCard value="exec" icon={LayoutDashboard} tone="blue" title="Executive Summary"
          summary="Market snapshot, biggest opportunity, and recommended play.">
          <div className="grid gap-3 md:grid-cols-2">
            <BriefingBlock icon={Compass} tone="blue" title="Market snapshot">
              {dna.executiveSummary || "—"}
            </BriefingBlock>
            <BriefingBlock icon={TrendingUp} tone="green" title="Biggest opportunity">
              {growthOpp ?? "—"}
            </BriefingBlock>
            <BriefingBlock icon={ShieldAlert} tone="amber" title="Biggest risk">
              {topRisk ?? "—"}
            </BriefingBlock>
            <BriefingBlock icon={Rocket} tone="purple" title="Recommended play">
              {dna.storytellingStyle || dna.brandVoice || "—"}
            </BriefingBlock>
          </div>
        </SectionCard>

        <SectionCard value="audience" icon={Users} tone="blue" title="Audience Profile"
          summary={shortText(dna?.audienceProfile?.who, 100) || "Who they are and what they want."}>
          <div className="grid gap-3 md:grid-cols-2">
            <MiniCard icon={Users} tone="blue" title="Who they are">{dna?.audienceProfile?.who || "—"}</MiniCard>
            <MiniCard icon={BrainCircuit} tone="purple" title="Psychographics">{dna?.audienceProfile?.psychographics || "—"}</MiniCard>
            <MiniCard icon={Target} tone="green" title="Desires">
              <IconList items={arr(dna?.audienceProfile?.desires)} icon={CheckCircle2} tone="green" />
            </MiniCard>
            <MiniCard icon={TriangleAlert} tone="rose" title="Pain points">
              <IconList items={arr(dna?.audienceProfile?.painPoints)} icon={CircleDot} tone="rose" />
            </MiniCard>
          </div>
        </SectionCard>

        {!limited && pillars.length > 0 && <SectionCard value="pillars" icon={Layers3} tone="purple" title="Content Pillars"
          summary={`${pillars.length} strategic pillars driving this niche.`}>
          <div className="grid gap-3 md:grid-cols-2">
            {pillars.map((p, i) => (
              <div key={i} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <IconTile icon={Layers3} tone="purple" size={16} />
                    <h4 className="truncate text-sm font-semibold">{p.name}</h4>
                  </div>
                  {p.share != null && (
                    <Badge variant="outline" className="font-mono">{Math.round(Number(p.share))}%</Badge>
                  )}
                </div>
                <p className="mb-3 text-sm leading-relaxed text-muted-foreground">{p.description}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={onGenerateIdeas}>
                    <Sparkles className="h-3 w-3" /> Ideas
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={onGenerateCampaign}>
                    <KanbanIcon /> Campaign
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>}

        <SectionCard value="topics" icon={Sparkles} tone="green" title="Top Topics & Hooks"
          summary="What people are searching for and the hooks that stop the scroll.">
          <div className="grid gap-3 md:grid-cols-2">
            <MiniCard icon={Sparkles} tone="green" title="Top topics">
              <IconList
                items={arr(dna.topTopics).map((t: any) => `${t.topic} — ${t.why}`)}
                icon={ArrowRight} tone="green"
              />
            </MiniCard>
            <MiniCard icon={MousePointerClick} tone="purple" title="Common hooks">
              <ul className="space-y-2">
                {arr(dna.commonHooks).map((h: any, i: number) => (
                  <li key={i} className="rounded-md bg-muted/50 p-2 text-xs">
                    <div className="font-semibold">{h.pattern}</div>
                    <div className="italic text-muted-foreground">"{h.example}"</div>
                  </li>
                ))}
              </ul>
            </MiniCard>
          </div>
        </SectionCard>

        <SectionCard value="caption" icon={Type} tone="blue" title="Caption & Voice"
          summary="How to write and speak in this niche.">
          <div className="grid gap-3 md:grid-cols-2">
            <MiniCard icon={Type} tone="blue" title="Caption structure">
              <KV k="Length"  v={dna?.captionStructure?.typicalLength} />
              <KV k="Tone"    v={dna?.captionStructure?.tone} />
              <KV k="Opening" v={dna?.captionStructure?.openingStyle} />
              <KV k="CTA"     v={dna?.captionStructure?.ctaStyle} />
            </MiniCard>
            <MiniCard icon={MessageSquare} tone="purple" title="Brand voice">
              <p className="mb-2 text-sm text-muted-foreground">{dna.brandVoice || "—"}</p>
              <Separator className="my-2" />
              <p className="text-xs text-muted-foreground"><b className="text-foreground">Storytelling:</b> {dna.storytellingStyle || "—"}</p>
            </MiniCard>
            <MiniCard icon={MousePointerClick} tone="green" title="CTA patterns">
              <IconList items={arr(dna.ctaPatterns)} icon={ArrowRight} tone="green" />
            </MiniCard>
            <MiniCard icon={Palette} tone="purple" title="Visual style">
              <KV k="Palette"     v={dna?.visualStyle?.palette} />
              <KV k="Composition" v={dna?.visualStyle?.composition} />
              <KV k="Overlay"     v={dna?.visualStyle?.textOverlay} />
              <KV k="Edit"        v={dna?.visualStyle?.editStyle} />
            </MiniCard>
          </div>
        </SectionCard>

        <SectionCard value="cadence" icon={CalendarClock} tone="amber" title="Posting Strategy"
          summary={shortText(`${dna.postingFrequency ?? ""} ${dna.postingTimes ? "• " + dna.postingTimes : ""}`, 100) || "Cadence, timing, and engagement patterns."}>
          <div className="grid gap-3 md:grid-cols-2">
            <MiniCard icon={CalendarClock} tone="amber" title="Frequency">{dna.postingFrequency || "—"}</MiniCard>
            <MiniCard icon={CalendarClock} tone="amber" title="Best times">{dna.postingTimes || "—"}</MiniCard>
            <MiniCard icon={TrendingUp} tone="green" title="Engagement trends">{dna.engagementTrends || "—"}</MiniCard>
            <MiniCard icon={Eye} tone="blue" title="Thumbnail patterns">{dna.thumbnailPatterns || "—"}</MiniCard>
            <MiniCard icon={Share2} tone="purple" title="Most shared">{dna.mostShared || "—"}</MiniCard>
            <MiniCard icon={Bookmark} tone="purple" title="Most saved">{dna.mostSaved || "—"}</MiniCard>
          </div>
        </SectionCard>

        <SectionCard value="growth" icon={TrendingUp} tone="green" title="Growth Opportunities"
          summary={`${arr(dna.growthOpportunities).length} openings + ${arr(dna.competitiveAdvantages).length} advantages.`}>
          <div className="grid gap-3 md:grid-cols-2">
            <MiniCard icon={TrendingUp} tone="green" title="Growth opportunities">
              <IconList items={arr(dna.growthOpportunities)} icon={ArrowRight} tone="green" />
            </MiniCard>
            <MiniCard icon={ShieldCheck} tone="blue" title="Competitive advantages">
              <IconList items={arr(dna.competitiveAdvantages)} icon={CheckCircle2} tone="blue" />
            </MiniCard>
            <MiniCard icon={TriangleAlert} tone="amber" title="Weaknesses to avoid">
              <IconList items={arr(dna.weaknesses)} icon={CircleDot} tone="amber" />
            </MiniCard>
            <MiniCard icon={Lightbulb} tone="purple" title="Missed opportunities">
              <IconList items={arr(dna.missedOpportunities)} icon={Sparkles} tone="purple" />
            </MiniCard>
          </div>
        </SectionCard>
      </Accordion>

      <Accordion type="single" collapsible className="mt-8">
        <AccordionItem value="preferences" className="border-border">
          <AccordionTrigger>Creator preferences</AccordionTrigger>
          <AccordionContent><div className="grid gap-4 sm:grid-cols-2">{([
            ["goal", "Your content goal"], ["niche", "Your niche"], ["toneOfVoice", "Tone of voice"], ["keywords", "Keywords & topics (comma-separated)"],
          ] as const).map(([key, label]) => <div key={key}><Label htmlFor={`intel-${key}`}>{label}</Label><Input id={`intel-${key}`} className="mt-2" value={preferences[key]} onChange={e => setPreferences({ ...preferences, [key]: e.target.value })} /></div>)}</div></AccordionContent>
        </AccordionItem>
      </Accordion>
      {/* ── CONTENT OPPORTUNITY ENGINE ─────────────────────────── */}
      <OpportunityEngine
        ideas={ideas}
        ideasBusy={ideasBusy}
        onGenerate={onGenerateIdeas}
        onAppend={onAppendIdeas}
        onSaveIdea={handleSaveIdea}
        savedIdeas={savedIdeas}
        savingIdea={savingIdea}
        formatFilter={ideaFormatFilter}
        setFormatFilter={setIdeaFormatFilter}
        sort={ideaSort}
        setSort={setIdeaSort}
        report={report}
        onExport={handleExportPdf}
      />

      {/* ── ACTION CENTER ──────────────────────────────────────── */}
      <div className="mt-12">
        <div className="mb-4 flex items-center gap-3">
          <IconTile icon={Rocket} tone="purple" size={20} />
          <div>
            <h2 className="text-xl font-bold">Action Center</h2>
            <p className="text-sm text-muted-foreground">Turn insight into shipped content.</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <ActionCard tone="purple" icon={Rocket}       title="Generate 30-Day Campaign" desc="AI-plan a full month grounded in this research." onClick={onGenerateCampaign} />
          <ActionCard tone="green"  icon={Sparkles}     title="Generate Ideas"           desc="25 ranked ideas ready for scripting."           onClick={onGenerateIdeas} />
          <ActionCard tone="blue"   icon={Send}         title="Publishing Schedule"      desc="Push to connected accounts."                    onClick={() => toast.info("Open Publishing Center from the sidebar")} />
          <ActionCard tone="amber"  icon={Download}     title="Export PDF Report"        desc="Agency-ready deliverable."                      onClick={handleExportPdf} />
        </div>
      </div>

      {/* ── FLOATING ACTION BAR ────────────────────────────────── */}
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full border border-border bg-card/95 p-1.5 shadow-lg backdrop-blur">
          <Button size="sm" onClick={onGenerateCampaign} className="gap-1.5 rounded-full">
            <Rocket className="h-4 w-4" /> Campaign
          </Button>
          <Button size="sm" variant="ghost" onClick={onGenerateIdeas} disabled={ideasBusy} className="gap-1.5 rounded-full">
            <Sparkles className="h-4 w-4" /> Ideas
          </Button>
          <Button size="sm" variant="ghost" onClick={handleExportPdf} className="gap-1.5 rounded-full">
            <Download className="h-4 w-4" /> PDF
          </Button>
          <Button size="sm" variant="ghost" onClick={onSave} className="gap-1.5 rounded-full">
            <Star className={cn("h-4 w-4", report?.is_saved && "fill-current text-amber-500")} />
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Sub-components ────────────────────────────────────────────────

function numOrDash(n: unknown): string {
  if (n == null || n === "") return "—";
  const v = Number(n);
  if (!Number.isFinite(v)) return "—";
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return String(Math.round(v * 100) / 100);
}
function capitalize(s: string): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fmtDay(iso?: string | null): string {
  const d = new Date(iso ?? "");
  if (!Number.isFinite(d.getTime())) return "unknown date";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
function hoursAgo(iso?: string | null): string {
  const ms = Date.now() - new Date(iso ?? "").getTime();
  if (!Number.isFinite(ms) || ms < 0) return "recently";
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return "less than an hour ago";
  return h === 1 ? "1 hour ago" : `${h} hours ago`;
}
function engagementTone(bench?: string): Tone {
  const b = String(bench ?? "").toLowerCase();
  if (b.includes("above")) return "green";
  if (b.includes("below")) return "rose";
  if (b.includes("average")) return "amber";
  return "gray";
}

function FormatBar({ label, value, color }: { label: string; value: number; color: string }) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-3">
      <div className="mb-2 flex items-baseline justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="font-mono text-lg font-bold">{pct}%</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-background">
        <div className={cn("h-full rounded-full bg-gradient-to-r transition-all", color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function OpportunityGauge({ score }: { score: number }) {
  const data = [{ name: "score", value: Math.max(0, Math.min(100, score)) }];
  return (
    <div className="relative flex h-40 w-40 shrink-0 items-center justify-center self-center">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart innerRadius="72%" outerRadius="100%" data={data} startAngle={210} endAngle={-30}>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar dataKey="value" cornerRadius={12} fill="#8134AF" background={{ fill: "hsl(var(--muted))" }} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-4xl font-bold text-accent-primary">{score || 0}</span>
        <span className="text-[10px] uppercase tracking-widest text-muted-foreground">Opportunity</span>
      </div>
    </div>
  );
}

function KpiCard({
  icon, label, value, hint, sub, tone = "blue",
}: { icon: any; label: string; value: string; hint?: string; sub?: string; tone?: Tone }) {
  return (
    <Card className="group p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="mb-3 flex items-center justify-between">
        <IconTile icon={icon} tone={tone} size={16} />
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      </div>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-bold tracking-tight">{value}</span>
        {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
      </div>
      {hint && <p className="mt-1 truncate text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

function InsightCallout({
  icon: Icon, title, children, tone,
}: { icon: any; title: string; children: React.ReactNode; tone: Tone }) {
  return (
    <Card className={cn("relative overflow-hidden p-5 pl-6", `before:absolute before:inset-y-0 before:left-0 before:w-1`, {
      "before:bg-emerald-500": tone === "green",
      "before:bg-amber-500":   tone === "amber",
      "before:bg-blue-500":    tone === "blue",
      "before:bg-violet-500":  tone === "purple",
      "before:bg-rose-500":    tone === "rose",
    })}>
      <div className="mb-2 flex items-center gap-2">
        <IconTile icon={Icon} tone={tone} size={16} />
        <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">AI Insight · {title}</span>
      </div>
      <p className="text-sm leading-relaxed">{children}</p>
    </Card>
  );
}

function SectionCard({
  value, icon, title, summary, tone, children,
}: { value: string; icon: any; title: string; summary?: string; tone: Tone; children: React.ReactNode }) {
  return (
    <AccordionItem value={value} className="overflow-hidden rounded-xl border border-border bg-card">
      <AccordionTrigger className="px-5 py-4 hover:no-underline">
        <div className="flex min-w-0 items-center gap-3 text-left">
          <IconTile icon={icon} tone={tone} size={20} />
          <div className="min-w-0">
            <div className="text-sm font-semibold">{title}</div>
            {summary && <div className="truncate text-xs text-muted-foreground">{summary}</div>}
          </div>
        </div>
      </AccordionTrigger>
      <AccordionContent className="border-t border-border/60 px-5 pb-5 pt-4">
        {children}
      </AccordionContent>
    </AccordionItem>
  );
}

function SectionHead({ icon, tone, title, sub }: { icon: any; tone: Tone; title: string; sub?: string }) {
  return (
    <div className="flex items-center gap-3">
      <IconTile icon={icon} tone={tone} size={16} />
      <div>
        <div className="text-sm font-semibold">{title}</div>
        {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
      </div>
    </div>
  );
}

function BriefingBlock({
  icon, title, tone, children,
}: { icon: any; title: string; tone: Tone; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-muted/30 p-4">
      <div className="mb-2 flex items-center gap-2">
        <IconTile icon={icon} tone={tone} size={16} />
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</span>
      </div>
      <p className="text-sm leading-relaxed">{children}</p>
    </div>
  );
}

function MiniCard({
  icon, title, tone, children,
}: { icon: any; title: string; tone: Tone; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex items-center gap-2">
        <IconTile icon={icon} tone={tone} size={16} />
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      </div>
      <div className="text-sm leading-relaxed">{children}</div>
    </div>
  );
}

function IconList({ items, icon: Icon, tone }: { items: unknown[]; icon: any; tone: Tone }) {
  const arr2 = Array.isArray(items) ? items : [];
  if (arr2.length === 0) return <p className="text-sm text-muted-foreground">—</p>;
  return (
    <ul className="space-y-1.5">
      {arr2.map((x, i) => (
        <li key={i} className="flex items-start gap-2 text-sm">
          <span className={cn("mt-0.5 shrink-0 rounded-md p-0.5", TONE[tone])}>
            <Icon className="h-3 w-3" />
          </span>
          <span className="leading-relaxed">{String(x)}</span>
        </li>
      ))}
    </ul>
  );
}

function KV({ k, v }: { k: string; v?: string }) {
  if (!v) return null;
  return (
    <div className="mb-1.5 flex items-baseline gap-2 text-sm">
      <span className="w-20 shrink-0 text-xs uppercase tracking-wide text-muted-foreground">{k}</span>
      <span className="min-w-0">{v}</span>
    </div>
  );
}

// ─── Content Opportunity Engine ───────────────────────────────────

const FORMAT_META: Record<string, { icon: any; tone: Tone; label: string }> = {
  Reel:     { icon: Film,       tone: "purple", label: "Reel" },
  Carousel: { icon: Images,     tone: "blue",   label: "Carousel" },
  Image:    { icon: ImageIcon, tone: "green", label: "Image" },
  Post:     { icon: ImageIcon,  tone: "green",  label: "Post" },
  Story:    { icon: StickyNote, tone: "amber",  label: "Story" },
};
function formatMeta(f?: string) {
  const key = (f ?? "Post").trim();
  return FORMAT_META[key] ?? FORMAT_META.Post;
}

function ScoreBar({ label, value, tone }: { label: string; value: number; tone: Tone }) {
  const pct = Math.round(Math.max(0, Math.min(100, Number(value) || 0)));
  const barTone =
    tone === "green"  ? "bg-emerald-500" :
    tone === "amber"  ? "bg-amber-500"   :
    tone === "blue"   ? "bg-blue-500"    :
    tone === "purple" ? "bg-violet-500"  :
    tone === "rose"   ? "bg-rose-500"    : "bg-muted-foreground";
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between text-[10px]">
        <span className="uppercase tracking-wider text-muted-foreground">{label}</span>
        <span className="font-mono font-semibold tabular-nums">{pct}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", barTone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function ConfidenceRing({ value }: { value: number }) {
  const pct = Math.round(Math.max(0, Math.min(100, Number(value) || 0)));
  const data = [{ v: pct }];
  const color = pct >= 75 ? "#10B981" : pct >= 50 ? "#F59E0B" : "#EF4444";
  return (
    <div className="relative h-11 w-11 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <RadialBarChart innerRadius="72%" outerRadius="100%" data={data} startAngle={90} endAngle={-270}>
          <PolarAngleAxis type="number" domain={[0, 100]} tick={false} />
          <RadialBar dataKey="v" cornerRadius={8} fill={color} background={{ fill: "hsl(var(--muted))" }} />
        </RadialBarChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <span className="font-mono text-[11px] font-bold tabular-nums">{pct}</span>
      </div>
    </div>
  );
}

async function seedIntelIdea(idea: any, report: any, createFn: any, updateFn: any) {
  // Ideas saved before the Reel/Carousel/Image schema may say "Story" or
  // "Post"; map every legacy/unknown format to a Studio project type.
  const raw = String(idea.format ?? "").toLowerCase();
  const format = raw === "reel" || raw === "story" || raw === "video" ? "reel"
    : raw === "carousel" ? "carousel"
    : raw === "caption" ? "caption"
    : raw === "voiceover" ? "voiceover"
    : "image";
  const { project } = await createFn({ data: { format, title: idea.title.slice(0,200), cloneMode: "inspired", userPreferences: {
    angle: idea.description, angleConcept: idea.description, hook: idea.hook, textOverlay: idea.hook, cta: idea.cta, captionOpener: idea.caption_opener, selectedFormats: [format], researchReportId: report.id,
  } } });
  const common = { title: idea.title, concept: idea.description, textOverlay: idea.hook, caption: `${idea.caption_opener}\n\n${idea.cta}`, hashtags: idea.hashtags ?? [], cta: idea.cta, researchReportId: report.id };
  const projectData = format === "carousel" ? { ...common, hook: idea.hook, slides: [
    { index: 1, role: "hook", headline: idea.hook, body: "", visualNote: idea.description },
    { index: 2, role: "value", headline: idea.title, body: idea.description, visualNote: idea.description },
    { index: 3, role: "cta", headline: idea.cta, body: "", visualNote: "" },
  ], designBrief: { palette: "", typography: "", layout: "", mood: "", overlays: idea.hook } } : format === "reel" ? { ...common,
    visualSummary: idea.description, hook: { text: idea.hook, onScreenText: idea.hook, visualNote: idea.description, animationNote: "" },
    scenes: [], hookVariations: [], musicMood: "", directorNotes: idea.description,
  } : common;
  await updateFn({ data: { id: project.id, patch: { project_data: projectData } } });
  return { projectId: project.id, destination: format === "reel" ? "/studio/reel" : format === "carousel" ? "/studio/carousel" : "/studio/image" };
}

function IdeaCard({ idea, saved, saving, onSave, report }: { idea: any; saved: boolean; saving: boolean; onSave: () => void; report: any }) {
  const navigate = useNavigate(); const createFn = useServerFn(createProject); const updateFn = useServerFn(updateProject);
  const [opening, setOpening] = useState(false);
  async function useIdea() {
    setOpening(true);
    try { const result = await seedIntelIdea(idea, report, createFn, updateFn); navigate({ to: result.destination, search: { projectId: result.projectId } } as any); }
    catch (e) { toast.error((e as Error).message); } finally { setOpening(false); }
  }
  async function copy(value: string, label: string) { try { await navigator.clipboard.writeText(value); toast.success(`${label} copied`); } catch { toast.error("Clipboard unavailable. Select the text to copy it."); } }
  return <Card className="flex min-w-0 flex-col gap-4 rounded-lg p-4">
    <div className="flex flex-wrap items-center gap-2"><Badge variant="secondary">Idea {idea.idea_number} · {idea.format}</Badge><span className="text-xs text-muted-foreground">{idea.production_difficulty}</span></div>
    <ScoreBar label="Predicted viral score" value={idea.virality_score} tone="green" />
    <div className="flex items-center gap-3">
      <ConfidenceRing value={idea.confidence_score} />
      <p className="text-xs leading-snug text-muted-foreground">
        Confidence — computed from source-post performance and sample size, not a prediction of your results.
      </p>
    </div>
    <blockquote className="border-l-2 border-accent-primary pl-3 whitespace-pre-line break-words text-base font-semibold">{idea.hook}</blockquote>
    <p className="break-words text-sm"><b>Concept: </b>{idea.description}</p>
    <p className="break-words text-sm text-muted-foreground"><b className="text-foreground">Why it works: </b>{idea.why_it_works}</p>
    <p className="whitespace-pre-line break-words text-sm text-muted-foreground">{idea.caption_opener}</p>
    <p className="break-words text-sm"><b>CTA: </b>{idea.cta}</p>
    <span className="text-xs text-accent-primary">{idea.viral_mechanism}</span>
    <div className="mt-auto grid gap-2 sm:grid-cols-2">
      <Button asChild className="min-h-11"><Link to="/create" search={{ ideaId: idea.id } as any}><Wand2 className="h-4 w-4" />Create this</Link></Button>
      <Button className="min-h-11" variant="outline" onClick={onSave} disabled={saved || saving}><CalendarPlus className="h-4 w-4" />{saved ? "Saved to Calendar" : "Save to Calendar"}</Button>
      <Button className="min-h-11" variant="ghost" onClick={() => copy(idea.hook, "Hook")}><Copy className="h-4 w-4" />Copy Hook</Button>
      <Button className="min-h-11 whitespace-normal" variant="ghost" onClick={() => copy(idea.caption_opener, "Caption opener")}><Copy className="h-4 w-4 shrink-0" />Copy Caption Opener</Button>
    </div>
  </Card>;
}

function OpportunityEngine({ ideas, ideasBusy, onGenerate, onAppend, onSaveIdea, savedIdeas, savingIdea, formatFilter, setFormatFilter, sort, setSort, report, onExport }: {
  ideas: any[]; ideasBusy: boolean; onGenerate: () => void; onAppend: () => void; onSaveIdea: (idea: any) => void; savedIdeas: Set<string>; savingIdea: string | null;
  formatFilter: string; setFormatFilter: (v: string) => void; sort: "confidence" | "virality" | "easy"; setSort: (v: "confidence" | "virality" | "easy") => void; report: any; onExport: () => void;
}) {
  const [difficulty, setDifficulty] = useState("all"); const [category, setCategory] = useState("all"); const [minimumScore, setMinimumScore] = useState("0"); const [sending, setSending] = useState(false);
  const createFn = useServerFn(createProject); const updateFn = useServerFn(updateProject); const navigate = useNavigate();
  const filtered = ideas.filter(i => (formatFilter === "all" || i.format === formatFilter) && (category === "all" || i.category === category) && (difficulty === "all" || i.production_difficulty?.startsWith(difficulty)) && Number(i.virality_score) >= Number(minimumScore))
    .sort((a,b) => sort === "easy" ? a.difficulty_score-b.difficulty_score : sort === "confidence" ? b.confidence_score-a.confidence_score : b.virality_score-a.virality_score);
  async function sendAll() {
    setSending(true); let count = 0;
    try { for (const idea of ideas) { await seedIntelIdea(idea, report, createFn, updateFn); count++; } toast.success(`${count} Studio drafts saved`); navigate({ to: "/projects" }); }
    catch (e) { toast.error(`${count} drafts saved. ${(e as Error).message}`); } finally { setSending(false); }
  }
  const control = (label: string, value: string, onChange: (v:string)=>void, options: [string,string][]) => <Select value={value} onValueChange={onChange}><SelectTrigger aria-label={label} className="min-h-11 w-full"><SelectValue /></SelectTrigger><SelectContent>{options.map(([v,l])=><SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>;
  return <section className="mt-10">
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Content Ideas <span className="text-muted-foreground">({ideas.length} total)</span></h2><div className="flex flex-wrap gap-2">{!!ideas.length && ideas.length < MAX_IDEAS_PER_REPORT && <Button variant="outline" className="min-h-11" onClick={onAppend} disabled={ideasBusy}>{ideasBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Add 25 more — {ACTION_COSTS.ideas} credits</Button>}{ideas.length >= MAX_IDEAS_PER_REPORT && <Button variant="outline" className="min-h-11" disabled title={`This report already has the maximum of ${MAX_IDEAS_PER_REPORT} ideas.`}><Plus className="h-4 w-4" />Idea limit reached ({MAX_IDEAS_PER_REPORT})</Button>}<Button className="min-h-11" onClick={onGenerate} disabled={ideasBusy}>{ideasBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}{ideas.length ? `Regenerate 25 ideas — ${ACTION_COSTS.ideas} credits` : `Generate 25 ideas — ${ACTION_COSTS.ideas} credits`}</Button></div></div>
    {!!ideas.length && <>
      <div className="mb-5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {control("Strategy category", category, setCategory, [["all","All strategies"], ...IDEA_CATEGORIES.map(c => [c,c] as [string,string])])}
        {control("Content format", formatFilter, setFormatFilter, [["all","All formats"],["Reel","Reel"],["Carousel","Carousel"],["Image","Image"]])}
        {control("Production difficulty", difficulty, setDifficulty, [["all","All difficulties"],["easy","Easy · 30 min"],["medium","Medium · 2 hours"],["hard","Hard · half day"]])}
        {control("Minimum viral score", minimumScore, setMinimumScore, [["0","Any viral score"],["70","Viral score 70+"],["85","Viral score 85+"]])}
        {control("Sort ideas", sort, v => setSort(v as typeof sort), [["virality","Sort: viral score"],["confidence","Sort: confidence"],["easy","Sort: easiest"]])}
      </div>
      {!filtered.length && <p className="py-8 text-center text-muted-foreground">No ideas match these filters.</p>}
      <Accordion type="multiple" defaultValue={[]} className="space-y-3">{IDEA_CATEGORIES.map(cat => {
        const list = filtered.filter(i=>i.category===cat); if (!list.length) return null;
        const counts = list.reduce((m:Record<string,number>,i:any)=>({ ...m,[i.format]:(m[i.format]??0)+1 }),{}); const best = Object.entries(counts).sort((a,b)=>Number(b[1])-Number(a[1]))[0]?.[0];
        return <AccordionItem key={cat} value={cat} className="rounded-lg border border-border"><AccordionTrigger className="min-h-14 px-4 text-left"><span className="min-w-0"><span className="block font-semibold">{cat} ({list.length} ideas)</span><span className="text-xs text-muted-foreground">Best format: {best}</span></span></AccordionTrigger><AccordionContent className="px-4 pb-4"><div className="grid gap-4 lg:grid-cols-2">{list.map(idea=><IdeaCard key={idea.id} idea={idea} report={report} saved={savedIdeas.has(idea.id)} saving={savingIdea===idea.id} onSave={()=>onSaveIdea(idea)} />)}</div></AccordionContent></AccordionItem>;
      })}</Accordion>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row"><Button className="min-h-11 whitespace-normal" onClick={sendAll} disabled={sending || !ideas.length}>{sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Save all {ideas.length} as drafts</Button><Button className="min-h-11" variant="outline" onClick={onExport}><Download className="h-4 w-4" />Export as PDF</Button></div>
    </>}
  </section>;
}

function MiniStat({
  icon: Icon, label, value, suffix, tone,
}: { icon: any; label: string; value: string; suffix?: string; tone: Tone }) {
  return (
    <Card className="flex items-center gap-3 p-3">
      <IconTile icon={Icon} tone={tone} size={16} />
      <div className="min-w-0">
        <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
        <div className="flex items-baseline gap-0.5">
          <span className="text-lg font-bold tabular-nums">{value}</span>
          {suffix && <span className="text-[10px] text-muted-foreground">{suffix}</span>}
        </div>
      </div>
    </Card>
  );
}

function ActionCard({
  icon: Icon, title, desc, onClick, tone,
}: { icon: any; title: string; desc: string; onClick: () => void; tone: Tone }) {
  return (
    <button
      onClick={onClick}
      className="group flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5 text-left transition hover:-translate-y-0.5 hover:border-accent-primary/40 hover:shadow-md"
    >
      <IconTile icon={Icon} tone={tone} size={24} />
      <div>
        <div className="mb-1 flex items-center gap-1 text-sm font-semibold">
          {title}
          <ChevronRight className="h-4 w-4 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100" />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">{desc}</p>
      </div>
    </button>
  );
}

function KanbanIcon() {
  return <Layers3 className="h-3 w-3" />;
}

// ─── utils ────────────────────────────────────────────────────────
function arr(v: unknown): any[] { return Array.isArray(v) ? v : []; }
function firstWord(s?: string) { return (s ?? "").trim().split(/[\s,.]/)[0] || ""; }
function shortText(s?: string, n = 60) {
  if (!s) return "";
  return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
}
function inferCompetition(score: number) {
  if (!score) return "—";
  if (score >= 75) return "Low";
  if (score >= 50) return "Medium";
  return "High";
}
