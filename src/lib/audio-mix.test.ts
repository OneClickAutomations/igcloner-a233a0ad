import {describe,it,expect} from 'vitest';
import {normalizePcm} from './film-audio';
import {integratedLufs} from './film-audio';
import {AssemblyOptions,buildAssemblyTimeline} from './assembly';
describe('final sound mix',()=>{
 it('raises a quiet mix to about -14 LUFS',()=>{
  const tone=Float32Array.from({length:96000},(_,i)=>0.03*Math.sin(2*Math.PI*997*i/48000));
  const result=normalizePcm([tone]);expect(result.lufs).toBeCloseTo(-14,1);
  expect(integratedLufs(result.channels)).toBeCloseTo(-14,1);
 });
 it('uses the normalized mix once, never doubling music or effects',()=>{
  const settings=AssemblyOptions.parse({sfx:[{path:'sfx',start:1.6,duration:1}],musicPath:'m',voiceoverPath:'v',mixedAudioPath:'mix'});
  const t=buildAssemblyTimeline([{sceneId:'s',attemptId:'a',path:'p',duration:8,revision:1,url:'clip'}],settings,{music:'music',voiceover:'voice',sfx:['effect'],mixed:'mix'});
  const audio=t.timeline.tracks.flatMap(tr=>tr.clips).filter((c:any)=>c.asset.type==='audio');
  expect(audio).toHaveLength(1);expect((audio[0]?.asset as any).src).toBe('mix');expect((audio[0]?.asset as any).volume).toBe(1);
 });
});
