/** Browser-only audio mixing. The renderer receives one normalized mix so codec fades and overlapping layers cannot change its level. */
import { normalizePcm } from './film-audio';
export type MixLayer = { url: string; start: number; duration: number; volume: number; duckUntil?: number; fade?: boolean };
function wavMono(samples: Float32Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2), v = new DataView(bytes.buffer);
  const text = (offset: number, word: string) => { for (let i=0;i<word.length;i++) bytes[offset+i]=word.charCodeAt(i); };
  text(0,'RIFF'); v.setUint32(4,bytes.length-8,true);text(8,'WAVE');text(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);text(36,'data');v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++) {const x=Math.max(-1,Math.min(1,samples[i]??0));v.setInt16(44+i*2,x<0?Math.round(x*32768):Math.round(x*32767),true);}
  return bytes;
}
export async function mixAudio(layers: MixLayer[], seconds: number): Promise<{ bytes: Uint8Array; lufs: number | null }> {
  // Mono 16 kHz WAV stays below the existing private upload limit even for a four-minute video.
  const ctx = new OfflineAudioContext(1,Math.ceil(seconds*48000),48000);
  const decoded=await Promise.all(layers.map(async layer => {const r=await fetch(layer.url);if(!r.ok)throw new Error('A saved sound could not be loaded. Try again, or turn it off.');return {layer,buffer:await ctx.decodeAudioData(await r.arrayBuffer())};}));
  for(const {layer,buffer} of decoded) {
    const start=Math.min(seconds,Math.max(0,layer.start)),length=Math.min(layer.duration,buffer.duration,seconds-start);
    if(length<=0)continue;
    const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=buffer;source.connect(gain);gain.connect(ctx.destination);
    const level=layer.volume,duck=Math.min(level,level*0.12/0.35);
    gain.gain.setValueAtTime(layer.duckUntil?duck:level,start);
    if(layer.duckUntil && layer.duckUntil<start+length){gain.gain.setValueAtTime(duck,layer.duckUntil);gain.gain.linearRampToValueAtTime(level,Math.min(start+length,layer.duckUntil+0.3));}
    if(layer.fade){gain.gain.setValueAtTime(0,start);gain.gain.linearRampToValueAtTime(layer.duckUntil?duck:level,start+Math.min(0.2,length/4));const end=start+length;gain.gain.setValueAtTime(layer.duckUntil && layer.duckUntil>=end?duck:level,Math.max(start,end-0.25));gain.gain.linearRampToValueAtTime(0,end);}
    source.start(start,0,length);
  }
  const rendered=await ctx.startRendering(),result=normalizePcm([rendered.getChannelData(0)]);
  const ch=result.channels[0];if(!ch)throw new Error('The sound mix could not be read.');
  const small=Float32Array.from({length:Math.ceil(ch.length/3)},(_,i)=>((ch[i*3]??0)+(ch[i*3+1]??0)+(ch[i*3+2]??0))/3);
  return {bytes:wavMono(small,16000),lufs:result.lufs};
}
