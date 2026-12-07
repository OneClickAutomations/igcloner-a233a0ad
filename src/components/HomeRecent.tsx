import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { Coins, Film, Image as ImageIcon, LayoutGrid, Wand2 } from 'lucide-react';
import { Button } from './ui/button';
import { listContentLibrary } from '@/lib/content-library.functions';
import { listCreationDrafts } from '@/lib/creation-drafts.functions';
import { getCreditBalance } from '@/lib/credits.functions';
import { getVideoCreditBalance } from '@/lib/video-credits.functions';
import { CREDIT_BALANCE_KEY } from '@/lib/credits';
import { VIDEO_BALANCE_KEY } from '@/lib/studio-pricing';
import { STATUS_LABEL, creditSummary, isFlowDraft, libraryTab, type LibraryTab } from '@/lib/create-flow';

type Row = { key: string; title: string; format: string; tab: LibraryTab | 'rendering'; date: string; thumbnail?: string; to: '/create' | '/app' | '/library'; search: Record<string, string> };
const LABEL: Record<Row['tab'], string> = { ...STATUS_LABEL, rendering: 'Rendering' };
const TONE: Record<Row['tab'], string> = { progress: 'bg-muted text-muted-foreground', rendering: 'bg-status-warning/15 text-status-warning', ready: 'bg-status-success/15 text-status-success', published: 'bg-accent-primary/15 text-accent-primary', scheduled: 'bg-status-warning/15 text-status-warning' };

/** Home: the primary Create button, the credit balance and recent projects with their status. */
export function HomeRecent() {
  const load = useServerFn(listContentLibrary), loadDrafts = useServerFn(listCreationDrafts), planFn = useServerFn(getCreditBalance), videoFn = useServerFn(getVideoCreditBalance);
  const { data } = useQuery({ queryKey: ['content-library'], queryFn: () => load(), staleTime: 30_000 });
  const { data: drafts = [] } = useQuery({ queryKey: ['creation-drafts'], queryFn: () => loadDrafts(), staleTime: 30_000 });
  const { data: plan } = useQuery({ queryKey: CREDIT_BALANCE_KEY, queryFn: () => planFn(), staleTime: 15_000 });
  const { data: video } = useQuery({ queryKey: VIDEO_BALANCE_KEY, queryFn: () => videoFn(), staleTime: 15_000 });
  const credits = creditSummary(plan?.balance, video?.balance);
  const items = (data?.items ?? []) as any[], ids = new Set(items.map(i => i.id));
  const rows: Row[] = [
    ...(drafts as any[]).filter(d => !d.state?.projectId || !ids.has(d.state.projectId)).map((d): Row => ({ key: d.id, title: d.title || 'Untitled project', format: String(d.state?.kind ?? d.state?.format ?? 'draft'), tab: 'progress', date: d.updated_at, to: isFlowDraft(d.state) ? '/create' : '/app', search: { draftId: d.id } })),
    ...items.map((i): Row => { const d = (drafts as any[]).find(x => x.state?.projectId === i.id); const tab = libraryTab(i); const copy = i.user_preferences?.cloneMethod === 'A0' || i.user_preferences?.cloneMethod === 'A1'; const inCreate = i.format === 'film' || ((i.format === 'image' || i.format === 'carousel') && !copy);
      return { key: i.id, title: i.title, format: i.format === 'film' ? 'reel' : i.format, tab: tab === 'progress' && i.format === 'film' && i.media?.length ? 'rendering' : tab, date: i.updated_at ?? i.created_at, thumbnail: i.thumbnail || undefined, ...(d ? { to: isFlowDraft(d.state) ? '/create' as const : '/app' as const, search: { draftId: d.id } } : inCreate ? { to: '/create' as const, search: { projectId: i.id } } : { to: '/library' as const, search: { projectId: i.id } }) }; }),
  ].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 6);
  return <section aria-label="Create and recent projects" className="space-y-5">
    <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
      <Button asChild size="lg" className="h-16 justify-center gap-3 rounded-2xl text-xl font-bold"><Link to="/create"><Wand2 className="size-6"/>Create</Link></Button>
      <Link to="/settings" search={{ section: 'usage' } as any} aria-label="Credit balance" className="flex items-center gap-3 rounded-2xl border border-border bg-card px-5 py-3"><Coins className="size-6 shrink-0 text-accent-primary"/><span><span className="block text-2xl font-bold leading-tight tabular-nums">{credits.total ?? '…'} <span className="text-sm font-medium text-muted-foreground">credits</span></span><span className="block text-xs text-muted-foreground">{credits.plan ?? '…'} plan · {credits.video ?? '…'} video</span></span></Link>
    </div>
    <div>
      <div className="mb-3 flex items-center justify-between gap-3"><h2 className="text-xl font-bold">Recent projects</h2><Link to="/library" search={{}} className="text-sm font-semibold text-primary">Open Library</Link></div>
      {!data ? <p className="text-sm text-muted-foreground">Loading your projects…</p> : rows.length === 0 ? <p className="rounded-xl border border-border bg-card p-5 text-muted-foreground">No projects yet. Press Create to make your first one.</p>
        : <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{rows.map(r => <li key={r.key}><Link to={r.to} search={r.search as any} className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/50">
          <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">{r.thumbnail ? <img src={r.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover"/> : r.format === 'carousel' ? <LayoutGrid className="size-6 text-muted-foreground"/> : r.format === 'image' ? <ImageIcon className="size-6 text-muted-foreground"/> : <Film className="size-6 text-muted-foreground"/>}</span>
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{r.title}</span><span className="block text-xs capitalize text-muted-foreground">{r.format} · {new Date(r.date).toLocaleDateString()}</span></span>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[r.tab]}`}>{LABEL[r.tab]}</span></Link></li>)}</ul>}
    </div>
  </section>;
}
