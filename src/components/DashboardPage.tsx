import { useEffect, useState } from "react";
import { OnboardingDialog } from "@/components/OnboardingDialog";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { proxiedImg } from "@/lib/img-proxy";
import mascotWelcome from "@/assets/igcloner-mascot.png";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Sparkles,
  Trash2,
  ExternalLink,
  Microscope,
  Users,
  Star,
  TrendingUp,
  TrendingDown,
  Minus,
  Flame,
  Search,
  Copy,
  FolderOpen,
  ChevronRight,
  CircleHelp,
  BarChart3,
  Globe,
  Instagram,
  ArrowRight,
  Loader2,
  Smartphone,
  Wand2,
} from "lucide-react";
import { HomeRecent } from "@/components/HomeRecent";
import { StatDetails, type StatDetail } from "@/components/StatDetails";
import { HomeResearch } from "@/components/HomeResearch";
import { dismissAppInstall, isAppInstallHidden } from "@/lib/app-install";
import { ensureAnalysisThumbnails } from "@/lib/analysis-thumbs.functions";
import { listContentLibrary } from "@/lib/content-library.functions";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  activeDays,
  countPreviousMonth,
  countThisMonth,
  dailySeries,
  dashboardContent,
  type DashboardContentRow,
  monthDelta,
  type MonthDelta,
} from "@/lib/dashboard-metrics";

// Deterministic premium gradient per account handle so the fallback tile
// feels branded and consistent, not random.

function AnalysisThumb({
  src,
  postType,
  account,
}: {
  src: string | null;
  postType: string | null;
  account: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const initial = (account?.trim()?.[0] ?? "•").toUpperCase();

  if (!src || failed) {
    return (
      <div className="dashboard-thumb-fallback relative flex h-full w-full items-center justify-center">
        <span className="relative z-10 font-serif text-5xl font-semibold text-foreground">
          {initial}
        </span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={`@${account ?? ""} post`}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

interface AnalysisItem {
  id: string;
  instagram_url: string;
  post_type: string | null;
  source_account: string | null;
  performance_score: number | null;
  created_at: string | null;
  scraped_data: any;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 172800) return "Yesterday";
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function ScoreRing({ score }: { score: number }) {
  const pct = Math.round(Math.max(0, Math.min(100, score)));
  const grade = pct >= 90 ? "A" : pct >= 80 ? "B" : pct >= 70 ? "C" : pct >= 60 ? "D" : "F";
  return (
    <div className="dashboard-grade" aria-label={`Grade ${grade}, score ${pct} out of 100`} title={`Score: ${pct}/100`}>
      <span>{grade}</span>
    </div>
  );
}

export function DashboardPage() {
  return (<><OnboardingDialog /><DashboardPageInner /></>);
}

type Tone = { t1: string; t2: string };
const toneStyle = (t: Tone) => ({ "--t1": `var(--tone-${t.t1})`, "--t2": `var(--tone-${t.t2})` }) as React.CSSProperties;

// Real 14-day daily-count sparkline. Returns null for an all-zero series so
// a new account doesn't get a flat line implying data that isn't there.
function Sparkline({ data, id }: { data: number[]; id: string }) {
  if (data.length < 2 || data.every((v) => v === 0)) return null;
  const max = Math.max(...data);
  const w = 120;
  const h = 32;
  const coords = data.map((v, i) => [(i / (data.length - 1)) * w, h - (v / max) * (h - 4) - 2]);
  const line = coords.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const gid = `spark-${id}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-full" preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="var(--t1)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--t1)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w},${h} L0,${h} Z`} fill="var(--t1)" fillOpacity="0.12" />
      <path d={line} fill="none" stroke="var(--t1)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

// Delta pill: up = tone colour + up arrow, down = red + down arrow,
// flat = neutral, new = "New" badge when the previous month was zero.
function DeltaPill({ delta }: { delta: MonthDelta }) {
  if (delta.kind === "none") return null;
  // The comparison words sit beside the pill so it never outgrows a narrow card.
  const short = delta.label.replace(" vs last month", "");
  return (
    <span
      className={`dashboard-delta shrink-0 dashboard-delta-${delta.kind} inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold`}
    >
      {delta.kind === "up" && <TrendingUp className="h-3 w-3" />}
      {delta.kind === "down" && <TrendingDown className="h-3 w-3" />}
      {delta.kind === "flat" && <Minus className="h-3 w-3" />}
      {short}
    </span>
  );
}

// ── KPI tile ───────────────────────────────────────────────
function StatTile({
  icon,
  label,
  value,
  loading,
  tone,
  delta,
  series,
  id,
  onDetails,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  loading: boolean;
  tone: Tone;
  delta: MonthDelta;
  series: number[];
  id: string;
  onDetails: () => void;
}) {
  return (
    <div className="stat-card min-w-0 flex flex-col p-5 sm:p-6" style={toneStyle(tone)}>
      <div className="flex items-center gap-2">
        <span className="tone-icon flex h-9 w-9 items-center justify-center rounded-lg [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        <span className="min-w-0 flex-1 text-sm font-bold leading-snug text-foreground">{label}</span>
        <span className="dashboard-help relative shrink-0" tabIndex={0} aria-label={`About ${label}`}>
          <CircleHelp className="h-4 w-4 text-muted-foreground" />
          <span role="tooltip">{id === "analyses" ? "Completed post analyses. Open one below to decide what to recreate." : id === "clones" ? "Clones you have generated. Compare this with analyses to see how often research becomes content." : id === "saved" ? "Projects you have saved. Open Projects to continue your work." : "Days with a completed analysis in the last 30 days. Use this to track a consistent research habit."}</span>
        </span>
      </div>
      {loading ? (
        <div className="mt-2 h-8 w-16 animate-pulse rounded-md bg-muted" />
      ) : (
        <p className="mt-2 text-3xl font-semibold leading-none tabular-nums sm:mt-3 sm:text-4xl">
          {value.toLocaleString()}
        </p>
      )}
      <p className="mt-2 text-sm text-muted-foreground">{id === "analyses" ? "Your completed post intelligence." : id === "clones" ? "Original content from your research." : id === "saved" ? "Projects ready to pick up again." : "Your research habit over 30 days."}</p>
      {(delta.kind !== "none" || series.some((v) => v > 0)) ? (
      <div className="dashboard-stat-trend mt-3 flex items-center gap-3">
        <DeltaPill delta={delta} />
        {delta.label.endsWith(" vs last month") && <span className="text-xs text-muted-foreground">vs last month</span>}
        <div className="min-w-0 flex-1">
          <Sparkline data={series} id={id} />
        </div>
      </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">All time</p>
      )}
      <Button variant="link" onClick={onDetails} className="dashboard-detail mt-auto h-auto justify-start p-0 pt-3">View details <ArrowRight className="h-4 w-4" /></Button>
    </div>
  );
}

// Format-specific color for trending items.
function formatTone(sub?: string): string {
  const s = (sub ?? "").toLowerCase();
  if (s.includes("reel") || s.includes("video")) return "var(--tone-blue)";
  if (s.includes("carousel")) return "var(--tone-amber)";
  if (s.includes("story")) return "var(--tone-teal)";
  return "var(--tone-pink)";
}


const TYPE_BADGE: Record<string, string> = {
  reel: "var(--tone-blue)",
  video: "var(--tone-blue)",
  carousel: "var(--tone-amber)",
  sidecar: "var(--tone-amber)",
};

function DashboardPageInner() {
  const navigate = useNavigate();
  const { user } = getRouteApi("/_authenticated").useRouteContext();
  const [showGetApp, setShowGetApp] = useState(false);
  const [detailId, setDetailId] = useState<"analyses" | "clones" | "saved" | "active" | null>(null);
  useEffect(() => {
    const update = () => setShowGetApp(!isAppInstallHidden(user.user_metadata));
    const onInstalled = () => {
      try { dismissAppInstall(localStorage); } catch {}
      setShowGetApp(false);
    };
    const displayMode = window.matchMedia("(display-mode: standalone)");
    update();
    window.addEventListener("storage", update);
    window.addEventListener("appinstalled", onInstalled);
    displayMode.addEventListener("change", update);
    return () => {
      window.removeEventListener("storage", update);
      window.removeEventListener("appinstalled", onInstalled);
      displayMode.removeEventListener("change", update);
    };
  }, [user.user_metadata]);
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [heroUrl, setHeroUrl] = useState("");
  const [openingAnalysis, setOpeningAnalysis] = useState(false);
  const [firstName, setFirstName] = useState<string>("");
  const [stats, setStats] = useState({ posts: 0, clones: 0, saved: 0 });
  const [contentRows, setContentRows] = useState<{ generated: DashboardContentRow[]; saved: DashboardContentRow[] }>({ generated: [], saved: [] });
  const loadLibrary = useServerFn(listContentLibrary);
  // created_at dates per metric, used for real deltas and sparklines.
  const [dates, setDates] = useState<{ analyses: string[]; clones: string[]; saved: string[] }>({
    analyses: [],
    clones: [],
    saved: [],
  });
  const cacheThumbsFn = useServerFn(ensureAnalysisThumbnails);
  const [cachedThumbs, setCachedThumbs] = useState<Record<string, string | null>>({});

  useEffect(() => {
    loadAnalyses();
  }, []);

  async function loadAnalyses() {
    setLoading(true);
    const uid = user.id;

    const meta: any = user.user_metadata ?? {};
    const rawName: string =
      meta.full_name || meta.name || user.email?.split("@")[0] || "";
    if (rawName) setFirstName(rawName.split(" ")[0].replace(/^\w/, (c) => c.toUpperCase()));

    let result;
    try {
      result = await queryClient.fetchQuery({
        queryKey: ["dashboard-analyses", uid],
        staleTime: 30_000,
        queryFn: async () => {
          const [analysisRes, clonesRes, savedRes, draftRes, library] = await Promise.all([
            supabase
      .from("analyses")
      .select("id, instagram_url, post_type, source_account, performance_score, created_at, scraped_data, analysis_status")
      .eq("user_id", uid)
      // Failed runs are hidden; in-progress runs show with an "Analyzing" chip.
      .neq("analysis_status", "failed")
      .order("created_at", { ascending: false }),
            supabase.from("clones").select("id, created_at, analysis_id, hook").eq("user_id", uid),
            supabase.from("saved_projects").select("id, created_at, analysis_id, title").eq("user_id", uid),
            supabase.from("creation_drafts").select("id, title, updated_at, state").eq("user_id", uid),
            queryClient.fetchQuery({ queryKey: ['dashboard-library', uid], queryFn: () => loadLibrary(), staleTime: 30_000 }),
          ]);
          if (analysisRes.error) throw analysisRes.error;
          if (clonesRes.error) throw clonesRes.error;
          if (savedRes.error) throw savedRes.error;
          if (draftRes.error) throw draftRes.error;
          return { data: analysisRes.data, clonesRes, savedRes, draftRes, library };
        },
      });
    } catch {
      toast.error("Failed to load analyses");
      setLoading(false);
      return;
    }
    const { data, clonesRes, savedRes, draftRes, library } = result;


    setAnalyses(data || []);

    // Cache IG thumbnails to our own bucket so they don't disappear when
    // Instagram's signed URLs expire. Fire-and-forget; UI still renders.
    const ids = (data ?? []).slice(0, 12).map((a: any) => a.id);
    if (ids.length > 0) {
      cacheThumbsFn({ data: { ids } })
        .then((res: any) => setCachedThumbs((prev) => ({ ...prev, ...(res?.thumbnails ?? {}) })))
        .catch(() => {});
    }

    // Select created_at (not head-only counts) so deltas and sparklines are real.

    const readyRows = (data ?? []).filter((a: any) => a.analysis_status === "ready");
    const analysisDates = readyRows.map((a) => a.created_at).filter(Boolean) as string[];
    const content = dashboardContent(clonesRes.data ?? [], savedRes.data ?? [], library.items, draftRes.data ?? []);
    setContentRows(content);
    const cloneDates = content.generated.flatMap(c => c.date ? [c.date] : []);
    const savedDates = content.saved.flatMap(s => s.date ? [s.date] : []);
    setDates({ analyses: analysisDates, clones: cloneDates, saved: savedDates });

    setStats({
      posts: readyRows.length,
      clones: content.generated.length,
      saved: content.saved.length,
    });
    setLoading(false);
  }

  async function deleteAnalysis(id: string) {
    if (!confirm("Delete this analysis and its clones?")) return;
    const { error } = await supabase.from("analyses").delete().eq("id", id);
    if (error) toast.error("Failed to delete");
    else {
      toast.success("Deleted");
      await queryClient.invalidateQueries({ queryKey: ["dashboard-analyses", user.id] });
      loadAnalyses();
    }
  }

  // ── Real KPI metrics ─────────────────────────────────────
  const now = new Date();
  const analysesDelta = monthDelta(countThisMonth(dates.analyses, now), countPreviousMonth(dates.analyses, now));
  const clonesDelta = monthDelta(countThisMonth(dates.clones, now), countPreviousMonth(dates.clones, now));
  const savedDelta = monthDelta(countThisMonth(dates.saved, now), countPreviousMonth(dates.saved, now));
  // Tile 4: "Active Days" — distinct days with ≥1 analysis in the last 30,
  // compared against the 30 days before that (a like-for-like window).
  const activeNow = activeDays(dates.analyses, 30, now);
  const priorStart = new Date(now);
  priorStart.setDate(priorStart.getDate() - 60);
  const activePrev = activeDays(
    dates.analyses.filter((iso) => new Date(iso) < new Date(now.getTime() - 30 * 86400000)),
    30,
    priorStart,
  );
  const activeDelta = monthDelta(activeNow, activePrev);

  const spark = {
    analyses: dailySeries(dates.analyses, 14, now),
    clones: dailySeries(dates.clones, 14, now),
    saved: dailySeries(dates.saved, 14, now),
  };

  // Chart: analyses per day, last 30 days, zero days included.
  const chartSeries = dailySeries(dates.analyses, 30, now);
  const chartData = chartSeries.map((count, i) => {
    const d = new Date(now);
    d.setDate(d.getDate() - (29 - i));
    return { day: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }), count };
  });

  // ── What "View details" opens for each number ─────────────
  const dayRows = (list: string[], word: string) => {
    const byDay = new Map<string, number>();
    for (const iso of [...list].sort().reverse()) {
      const k = new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
      byDay.set(k, (byDay.get(k) ?? 0) + 1);
    }
    return [...byDay.entries()].slice(0, 6).map(([day, n]) => ({ key: day, title: day, sub: `${n} ${word}${n === 1 ? "" : "s"}` }));
  };
  const monthPeriods = (list: string[]): StatDetail["periods"] => [
    { label: "This month", value: countThisMonth(list, now) },
    { label: "Last month", value: countPreviousMonth(list, now) },
  ];
  const closeDetail = () => setDetailId(null);
  const projectDetails = (rows: DashboardContentRow[]): StatDetail['rows'] => rows.slice(0, 6).map(r => ({
    key: r.key, title: r.title, sub: `${r.format} · ${timeAgo(r.date)}`, ...(r.thumbnail ? { thumb: r.thumbnail } : {}),
    onOpen: () => {
      closeDetail();
      if (r.draftId) navigate({ to: r.guided ? '/create' : '/app', search: { draftId: r.draftId } });
      else if (r.projectId) navigate({ to: '/library', search: { projectId: r.projectId } });
      else if (r.analysisId) navigate({ to: '/app', search: { analysisId: r.analysisId } });
    },
  }));
  const detail: StatDetail | null =
    detailId === "analyses" ? {
      title: "Posts Analyzed", value: stats.posts, summary: "Every post you have broken down so far.",
      periods: monthPeriods(dates.analyses), pill: <DeltaPill delta={analysesDelta} />,
      series: chartSeries, seriesLabel: "Last 30 days", listTitle: "Latest posts",
      rows: analyses.filter((a) => (a as any).analysis_status === "ready").slice(0, 6).map((a) => ({
        key: a.id, title: `@${a.source_account || "unknown"}`,
        sub: `${a.post_type || "Post"} · ${timeAgo(a.created_at)}`,
        thumb: cachedThumbs[a.id] ?? proxiedImg(a.scraped_data?.displayUrl || a.scraped_data?.thumbnailUrl),
        onOpen: () => { closeDetail(); navigate({ to: "/app", search: { analysisId: a.id } }); },
      })),
      emptyText: "No posts analyzed yet. Paste a link above to start.",
      action: { label: "Analyze a new post", onClick: () => { closeDetail(); navigate({ to: "/create" }); } },
    } : detailId === "clones" ? {
      title: "Clones Generated", value: stats.clones, summary: "Your generated copy, images, carousels and reels, including content made in Create.",
      periods: monthPeriods(dates.clones), pill: <DeltaPill delta={clonesDelta} />,
      series: dailySeries(dates.clones, 30, now), seriesLabel: "Last 30 days", listTitle: "Latest content",
      rows: projectDetails(contentRows.generated),
      emptyText: "Nothing made yet. Open a post and press Create.",
      action: { label: "See everything in Library", onClick: () => { closeDetail(); navigate({ to: "/library" }); } },
    } : detailId === "saved" ? {
      title: "Saved Projects", value: stats.saved, summary: "Your saved posts, projects and Create drafts. A project and its draft count once.",
      periods: monthPeriods(dates.saved), pill: <DeltaPill delta={savedDelta} />,
      series: dailySeries(dates.saved, 30, now), seriesLabel: "Last 30 days", listTitle: "Latest projects",
      rows: projectDetails(contentRows.saved),
      emptyText: "No saved projects yet. Press Create to start one.",
      action: { label: "Open Library", onClick: () => { closeDetail(); navigate({ to: "/library" }); } },
    } : detailId === "active" ? {
      title: "Active Days", value: activeNow, summary: "Days in the last 30 on which you analyzed at least one post.",
      periods: [{ label: "Last 30 days", value: activeNow }, { label: "30 days before", value: activePrev }],
      pill: <DeltaPill delta={activeDelta} />,
      series: chartSeries, seriesLabel: "Posts per day", listTitle: "Your latest active days",
      rows: dayRows(dates.analyses, "post"),
      emptyText: "No active days yet. Analyze a post to start your streak.",
      action: { label: "Analyze a post today", onClick: () => { closeDetail(); navigate({ to: "/create" }); } },
    } : null;

  return (
    <div className="dashboard-screen min-h-full">
      <StatDetails detail={detail} onClose={closeDetail} />
      {/* Ambient colour clouds behind the whole dashboard (landing-page blob treatment) */}

      {/* Ambient gradient wash behind the header */}
      <div className="relative">


        <div className="relative mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8">
          <div className="mb-5 flex items-center gap-3">
            <span className="dashboard-heading-icon"><BarChart3 className="h-5 w-5" /></span>
            <div><h2 className="text-xl font-bold">Home</h2><p className="text-sm text-muted-foreground">Welcome back{firstName ? `, ${firstName}` : ""}</p></div>
            <div className="ml-auto flex shrink-0 flex-col-reverse items-end gap-2 sm:flex-row sm:items-center">
            {showGetApp && <Button asChild variant="link" className="shrink-0 gap-2 px-0">
              <Link to="/get-app" search={{ manual: true }}><Smartphone className="h-4 w-4" />Get the App</Link>
            </Button>}
            <Button asChild size="sm" className="shrink-0 gap-2 px-4">
              <Link to="/create"><Wand2 className="size-4" />Create</Link>
            </Button>
            </div>
          </div>
          <header className="dashboard-hero">
            <div className="dashboard-hero-copy">
              <h1><span>Steal the Strategy.</span><span>Not the Content.</span></h1>
              <p className="dashboard-hero-subline">Turn any Instagram or Facebook URL into powerful content intelligence.</p>
              <form className="dashboard-url" onSubmit={async (event) => {
                event.preventDefault();
                if (openingAnalysis) return;
                if (!heroUrl.trim()) { navigate({ to: "/create" }); return; }
                setOpeningAnalysis(true);
                try { await navigate({ to: "/create", search: { url: heroUrl.trim().slice(0, 600) } }); }
                catch (error) { toast.error(error instanceof Error ? error.message : "Could not open your post. Please try again."); }
                finally { setOpeningAnalysis(false); }
              }}>
                <Globe className="h-5 w-5 shrink-0" aria-hidden="true" />
                <input aria-label="Instagram or Facebook URL" placeholder="Paste an Instagram or Facebook URL…" value={heroUrl} onChange={event => setHeroUrl(event.target.value)} />
                <Button type="submit" className="dashboard-analyze" disabled={openingAnalysis}>
                  {openingAnalysis ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Analyze <ArrowRight className="h-4 w-4" /></>}
                </Button>
              </form>
            </div>
            <div className="dashboard-hero-art" aria-hidden="true">
              <div className="dashboard-stage-light dashboard-stage-light-warm" />
              <div className="dashboard-stage-light dashboard-stage-light-purple" />
              <Instagram className="dashboard-camera" strokeWidth={1} />
              <img src={mascotWelcome} alt="" />
            </div>
          </header>

          {/* ── KPI band ────────────────────────────────────── */}
          <section className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <StatTile
              icon={<Search className="h-5 w-5" />}
              tone={{ t1: "purple", t2: "indigo" }} delta={analysesDelta} series={spark.analyses} id="analyses" onDetails={() => setDetailId("analyses")}
              label="Posts Analyzed"
              value={stats.posts}
              loading={loading}
            />
            <StatTile
              icon={<Copy className="h-5 w-5" />}
              tone={{ t1: "pink", t2: "rose" }} delta={clonesDelta} series={spark.clones} id="clones" onDetails={() => setDetailId("clones")}
              label="Clones Generated"
              value={stats.clones}
              loading={loading}
            />
            <StatTile
              icon={<FolderOpen className="h-5 w-5" />}
              tone={{ t1: "purple", t2: "violet" }} delta={savedDelta} series={spark.saved} id="saved" onDetails={() => setDetailId("saved")}
              label="Saved Projects"
              value={stats.saved}
              loading={loading}
            />
            <StatTile
              icon={<Flame className="h-5 w-5" />}
              tone={{ t1: "amber", t2: "orange" }} delta={activeDelta} series={spark.analyses} id="active" onDetails={() => setDetailId("active")}
              label="Active Days"
              value={activeNow}
              loading={loading}
            />
          </section>

          {/* ── Main two-column area ────────────────────────── */}
          <div className="mt-6 grid items-start gap-6 lg:grid-cols-3 [&>*]:min-w-0">
            {/* Recent analyses */}
            <div className="space-y-6 lg:col-span-2">
            <HomeRecent />
            {/* ── Analyses chart (last 30 days) ───────────────── */}
            <section className="dash-card p-5" style={toneStyle({ t1: "purple", t2: "pink" })}>
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-3"><span className="tone-icon flex h-9 w-9 items-center justify-center rounded-lg"><BarChart3 className="h-5 w-5" /></span><div><h2 className="text-lg font-bold">Analysis activity</h2><p className="text-sm text-muted-foreground">Your last 30 days</p></div></div>
                {!loading && stats.posts > 0 && (
                  <span className="text-xs font-medium text-muted-foreground">
                    {chartSeries.reduce((a, b) => a + b, 0)} in window
                  </span>
                )}
              </div>
              {loading ? (
                <div className="h-48 animate-pulse rounded-xl bg-muted" />
              ) : stats.posts === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-border text-center">
                  <TrendingUp className="mb-2 h-5 w-5 text-muted-foreground" />
                  <p className="text-sm font-medium">No analyses yet</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Your daily analysis activity will appear here once you analyze your first post.
                  </p>
                </div>
              ) : (
                <div className="h-48 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -18 }}>
                      <defs>
                        <linearGradient id="analysesFill" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor="var(--tone-purple)" stopOpacity={0.35} />
                          <stop offset="100%" stopColor="var(--tone-pink)" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="day"
                        tickLine={false}
                        axisLine={false}
                        interval="preserveStartEnd"
                        minTickGap={40}
                        tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                      />
                      <YAxis
                        allowDecimals={false}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                      />
                      <Tooltip
                        cursor={{ stroke: "var(--tone-purple)", strokeOpacity: 0.3 }}
                        contentStyle={{
                          background: "var(--card)",
                          border: "1px solid var(--border)",
                          borderRadius: "0.75rem",
                          fontSize: 12,
                          color: "var(--foreground)",
                        }}
                        labelStyle={{ color: "var(--muted-foreground)" }}
                      />
                      <Area
                        type="monotone"
                        dataKey="count"
                        name="Analyses"
                        stroke="var(--tone-purple)"
                        strokeWidth={2.5}
                        fill="var(--dash-chart-fill)"
                        dot={false}
                        activeDot={{ r: 4, fill: "var(--tone-pink)", stroke: "var(--card)", strokeWidth: 2 }}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </section>
              <div>
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-bold tracking-tight">Recent <span className="gradient-text-tone">Analyses</span></h2>
                {analyses.length > 0 && (
                  <Button
                    variant="ghost"
                    onClick={() => navigate({ to: "/projects" })}
                    className="inline-flex items-center gap-1 text-sm font-medium text-accent-primary"
                  >
                    View projects <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              {loading ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="animate-pulse rounded-2xl border border-border bg-card p-4"
                    >
                      <div className="mb-3 aspect-[4/3] rounded-lg bg-muted" />
                      <div className="mb-2 h-4 w-24 rounded bg-muted" />
                      <div className="h-3 w-16 rounded bg-muted" />
                    </div>
                  ))}
                </div>
              ) : analyses.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/40 py-16 text-center">
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl gradient-accent shadow-ig">
                    <Sparkles className="h-6 w-6 text-primary-foreground" />
                  </div>
                  <h3 className="text-base font-bold">No analyses yet</h3>
                  <p className="mt-1 max-w-xs text-sm text-muted-foreground">
                    Paste an Instagram URL to break down its Content DNA and generate your first
                    clones.
                  </p>
                  <Button
                    onClick={() => navigate({ to: "/app" })}
                    className="mt-5 gap-2 border-0 text-primary-foreground"
                  >
                    <Sparkles className="h-4 w-4" /> Analyze Now
                  </Button>
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {analyses.slice(0, 6).map((a) => {
                    const raw = a.scraped_data?.displayUrl || a.scraped_data?.thumbnailUrl;
                    const t = cachedThumbs[a.id] ?? proxiedImg(raw);
                    return (
                      <div
                        key={a.id}
                        style={toneStyle({ t1: "purple", t2: "pink" })}
                        className="dash-card group flex flex-col transition-all duration-200 hover:-translate-y-1 hover:shadow-ig-hover"
                      >
                        <div className="relative aspect-video overflow-hidden bg-muted">
                          <AnalysisThumb src={t} postType={a.post_type} account={a.source_account} />
                          <span className="dashboard-type absolute left-2 top-2 rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wide" style={{ background: TYPE_BADGE[(a.post_type || "post").toLowerCase()] ?? "var(--tone-pink)" }}>
                            {a.post_type || "Post"}
                          </span>
                          <div className="absolute right-2 top-2">
                            {(a as any).analysis_status === "processing" ? (
                              <span className="dashboard-pending rounded-full px-2 py-1 text-xs font-bold">Analyzing…</span>
                            ) : (
                              <div className="dashboard-score-wrap rounded-full p-0.5">
                                <ScoreRing score={a.performance_score ?? 0} />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-1 flex-col gap-3 p-4">
                          <div className="min-w-0"><p className="truncate text-base font-bold">@{a.source_account || "unknown"}</p><p className="text-sm text-muted-foreground">{timeAgo(a.created_at)}</p></div>
                          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
                            <Button
                              size="sm"
                              className="workspace-card-action gap-1.5"
                              onClick={() => navigate({ to: "/app", search: { analysisId: a.id } })}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              Open
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="shrink-0 text-status-error hover:bg-status-error/10 hover:text-status-error"
                              onClick={() => deleteAnalysis(a.id)}
                              aria-label="Delete analysis"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              </div>
            </div>

            {/* Research: watchlist, latest report and top ideas */}
            <aside className="space-y-4">
              <HomeResearch />
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
