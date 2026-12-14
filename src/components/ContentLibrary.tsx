import { Link } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Film, Image, LayoutGrid, FolderOpen, Wand2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { listContentLibrary } from '@/lib/content-library.functions';
import { listCreationDrafts } from '@/lib/creation-drafts.functions';
import { LIBRARY_TABS, STATUS_LABEL, isFlowDraft, libraryTab, stepLabel, type FlowState, type LibraryTab } from '@/lib/create-flow';
import { ReviewAndPublish } from './ReviewAndPublish';
import { Route } from '@/routes/_authenticated/library';

type Card = { key: string; title: string; format: string; tab: LibraryTab; date: string; thumbnail?: string; video?: string; step?: string; rendering?: boolean; renderNote?: string | null; open: { to: '/create' | '/app' | '/library'; search: Record<string, string> }; detailsId?: string; source?: { url: string; account?: string } };

export function ContentLibrary() {
  const { projectId, tab: tabParam } = Route.useSearch();
  const load = useServerFn(listContentLibrary), loadDrafts = useServerFn(listCreationDrafts);
  const { data, error } = useQuery({ queryKey: ['content-library'], queryFn: () => load(), refetchInterval: query => query.state.data?.items.some((i: { rendering?: boolean }) => i.rendering) ? 8000 : false });
  const { data: drafts = [] } = useQuery({ queryKey: ['creation-drafts'], queryFn: () => loadDrafts() });
  const [query, setQuery] = useState(''), [type, setType] = useState('all');
  const [tab, setTab] = useState<LibraryTab>(LIBRARY_TABS.some(t => t.id === tabParam) ? tabParam as LibraryTab : 'progress');
  const item = data?.items.find((i: any) => i.id === projectId);
  const editPath = item?.format === 'film' ? '/studio/inspiration' : item?.user_preferences?.cloneMethod === 'A0' || item?.user_preferences?.cloneMethod === 'A1' ? '/studio/copy' : item?.format === 'carousel' ? '/studio/carousel' : item?.format === 'image' ? '/studio/image' : '/studio/reel';
  // Every item opens back into Create at the step it stopped on; older kinds of project keep their own editor.
  const draftFor = (id: string) => (drafts as any[]).find(d => d.state?.projectId === id);
  const openFor = (i: any): Card['open'] => {
    const d = draftFor(i.id);
    if (d) return { to: isFlowDraft(d.state) ? '/create' : '/app', search: { draftId: d.id } };
    const copy = i.user_preferences?.cloneMethod === 'A0' || i.user_preferences?.cloneMethod === 'A1';
    return i.format === 'film' || ((i.format === 'image' || i.format === 'carousel') && !copy) ? { to: '/create', search: { projectId: i.id } } : { to: '/library', search: { projectId: i.id } };
  };
  const ids = new Set((data?.items ?? []).map((i: any) => i.id));
  const cards: Card[] = [
    ...(drafts as any[]).filter(d => !d.state?.projectId || !ids.has(d.state.projectId)).map((d): Card => { const st = d.state as Partial<FlowState>; const flow = isFlowDraft(d.state); return { key: `draft-${d.id}`, title: d.title || 'Untitled project', format: String(st?.kind ?? (d.state as any)?.format ?? 'draft'), tab: 'progress', date: d.updated_at, step: flow && st.kind && st.stepKey ? stepLabel(st.kind, st.stepKey) : undefined, open: { to: flow ? '/create' : '/app', search: { draftId: d.id } } }; }),
    ...(data?.items ?? []).map((i: any): Card => { const d = draftFor(i.id), st = d?.state as Partial<FlowState> | undefined; return { key: i.id, title: i.title, format: i.format === 'film' ? 'reel' : i.format, tab: libraryTab(i), rendering: i.rendering === true, renderNote: i.renderNote, date: i.updated_at ?? i.created_at, thumbnail: i.thumbnail || undefined, video: i.media[0]?.type === 'video' ? i.media[0].url : undefined, step: d && isFlowDraft(d.state) && st?.kind && st.stepKey ? stepLabel(st.kind, st.stepKey) : undefined, open: openFor(i), detailsId: i.id, source: i.source_url ? { url: i.source_url, account: i.source_account } : undefined }; }),
  ];
  const visible = cards.filter(c => c.tab === tab && (type === 'all' || c.format === type) && c.title.toLowerCase().includes(query.toLowerCase())).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-8">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-3xl font-semibold">{projectId ? item?.title ?? 'Your content' : 'Library'}</h1><p className="mt-2 text-base text-muted-foreground">{projectId ? 'Your saved content, captions and publishing results.' : 'Everything you are making and have made, in one place.'}</p></div>{projectId ? <div className="flex gap-2"><Button variant="outline" asChild><Link to="/library" search={{}}>All content</Link></Button>{item && <Button variant="outline" asChild><Link to={editPath} search={{ projectId, ...(item.format === 'film' ? { delivery: true } : {}) }}>Edit content</Link></Button>}</div> : <Button asChild size="lg"><Link to="/create"><Wand2 className="size-4"/>Create</Link></Button>}</header>
    {projectId ? <ReviewAndPublish key={projectId} projectId={projectId}/> : <>
      <div role="tablist" aria-label="Library sections" className="flex gap-2 overflow-x-auto pb-1">{LIBRARY_TABS.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold ${tab === t.id ? 'border-accent-primary bg-accent-primary/15 text-foreground ring-1 ring-accent-primary' : 'border-border bg-card text-foreground'}`}>{t.label} <span className="ml-1 tabular-nums opacity-80">{cards.filter(c => c.tab === t.id).length}</span></button>)}</div>
      <div className="flex flex-wrap gap-3"><Input aria-label="Search library" placeholder="Search your content" className="max-w-md" value={query} onChange={e => setQuery(e.target.value)}/><select aria-label="Content type" className="rounded-md border border-input bg-background px-3 py-2" value={type} onChange={e => setType(e.target.value)}>{['all', 'image', 'carousel', 'reel'].map(t => <option key={t} value={t}>{t === 'all' ? 'All types' : t[0]!.toUpperCase() + t.slice(1)}</option>)}</select></div>
      {error && <p role="alert">Your library could not load. <Button variant="outline" onClick={() => location.reload()}>Try again</Button></p>}
      {!data && !error && <p>Loading saved content…</p>}
      {data && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{visible.map(c => <article key={c.key} className="overflow-hidden rounded-lg border border-border bg-card"><Link to={c.open.to} search={c.open.search as any} className="block"><div className="grid aspect-[4/3] place-items-center overflow-hidden bg-muted">{c.thumbnail ? <img src={c.thumbnail} alt={c.title} loading="lazy" className="h-full w-full object-cover"/> : c.video ? <video src={c.video} preload="metadata" muted className="h-full w-full object-contain"/> : c.format === 'carousel' ? <LayoutGrid className="size-10 text-muted-foreground"/> : c.format === 'image' ? <Image className="size-10 text-muted-foreground"/> : <Film className="size-10 text-muted-foreground"/>}</div><div className="space-y-2 p-4"><div className="flex justify-between gap-2 text-sm text-muted-foreground"><span className="capitalize">{c.format}</span><span>{c.rendering ? (c.renderNote ?? 'Rendering') : STATUS_LABEL[c.tab]}{c.step ? ` · ${c.step}` : ''}</span></div><h2 className="break-words text-lg font-semibold">{c.title}</h2><p className="text-sm text-muted-foreground">{new Date(c.date).toLocaleDateString()}</p></div></Link><div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-4 text-sm">{c.source ? <a href={c.source.url} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-4">Source post{c.source.account ? ` · ${c.source.account}` : ''}</a> : <span className="text-muted-foreground">{c.detailsId ? 'No source post' : 'Not started yet'}</span>}{c.detailsId && c.open.to !== '/library' && <Link to="/library" search={{ projectId: c.detailsId }} className="text-primary underline underline-offset-4">Captions & results</Link>}</div></article>)}</div>}
      {data && visible.length === 0 && <p className="flex items-center gap-3 text-muted-foreground"><FolderOpen className="size-5"/>{tab === 'progress' ? 'Nothing in progress. Press Create to start.' : tab === 'ready' ? 'Finished content appears here.' : tab === 'published' ? 'Posts you have published appear here.' : 'Posts you schedule appear here and on your Calendar.'}</p>}
    </>}
  </div>;
}
