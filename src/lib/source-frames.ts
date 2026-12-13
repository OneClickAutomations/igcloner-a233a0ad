/** Browser-only: captures still frames from the owner's saved source video so each clip's pictures can copy them. Free. */
const wait = <T,>(start: (ok: (v: T) => void, bad: (e: Error) => void) => void, ms: number, message: string) =>
  new Promise<T>((ok, bad) => { const t = setTimeout(() => bad(new Error(message)), ms); start(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); bad(e); }); });

export async function captureVideoFrames(url: string, times: number[], onFrame: (time: number, base64: string) => Promise<void> | void): Promise<number> {
  const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  await wait<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('The original video could not be opened.')); }, 30000, 'The original video took too long to open.');
  const scale = Math.min(1, 720 / (v.videoWidth || 720));
  const c = document.createElement('canvas'); c.width = Math.round((v.videoWidth || 720) * scale); c.height = Math.round((v.videoHeight || 1280) * scale);
  const ctx = c.getContext('2d'); if (!ctx) throw new Error('This browser cannot read video frames.');
  let done = 0;
  for (const t of times) {
    const at = Math.min(t, Math.max(0, (v.duration || t) - 0.05));
    await wait<void>(ok => { v.onseeked = () => ok(); v.currentTime = at; }, 8000, 'The original video could not be read.');
    ctx.drawImage(v, 0, 0, c.width, c.height);
    const base64 = c.toDataURL('image/jpeg', 0.85).split(',')[1];
    if (base64) { await onFrame(t, base64); done++; }
  }
  v.removeAttribute('src'); v.load();
  return done;
}
