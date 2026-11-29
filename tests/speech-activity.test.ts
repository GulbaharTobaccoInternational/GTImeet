import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {AdaptiveSpeechActivity} from '../src/audio/speech-activity';
import {SpeechSession,type SpeechUpdate} from '../src/translation/speech';
import {SpeechTurns} from '../src/audio/speech-turns';
import type {Session} from '../shared/types';
const frameMs=1024/24;
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(1000);vi.stubGlobal('sessionStorage',{getItem:()=>null});});afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
describe('Noise-relative speech activity',()=>{
 it('detects modulated quiet speech far below the former .014 RMS gate',()=>{
  const gate=new AdaptiveSpeechActivity();let active=false,detected=false;
  for(let i=0;i<12;i++)gate.update(0,i*frameMs,false);
  for(let i=12;i<50;i++){const result=gate.update(i%3===0?.0018:.0007,i*frameMs,active);active||=result.voiced;detected||=result.voiced;}
  expect(detected).toBe(true);expect(gate.evidence()).not.toBeNull();
 });
 it('does not classify digital silence or stationary hiss as speech',()=>{
  for(const level of [0,.0001,.003,.02]){const gate=new AdaptiveSpeechActivity();for(let i=0;i<180;i++)expect(gate.update(level,i*frameMs,false).voiced).toBe(false);expect(gate.evidence()).toBeNull();}
 });
 it('does not let a single click open a speech turn',()=>{
  const gate=new AdaptiveSpeechActivity();for(let i=0;i<20;i++)gate.update(0,i*frameMs,false);
  expect(gate.update(.3,20*frameMs,false).voiced).toBe(false);expect(gate.update(0,21*frameMs,false).voiced).toBe(false);expect(gate.evidence()).toBeNull();
 });
 it('can detect changing speech above an established background floor',()=>{
  const gate=new AdaptiveSpeechActivity();for(let i=0;i<60;i++)gate.update(.002,i*frameMs,false);
  expect(gate.update(.015,60*frameMs,false).voiced).toBe(false);expect(gate.update(.012,61*frameMs,false).voiced).toBe(true);
 });
});

function harness(){
 const updates:SpeechUpdate[]=[],session=new SpeechSession({participant:{id:'speaker'}} as Session,{} as MediaStreamTrack,update=>{updates.push(update)},()=>{},'ps');
 const slot={id:'slot',activated:true,ready:true,track:{enabled:true},turns:new SpeechTurns('slot'),connection:{send:vi.fn(),peer:{getStats:async()=>new Map()}}};
 const accurate=vi.fn(async(_chunks:Float32Array[],_at:number)=>({text:'Canonical quiet speech.',language:'ps'}));
 (session as any).manager={active:slot,atBoundary:vi.fn()};(session as any).accurate=accurate;
 let frame=0;const feed=(amplitudes:number[])=>{for(const amplitude of amplitudes){const now=1000+frame++*frameMs;vi.setSystemTime(now);(session as any).captureFrame(new Float32Array(1024).fill(amplitude),now,24000);}};
 return {session,slot,accurate,updates,feed};
}
describe('Quiet speech retention and finalization',()=>{
 it('retains raw quiet PCM and commits a canonical transcription instead of leaving an orphan interim',async()=>{
  const {session,slot,accurate,updates,feed}=harness();feed(Array(12).fill(0));feed(Array.from({length:35},(_,i)=>i%3===0?.0018:.0007));
  (session as any).receive(slot,{type:'conversation.item.input_audio_transcription.delta',item_id:'quiet',delta:'Quiet provider speech.'});feed(Array(36).fill(0));
  expect(accurate).toHaveBeenCalledTimes(1);expect(slot.connection.send).toHaveBeenCalledWith({type:'input_audio_buffer.commit'});const raw=accurate.mock.calls[0][0];expect(raw.some(chunk=>chunk[0]>.001)).toBe(true);expect(raw.every(chunk=>Math.abs(chunk[0])<.014)).toBe(true);
  (session as any).receive(slot,{type:'input_audio_buffer.committed',item_id:'quiet'});(session as any).receive(slot,{type:'conversation.item.input_audio_transcription.completed',item_id:'quiet',transcript:'Quiet provider speech.'});
  for(let i=0;i<10;i++)await Promise.resolve();expect(updates.at(-1)).toMatchObject({text:'Canonical quiet speech.',final:true});expect(slot.turns.pending).toHaveLength(0);
 });
 it('uses actual retained audio plus provider words to recover an exceptionally quiet turn',()=>{
  const {session,slot,accurate,feed}=harness();feed(Array(12).fill(0));feed(Array.from({length:25},(_,i)=>i%3===0?.00045:.0002));expect((session as any).speaking).toBe(false);
  const receivedAt=Date.now();(session as any).receive(slot,{type:'conversation.item.input_audio_transcription.delta',item_id:'whisper',delta:'Recognized quiet words'});expect((session as any).speaking).toBe(true);expect(slot.turns.current?.timing.audioCapturedAt).toBeLessThan(receivedAt);
  feed(Array(36).fill(0));expect(accurate).toHaveBeenCalledTimes(1);expect(accurate.mock.calls[0][0].some(chunk=>chunk[0]>.0004)).toBe(true);
 });
 it('does not promote a provider hallucination over digital silence into a paid canonical job',()=>{
  const {session,slot,accurate,feed}=harness();feed(Array(60).fill(0));(session as any).receive(slot,{type:'conversation.item.input_audio_transcription.delta',item_id:'silence',delta:'A hallucinated line'});feed(Array(60).fill(0));expect((session as any).speaking).toBe(false);expect(accurate).not.toHaveBeenCalled();expect(slot.connection.send).not.toHaveBeenCalledWith({type:'input_audio_buffer.commit'});
 });
 it('does not reopen muted capture from delayed provider events',()=>{
  const {session,slot,accurate,feed}=harness();feed(Array(12).fill(0));feed(Array.from({length:25},(_,i)=>i%3===0?.00045:.0002));session.setMuted(true);(session as any).receive(slot,{type:'conversation.item.input_audio_transcription.delta',item_id:'muted',delta:'Late quiet words'});feed(Array(60).fill(.001));expect((session as any).speaking).toBe(false);expect(accurate).not.toHaveBeenCalled();
 });
 it('does not combine a click and spurious provider text into canonical speech',()=>{
  const {session,slot,accurate,feed}=harness();feed(Array(12).fill(0));feed([.3,0,0]);(session as any).receive(slot,{type:'conversation.item.input_audio_transcription.delta',item_id:'click',delta:'A spurious word'});feed(Array(36).fill(0));expect((session as any).speaking).toBe(false);expect(accurate).not.toHaveBeenCalled();
 });
});
