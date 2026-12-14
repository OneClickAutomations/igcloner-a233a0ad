import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { ensureAnalysisThumbnails } from '@/lib/analysis-thumbs.functions';
import { listContentLibrary } from '@/lib/content-library.functions';
import { listCreationDrafts } from '@/lib/creation-drafts.functions';
import { STATUS_LABEL, isFlowDraft, libraryTab, type LibraryTab } from '@/lib/create-flow';

type Row = { key: string; title: string; format: string; tab: LibraryTab | 'rendering'; date: string; note?: string | null; thumbnail?: string; analysisId?: string; to: '/create' | '/app' | '/library'; search: Record<string, string> };
const LABEL: Record<Row['tab'], string> = { ...STATUS_LABEL, rendering: 'Rendering' };
const TONE: Record<Row['tab'], string> = { progress: 'bg-muted-foreground', rendering: 'bg-status-warning', ready: 'bg-status-success', published: 'bg-accent-primary', scheduled: 'bg-status-warning' };

/** Recent projects and saved progress, displayed below the dashboard introduction. */
export function HomeRecent() {
  const load = useServerFn(listContentLibrary), loadDrafts = useServerFn(listCreationDrafts);
  const { data } = useQuery({ queryKey: ['content-library'], queryFn: () => load(), staleTime: 30_000, refetchInterval: query => query.state.data?.items.some((i: { rendering?: boolean }) => i.rendering) ? 8000 : false });
  const { data: drafts = [] } = useQuery({ queryKey: ['creation-drafts'], queryFn: () => loadDrafts(), staleTime: 30_000 });
  const items = (data?.items ?? []) as any[], ids = new Set(items.map(i => i.id));
  const rows: Row[] = [
    ...(drafts as any[]).filter(d => !d.state?.projectId || !ids.has(d.state.projectId)).map((d): Row => ({ key: d.id, title: d.title || 'Untitled project', format: String(d.state?.kind ?? d.state?.format ?? 'draft'), tab: 'progress', date: d.updated_at, analysisId: d.state?.analysisId || undefined, to: isFlowDraft(d.state) ? '/create' : '/app', search: { draftId: d.id } })),
    ...items.map((i): Row => { const d = (drafts as any[]).find(x => x.state?.projectId === i.id); const tab = libraryTab(i); const copy = i.user_preferences?.cloneMethod === 'A0' || i.user_preferences?.cloneMethod === 'A1'; const inCreate = i.format === 'film' || ((i.format === 'image' || i.format === 'carousel') && !copy);
      return { key: i.id, title: i.title, format: i.format === 'film' ? 'reel' : i.format, tab: tab === 'progress' && i.rendering === true ? 'rendering' : tab, note: i.renderNote, date: i.updated_at ?? i.created_at, thumbnail: i.thumbnail || undefined, analysisId: i.analysis_id || d?.state?.analysisId || undefined, ...(d ? { to: isFlowDraft(d.state) ? '/create' as const : '/app' as const, search: { draftId: d.id } } : inCreate ? { to: '/create' as const, search: { projectId: i.id } } : { to: '/library' as const, search: { projectId: i.id } }) }; }),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6);
  // A project with nothing made yet shows the post it came from, so every tile is a real picture.
  const sourceIds = [...new Set(rows.filter(r => !r.thumbnail && r.analysisId).map(r => r.analysisId as string))].sort();
  const thumbs = useServerFn(ensureAnalysisThumbnails);
  const { data: sources } = useQuery({ queryKey: ['home-recent-sources', sourceIds], queryFn: () => thumbs({ data: { ids: sourceIds } }), enabled: sourceIds.length > 0, staleTime: 3_600_000 });
  const picture = (r: Row) => r.thumbnail || (r.analysisId ? (sources as any)?.thumbnails?.[r.analysisId] : undefined) || undefined;
  return <section aria-label="Recent projects" className="space-y-5">
    <div>
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Recent projects</h2><Link to="/library" search={{}} className="text-sm font-semibold text-primary">Open Library</Link></div>
      {!data ? <p className="text-sm text-muted-foreground">Loading your projects…</p> : rows.length === 0 ? <p className="rounded-xl border border-border bg-card p-5 text-muted-foreground">No projects yet. Press Create to make your first one.</p>
        : <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{rows.map(r => { const src = picture(r); return <li key={r.key}><Link to={r.to} search={r.search as any} className="group block overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/50">
          <span className="relative block aspect-[4/5] overflow-hidden bg-muted">
            {src ? <img src={src} alt={r.title} loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"/>
              : <span className="flex h-full w-full items-end p-3 text-left text-lg font-bold leading-tight text-foreground/70">{r.title}</span>}
            <span className="absolute left-2 top-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/90 px-2.5 py-1 text-xs font-semibold text-foreground backdrop-blur"><span className={`size-1.5 rounded-full ${TONE[r.tab]}`}/>{r.tab === 'rendering' && r.note ? r.note : LABEL[r.tab]}</span>
          </span>
          <span className="block p-3"><span className="block truncate font-semibold">{r.title}</span><span className="block text-sm capitalize text-muted-foreground">{r.format} · {new Date(r.date).toLocaleDateString()}</span></span></Link></li>; })}</ul>}
    </div>
  </section>;
}
