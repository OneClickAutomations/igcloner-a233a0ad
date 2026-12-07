import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { MUSIC_ENDPOINT, MUSIC_MODEL, MusicRequest, SFX_ENDPOINT, SFX_MAX_ITEMS, SFX_MAX_SECONDS, SFX_MIN_SECONDS, SFX_MODEL, buildMusicPrompt, lyricsCopySource, musicCredits, musicLengthSeconds, musicUsd, sfxCredits, sfxUsd } from './film-audio';

const Id = z.string().uuid();
const BUCKET = 'video-inspiration';

/** The owner's project and the length of its video (the sum of its saved shots). */
async function ownedFilm(context: any, projectId: string) {
  const { data: p } = await context.supabase.from('video_inspiration_projects').select('id,analysis_id').eq('id', projectId).eq('user_id', context.userId).single();
  if (!p) throw new Error('Video not found.');
  const { data: scenes } = await context.supabase.from('storyboard_scenes').select('duration').eq('project_id', p.id);
  const seconds = (scenes ?? []).reduce((n: number, s: any) => n + Number(s.duration), 0);
  if (!seconds) throw new Error('This video has no shots yet.');
  return { project: p, seconds };
}
function friendly(status: number, detail: string) {
  if (status === 401) return 'The sound service rejected its key. Nothing was charged.';
  if (status === 402 || /quota|credit/i.test(detail)) return 'The sound service is out of capacity right now. Your video credits were refunded.';
  if (status === 400 || status === 422) return `The sound service could not use that description. Try rewording it. Your video credits were refunded.${/copyright|artist|lyric/i.test(detail) ? ' Avoid naming artists, songs or existing lyrics.' : ''}`;
  return 'The sound service did not answer. Your video credits were refunded; please try again.';
}
async function eleven(url: string, key: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'xi-api-key': key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(170_000) });
  if (!res.ok) { const detail = (await res.text()).slice(0, 600); console.error(`ElevenLabs ${url} failed [${res.status}]: ${detail}`); throw new Error(friendly(res.status, detail)); }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < 500) throw new Error('The sound service returned an empty file. Your video credits were refunded.');
  return { bytes, cost: res.headers.get('character-cost') };
}

/** Saved music takes and sound effects for a video, with short-lived listening links, plus what the next take costs. */
export const getFilmAudio = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id }).parse(d))
  .handler(async ({ data, context }) => {
    const { seconds } = await ownedFilm(context, data.projectId);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    await db.rpc('sweep_film_audio', { p_user: context.userId });
    const { data: rows } = await context.supabase.from('film_audio_attempts').select('id,kind,input,result,status,created_at').eq('project_id', data.projectId).eq('status', 'completed').order('created_at', { ascending: false }).limit(40);
    const sign = async (path: unknown) => {
      if (typeof path !== 'string' || !path.startsWith(`${context.userId}/`)) return null;
      const { data: url } = await context.supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
      return url?.signedUrl ?? null;
    };
    const takes = await Promise.all((rows ?? []).filter((r: any) => r.kind === 'music').map(async (r: any) => ({ id: r.id as string, path: String(r.result?.path ?? ''), seconds: Number(r.result?.seconds ?? 0), prompt: String(r.input?.prompt ?? ''), vocals: r.input?.vocals === true, createdAt: r.created_at as string, url: await sign(r.result?.path) })));
    const effects: Record<string, string> = {};
    for (const r of (rows ?? []).filter((x: any) => x.kind === 'sfx')) for (const item of (r as any).result?.items ?? []) { const url = await sign(item.path); if (url) effects[item.path] = url; }
    const trackSeconds = musicLengthSeconds(seconds);
    return { configured: Boolean(process.env['ELEVENLABS_API_KEY']), videoSeconds: seconds, trackSeconds, musicCredits: musicCredits(trackSeconds), takes, effects };
  });

export const generateFilmMusic = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => MusicRequest.extend({ projectId: Id, requestKey: Id, confirmedCredits: z.number().int().nonnegative() }).parse(d))
  .handler(async ({ data, context }) => {
    const { project, seconds } = await ownedFilm(context, data.projectId);
    const trackSeconds = musicLengthSeconds(seconds), billed = musicCredits(trackSeconds);
    if (billed !== data.confirmedCredits) throw new Error('The price changed because the video length changed. Review the new price; nothing was charged.');
    const key = process.env['ELEVENLABS_API_KEY']; if (!key) throw new Error('Music is not set up yet. Nothing was charged.');
    if (data.vocals && data.lyrics) {
      const { data: source } = project.analysis_id ? await context.supabase.from('analyses').select('transcript,evidence').eq('id', project.analysis_id).eq('user_id', context.userId).maybeSingle() : { data: null };
      const sourceWords = [typeof (source as any)?.transcript === 'string' ? (source as any).transcript : JSON.stringify((source as any)?.transcript ?? ''), JSON.stringify((source as any)?.evidence?.video?.audio ?? '')].join(' ');
      if (lyricsCopySource(data.lyrics, sourceWords)) throw new Error('These lyrics repeat words from the original post. Write your own lines, or choose Instrumental. Nothing was charged.');
    }
    const prompt = buildMusicPrompt(data, trackSeconds);
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { data: claim, error } = await db.rpc('claim_film_audio', { p_user: context.userId, p_project: project.id, p_request: data.requestKey, p_kind: 'music', p_input: { prompt: data.prompt, vocals: data.vocals, lyrics: data.lyrics, dropAt: data.dropAt, sent: prompt, model: MUSIC_MODEL, trackSeconds }, p_billed: billed, p_usd: musicUsd(trackSeconds) });
    if (error) throw new Error(/Insufficient video credits/.test(error.message) ? `You need ${billed} video credit${billed === 1 ? '' : 's'} for this track. Nothing was charged.` : error.message);
    const c = claim as any; if (c.existing) throw new Error('This track is already being made.');
    try {
      const { bytes } = await eleven(MUSIC_ENDPOINT, key, { prompt, music_length_ms: trackSeconds * 1000, model_id: MUSIC_MODEL, ...(data.vocals ? {} : { force_instrumental: true }) });
      const path = `${context.userId}/${project.id}/assembly-input/music-${c.attempt.id}.mp3`;
      const { error: up } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'audio/mpeg' }); if (up) throw new Error('The track could not be saved. Your video credits were refunded.');
      const { data: completed, error: saved } = await db.from('film_audio_attempts').update({ status: 'completed', result: { path, seconds: trackSeconds }, updated_at: new Date().toISOString() }).eq('id', c.attempt.id).eq('status', 'claimed').select('id').maybeSingle();
      if (saved || !completed) throw new Error('The track could not be saved. Your video credits were refunded.');
      const { data: url } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
      return { id: c.attempt.id as string, path, seconds: trackSeconds, url: url?.signedUrl ?? null, billed };
    } catch (e) { await db.rpc('fail_film_audio', { p_attempt: c.attempt.id, p_reason: (e as Error).message }); throw e; }
  });

const SfxRequest = z.object({ id: z.string().min(1).max(40), prompt: z.string().trim().min(3).max(300), duration: z.number().min(SFX_MIN_SECONDS).max(SFX_MAX_SECONDS) });
/** One charge for the whole batch; if any effect fails the batch is refunded and nothing is kept. */
export const generateFilmSfx = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ projectId: Id, requestKey: Id, confirmedCredits: z.number().int().nonnegative(), items: z.array(SfxRequest).min(1).max(SFX_MAX_ITEMS) }).parse(d))
  .handler(async ({ data, context }) => {
    const { project } = await ownedFilm(context, data.projectId);
    const billed = sfxCredits(data.items);
    if (billed !== data.confirmedCredits) throw new Error('The price changed. Review the new price; nothing was charged.');
    const key = process.env['ELEVENLABS_API_KEY']; if (!key) throw new Error('Sound effects are not set up yet. Nothing was charged.');
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const { data: claim, error } = await db.rpc('claim_film_audio', { p_user: context.userId, p_project: project.id, p_request: data.requestKey, p_kind: 'sfx', p_input: { items: data.items, model: SFX_MODEL }, p_billed: billed, p_usd: sfxUsd(data.items) });
    if (error) throw new Error(/Insufficient video credits/.test(error.message) ? `You need ${billed} video credit${billed === 1 ? '' : 's'} for these sound effects. Nothing was charged.` : error.message);
    const c = claim as any; if (c.existing) throw new Error('These sound effects are already being made.');
    try {
      const items: { id: string; path: string; duration: number; url: string | null }[] = [];
      for (let i = 0; i < data.items.length; i += 3) {
        items.push(...await Promise.all(data.items.slice(i, i + 3).map(async item => {
          const { bytes } = await eleven(SFX_ENDPOINT, key, { text: item.prompt, duration_seconds: item.duration, prompt_influence: 0.4, model_id: SFX_MODEL });
          const path = `${context.userId}/${project.id}/assembly-input/sfx-${c.attempt.id}-${crypto.randomUUID().slice(0, 8)}.mp3`;
          const { error: up } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: 'audio/mpeg' }); if (up) throw new Error('A sound effect could not be saved. Your video credits were refunded.');
          const { data: url } = await db.storage.from(BUCKET).createSignedUrl(path, 3600);
          return { id: item.id, path, duration: item.duration, url: url?.signedUrl ?? null };
        })));
      }
      const { data: completed, error: saved } = await db.from('film_audio_attempts').update({ status: 'completed', result: { items: items.map(({ url: _url, ...rest }) => rest) }, updated_at: new Date().toISOString() }).eq('id', c.attempt.id).eq('status', 'claimed').select('id').maybeSingle();
      if (saved || !completed) throw new Error('The sound effects could not be saved. Your video credits were refunded.');
      return { items, billed };
    } catch (e) { await db.rpc('fail_film_audio', { p_attempt: c.attempt.id, p_reason: (e as Error).message }); throw e; }
  });
