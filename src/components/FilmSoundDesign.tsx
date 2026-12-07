import { useEffect, useMemo, type ReactNode } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Music, Plus, Trash2, Volume2, Wand2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Switch } from './ui/switch';
import { useGenJob } from './useGenJob';
import { generateFilmMusic, generateFilmSfx, getFilmAudio } from '@/lib/film-audio.functions';
import { SFX_MAX_ITEMS, SFX_MAX_SECONDS, SFX_MIN_SECONDS, TARGET_LUFS, integratedLufs, loudnessGain, musicPromptFromAnalysis, placeSfx, sfxCredits, suggestSfx, type SfxItem } from '@/lib/film-audio';
import { VIDEO_BALANCE_KEY } from '@/lib/studio-pricing';
import type { AssemblySettings } from '@/lib/assembly';

export type SoundDesign = { prompt?: string; vocals?: boolean; lyrics?: string; dropAt?: number | null; takeId?: string; sfxOn?: boolean; sfx?: SfxItem[]; sfxSuggested?: boolean };
type Card = (props: { title: string; icon: typeof Music; children: ReactNode }) => ReactNode;

/** Decodes a finished track in the browser and measures its loudness, so the mix can be levelled without a server decoder. */
async function measureLufs(url: string): Promise<number | null> {
  try {
    const bytes = await (await fetch(url)).arrayBuffer();
    const ctx = new OfflineAudioContext(2, 48000, 48000);
    const audio = await ctx.decodeAudioData(bytes);
    const lufs = integratedLufs(Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i)), audio.sampleRate);
    return Number.isFinite(lufs) ? Math.round(lufs * 10) / 10 : null;
  } catch { return null; }
}
const credits = (n: number) => `${n} video credit${n === 1 ? '' : 's'}`;

/** Sound step: AI music (prompt from the breakdown, takes to pick from) and timed sound effects. Nothing is made without a priced click. */
export function FilmSoundDesign({ projectId, analysis, hook, videoSeconds, busy, run, addMusic, setAddMusic, hasVoice, settings, setSettings, setMusicName, value, onChange, Card }: {
  projectId: string; analysis: unknown; hook: string; videoSeconds: number; busy: boolean; run: (fn: () => Promise<unknown>) => Promise<void>;
  addMusic: boolean; setAddMusic: (v: boolean) => void; hasVoice: boolean;
  settings: AssemblySettings; setSettings: (fn: (old: AssemblySettings) => AssemblySettings) => void; setMusicName: (name: string) => void;
  value: SoundDesign; onChange: (next: SoundDesign) => void; Card: Card;
}) {
  const qc = useQueryClient(), gen = useGenJob();
  const load = useServerFn(getFilmAudio), makeMusic = useServerFn(generateFilmMusic), makeSfx = useServerFn(generateFilmSfx);
  const { data: audio } = useQuery({ queryKey: ['film-audio', projectId, videoSeconds], queryFn: () => load({ data: { projectId } }), staleTime: 30_000 });
  const patch = (p: Partial<SoundDesign>) => onChange({ ...value, ...p });
  const suggestedPrompt = useMemo(() => musicPromptFromAnalysis(analysis, hook), [analysis, hook]);
  const prompt = value.prompt ?? suggestedPrompt;
  const items = value.sfx ?? [];
  // Suggestions are offered once per video; after that the list is the owner's.
  useEffect(() => { if (!value.sfxSuggested && videoSeconds > 0) onChange({ ...value, sfxSuggested: true, sfx: suggestSfx(analysis, videoSeconds) }); }, [value.sfxSuggested, videoSeconds]);
  // The render uses only effects that have audio, in time order, clamped inside the video.
  useEffect(() => {
    const ready = value.sfxOn === false ? [] : placeSfx(items.filter(i => i.path), videoSeconds).map(i => ({ path: i.path as string, start: i.at, duration: i.duration, volume: i.volume ?? 1 }));
    if (JSON.stringify(ready) !== JSON.stringify(settings.sfx ?? [])) setSettings(old => ({ ...old, sfx: ready }));
  }, [JSON.stringify(items), value.sfxOn, videoSeconds]);

  const useTake = async (take: { id: string; path: string; url: string | null; seconds: number }) => {
    const lufs = take.url ? await measureLufs(take.url) : null;
    setSettings(old => ({ ...old, musicPath: take.path, musicVolume: loudnessGain(lufs) }));
    setMusicName(`AI music · ${take.seconds}s${lufs === null ? '' : lufs > TARGET_LUFS ? ` · ${lufs} LUFS, turned down to ${TARGET_LUFS}` : ` · ${lufs} LUFS, kept at full volume`}`);
    patch({ takeId: take.id });
  };
  const generateMusic = () => run(async () => {
    if (!audio) return;
    const take = await gen.run({ slot: 'music', title: 'Your music', stage: 'Composing your track…', expectedSeconds: Math.max(30, audio.trackSeconds), doneLabel: 'Your music is ready', paid: true, long: true, resultSelector: '#music-takes' },
      () => makeMusic({ data: { projectId, requestKey: crypto.randomUUID(), confirmedCredits: audio.musicCredits, prompt, vocals: value.vocals === true, lyrics: value.vocals ? value.lyrics ?? '' : '', dropAt: value.dropAt ?? null } }));
    await Promise.all([qc.invalidateQueries({ queryKey: ['film-audio', projectId] }), qc.invalidateQueries({ queryKey: VIDEO_BALANCE_KEY })]);
    setAddMusic(true); await useTake(take);
  });
  const pending = items.filter(i => !i.path && i.prompt.trim().length >= 3);
  const generateEffects = () => run(async () => {
    const price = sfxCredits(pending);
    const made = await gen.run({ slot: 'sfx', title: 'Your sound effects', stage: `Making ${pending.length} sound effect${pending.length === 1 ? '' : 's'}…`, expectedSeconds: 15 + pending.length * 4, doneLabel: 'Your sound effects are ready', paid: true, resultSelector: '#sfx-list' },
      () => makeSfx({ data: { projectId, requestKey: crypto.randomUUID(), confirmedCredits: price, items: pending.map(i => ({ id: i.id, prompt: i.prompt.trim(), duration: i.duration })) } }));
    const levels = await Promise.all(made.items.map(async m => ({ ...m, volume: loudnessGain(m.url ? await measureLufs(m.url) : null) })));
    await Promise.all([qc.invalidateQueries({ queryKey: ['film-audio', projectId] }), qc.invalidateQueries({ queryKey: VIDEO_BALANCE_KEY })]);
    onChange({ ...value, sfxOn: true, sfx: items.map(i => { const m = levels.find(x => x.id === i.id); return m ? { ...i, path: m.path, volume: m.volume } : i; }) });
  });
  const edit = (id: string, p: Partial<SfxItem>, regenerate = false) => patch({ sfx: items.map(i => i.id === id ? { ...i, ...p, ...(regenerate ? { path: undefined, volume: undefined } : {}) } : i) });
  const num = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Number(v) || 0));

  return <>
    <Card title="Music" icon={Music}>
      <label className="mt-4 flex items-center gap-3 font-medium"><Switch aria-label="Add music" checked={addMusic} onCheckedChange={setAddMusic}/>Add music</label>
      {addMusic && <div className="mt-4 space-y-4">
        {audio && !audio.configured && <p role="status" className="text-sm text-status-warning">AI music is not set up yet. You can still upload your own track in Review.</p>}
        <label className="block text-sm font-medium">Describe the music<Textarea aria-label="Music description" className="mt-2 min-h-24" value={prompt} maxLength={1500} onChange={e => patch({ prompt: e.target.value })}/></label>
        <p className="text-sm text-muted-foreground">Filled in from the original post’s sound. Change the genre, tempo or mood however you like.{value.prompt !== undefined && value.prompt !== suggestedPrompt && <> <button type="button" className="font-semibold text-primary underline" onClick={() => patch({ prompt: undefined })}>Reset to suggestion</button></>}</p>
        <div role="radiogroup" aria-label="Vocals" className="flex flex-wrap gap-2">{([['Instrumental', false], ['With vocals', true]] as const).map(([label, v]) => <Button key={label} type="button" role="radio" aria-checked={(value.vocals === true) === v} variant={(value.vocals === true) === v ? 'default' : 'outline'} onClick={() => patch({ vocals: v })}>{label}</Button>)}</div>
        {value.vocals && <label className="block text-sm font-medium">Lyrics (your own words)<Textarea aria-label="Lyrics" className="mt-2 min-h-24" maxLength={1200} placeholder="Write the lines to sing. Leave empty to let the AI write new ones." value={value.lyrics ?? ''} onChange={e => patch({ lyrics: e.target.value })}/><span className="mt-1 block text-sm font-normal text-muted-foreground">The original post’s song lyrics are never reused.</span></label>}
        <label className="block text-sm font-medium">Time the drop at second (optional)<Input aria-label="Drop time in seconds" className="mt-2 max-w-40" type="number" inputMode="decimal" min={0} max={videoSeconds} step={0.1} placeholder="e.g. 4.5" value={value.dropAt ?? ''} onChange={e => patch({ dropAt: e.target.value === '' ? null : num(e.target.value, 0, videoSeconds) })}/></label>
        <div><Button disabled={busy || !audio?.configured || prompt.trim().length < 3} onClick={generateMusic}><Wand2 className="size-4"/>{audio?.takes.length ? 'Make another take' : 'Generate music'} · {audio ? `${audio.trackSeconds}s · ${credits(audio.musicCredits)}` : 'loading price…'}</Button>{gen.ring('music')}
          <p className="mt-2 text-sm text-muted-foreground">Matches your video’s length ({videoSeconds}s) plus one second. Refunded if it fails.</p></div>
        {!!audio?.takes.length && <ul id="music-takes" aria-label="Music takes" className="space-y-3">{audio.takes.map((t, i) => { const chosen = settings.musicPath === t.path; return <li key={t.id} className={`rounded-xl border p-3 ${chosen ? 'border-primary' : 'border-border'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">Take {audio.takes.length - i}{t.vocals ? ' · vocals' : ' · instrumental'}</p><Button size="sm" variant={chosen ? 'default' : 'outline'} aria-pressed={chosen} disabled={busy} onClick={() => run(() => useTake(t))}>{chosen ? 'Using this take' : 'Use this take'}</Button></div>
          {t.url && <audio controls preload="none" src={t.url} className="mt-2 w-full"/>}<p className="mt-1 break-words text-sm text-muted-foreground">{t.prompt}</p></li>; })}</ul>}
        <label className="block text-sm font-medium">Music volume · {Math.round(settings.musicVolume * 100)}%<Input aria-label="Music volume" type="range" min="0" max="100" value={Math.round(settings.musicVolume * 100)} onChange={e => setSettings(s => ({ ...s, musicVolume: Number(e.target.value) / 100 }))}/></label>
        <p className="text-sm text-muted-foreground">Picking a take turns a loud track down to about {TARGET_LUFS} LUFS; a quieter track plays at full volume. {hasVoice ? 'Music drops under the voiceover automatically.' : 'Add a voiceover and the music drops under it automatically.'}</p>
      </div>}
    </Card>
    <Card title="Sound effects" icon={Volume2}>
      <label className="mt-4 flex items-center gap-3 font-medium"><Switch aria-label="Add sound effects" checked={value.sfxOn !== false} onCheckedChange={v => patch({ sfxOn: v })}/>Add sound effects at key moments</label>
      {value.sfxOn !== false && <div className="mt-4 space-y-4">
        {items.length === 0 && <p className="text-sm text-muted-foreground">No moments were suggested for this video. Add your own below.</p>}
        <ul id="sfx-list" aria-label="Sound effects" className="space-y-3">{items.map((i, n) => <li key={i.id} className="rounded-xl border border-border p-3">
          <label className="block text-sm font-medium">Sound {n + 1}<Input aria-label={`Sound effect ${n + 1} description`} className="mt-2" value={i.prompt} maxLength={300} placeholder="e.g. foot hits a wooden table — hollow thunk" onChange={e => edit(i.id, { prompt: e.target.value }, true)}/></label>
          <div className="mt-3 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium">At second<Input aria-label={`Sound effect ${n + 1} time`} className="mt-1 w-24" type="number" inputMode="decimal" min={0} max={videoSeconds} step={0.1} value={i.at} onChange={e => edit(i.id, { at: num(e.target.value, 0, videoSeconds) })}/></label>
            <label className="text-sm font-medium">Length (s)<Input aria-label={`Sound effect ${n + 1} length`} className="mt-1 w-24" type="number" inputMode="decimal" min={SFX_MIN_SECONDS} max={SFX_MAX_SECONDS} step={0.5} value={i.duration} onChange={e => edit(i.id, { duration: num(e.target.value, SFX_MIN_SECONDS, SFX_MAX_SECONDS) }, true)}/></label>
            <Button size="sm" variant="ghost" aria-label={`Remove sound effect ${n + 1}`} onClick={() => patch({ sfx: items.filter(x => x.id !== i.id) })}><Trash2 className="size-4"/>Remove</Button>
          </div>
          {i.path ? (audio?.effects[i.path] ? <audio controls preload="none" src={audio.effects[i.path]} className="mt-3 w-full"/> : <p className="mt-2 text-sm text-status-success">Made · plays at {i.at}s</p>) : <p className="mt-2 text-sm text-muted-foreground">Not made yet.</p>}
        </li>)}</ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={items.length >= SFX_MAX_ITEMS} onClick={() => patch({ sfx: [...items, { id: `sfx-${crypto.randomUUID().slice(0, 8)}`, prompt: '', at: 0, duration: 1 }] })}><Plus className="size-4"/>Add sound effect</Button>
          <Button variant="outline" onClick={() => { const s = suggestSfx(analysis, videoSeconds); if (!s.length) toast.info('No key moments were found in the breakdown.'); else patch({ sfx: s }); }}>Suggest from the breakdown</Button>
        </div>
        <div>{pending.length > 0 ? <Button disabled={busy || !audio?.configured} onClick={generateEffects}><Wand2 className="size-4"/>Generate {pending.length} sound effect{pending.length === 1 ? '' : 's'} · {credits(sfxCredits(pending))}</Button> : items.some(i => i.path) && <p className="text-sm font-medium text-status-success">All sound effects are made.</p>}{gen.ring('sfx')}
          <p className="mt-2 text-sm text-muted-foreground">One price for the batch. Moving a sound to another second is free; changing its words or length makes it again. Refunded if it fails.</p></div>
      </div>}
    </Card>
  </>;
}
