import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Microscope, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getResearchDashboard } from '@/lib/research.functions';

/** Home's small Research card: watchlist, latest report and the top three ideas, with one way to run a new report. */
export function HomeResearch() {
  const load = useServerFn(getResearchDashboard);
  const { data } = useQuery({ queryKey: ['research-watchlist'], queryFn: () => load(), staleTime: 30_000 });
  const latest = data?.recent[0], watch = (data?.watchlist ?? []).slice(0, 4), ideas = (data?.trending ?? []).slice(0, 3);
  const row = 'flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-accent-primary/8';
  const label = 'mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground';
  return <section aria-label="Research" className="dash-card space-y-5 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
      <div className="flex min-w-0 items-center gap-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent-primary/15 text-accent-primary"><Microscope className="size-4"/></span><h2 className="text-lg font-bold">Research</h2></div>
      <Button asChild size="sm" className="cta-glow [animation:none] border-0 text-primary-foreground"><Link to="/research" search={{}}><Sparkles className="size-4"/>Run new report</Link></Button>
    </div>
    {!data ? <p className="text-sm text-muted-foreground">Loading your research…</p> : <>
      <div><p className={label}>Latest report</p>
        {latest ? <Link to="/research" search={{ reportId: latest.id }} className={row}><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{latest.subject}</span><span className="block text-xs capitalize text-muted-foreground">{latest.mode} · {latest.status}{latest.opportunity_score != null ? ` · score ${latest.opportunity_score}` : ''}</span></span><ChevronRight className="size-4 shrink-0 text-muted-foreground"/></Link>
          : <p className="px-2 text-sm text-muted-foreground">No reports yet. Analyze a competitor, a niche or a topic.</p>}
      </div>
      <div><p className={label}>Competitor watchlist</p>
        {watch.length ? <ul>{watch.map(c => <li key={c.id}><Link to="/research" search={c.last_report_id ? { reportId: c.last_report_id } : { competitor: c.handle }} className={row}><span className="min-w-0 flex-1 truncate font-semibold">@{c.handle}</span><span className="shrink-0 text-xs text-muted-foreground">{c.last_report_id ? 'Open report' : 'Run report'}</span></Link></li>)}</ul>
          : <p className="px-2 text-sm text-muted-foreground">Add competitors on the Research page to keep an eye on them.</p>}
      </div>
      <div><p className={label}>Top ideas</p>
        {ideas.length ? <ul>{ideas.map(i => <li key={i.id}><Link to="/create" search={{ ideaId: i.id }} className={row}><span className="min-w-0 flex-1"><span className="block truncate font-semibold">{i.title}</span><span className="block text-xs text-muted-foreground">{i.format} · {i.confidence_score}% confidence</span></span><span className="shrink-0 text-xs font-semibold text-accent-primary">Create this</span></Link></li>)}</ul>
          : <p className="px-2 text-sm text-muted-foreground">Ideas appear here after you write them in a report.</p>}
      </div>
    </>}
  </section>;
}
