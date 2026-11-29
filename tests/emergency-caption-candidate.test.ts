import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {emergencyCaptionCandidate,sensitiveTail,type CandidateOptions} from '../scripts/emergency-caption-candidate';
import type {SpeechEvent,TranslateRequest,TranslationEvent,CompletedCaption} from '../src/translation/caption-engine';
function setup(options:CandidateOptions={}){
 const calls:{input:TranslateRequest;signal:AbortSignal;emit:(event:TranslationEvent)=>void;finish:()=>void}[]=[],completed:CompletedCaption[]=[],renders:{id:string;text:string;original?:string;requestId?:string}[][]=[];
 const adapter=emergencyCaptionCandidate(options)({targetLanguage:'en',translate:(input,emit,signal)=>new Promise<void>(finish=>calls.push({input,emit,signal,finish})),render:rows=>renders.push(rows),event:()=>{},completed:c=>completed.push(c)});
 stops.push(adapter.stop);return {adapter,calls,completed,renders,finish:(i:number,text:string)=>{calls[i].emit({type:'translation.completed',text});calls[i].finish();}};
}
const stops:(()=>void)[]=[];
const speech=(text:string,final=false,participantId='a',id='turn'):SpeechEvent=>({type:'speech',id,text,final,speaker:participantId,participantId,at:Date.now(),language:'ru'});
beforeEach(()=>vi.useFakeTimers());afterEach(()=>{for(const stop of stops.splice(0))stop();vi.useRealTimers();});
describe('Isolated emergency candidate (not production)',()=>{
 it('overlaps one newer revision and coalesces all further arrivals to the latest input',async()=>{
  const h=setup({tailPolicy:'raw'});h.adapter.receive(speech('One'));await vi.advanceTimersByTimeAsync(1);
  h.adapter.receive(speech('One two'));await vi.advanceTimersByTimeAsync(40);expect(h.calls).toHaveLength(2);
  h.adapter.receive(speech('One two three'));h.adapter.receive(speech('One two three four'));await vi.advanceTimersByTimeAsync(100);expect(h.calls).toHaveLength(2);
  h.finish(0,'First');await vi.advanceTimersByTimeAsync(1);expect(h.calls).toHaveLength(3);expect(h.calls[2].input.text).toBe('One two three four');
 });
 it('cannot overwrite a newer revision or send its stale completion to voice',async()=>{
  const h=setup({tailPolicy:'raw'});h.adapter.receive(speech('One'));await vi.advanceTimersByTimeAsync(1);h.adapter.receive(speech('One two'));await vi.advanceTimersByTimeAsync(40);
  h.finish(1,'New useful words');await vi.advanceTimersByTimeAsync(1);h.finish(0,'Old words');await vi.advanceTimersByTimeAsync(1);
  expect(h.renders.at(-1)?.[0].text).toBe('New useful words');expect(h.completed.map(c=>c.text)).toEqual(['New useful words']);
 });
 it('uses a separate final slot and cancels the same row live work immediately',async()=>{
  const h=setup({tailPolicy:'raw'});for(const who of ['a','b','c'])h.adapter.receive(speech('Interim',false,who));await vi.advanceTimersByTimeAsync(1);expect(h.calls).toHaveLength(3);
  h.adapter.receive(speech('Do not approve fifteen units.',true,'a'));await vi.advanceTimersByTimeAsync(1);expect(h.calls[0].signal.aborted).toBe(true);expect(h.calls[3].input).toMatchObject({text:'Do not approve fifteen units.',final:true});
 });
 it('cancels playback observers and every pending request on stop even when transports hang',async()=>{
  const h=setup({tailPolicy:'raw'});h.adapter.receive(speech('First'));await vi.advanceTimersByTimeAsync(1);h.adapter.receive(speech('First second'));await vi.advanceTimersByTimeAsync(40);h.adapter.stop();
  const before=h.renders.length;for(const c of h.calls)c.emit({type:'translation.completed',text:'Late'});h.adapter.receive(speech('Another',true));await vi.advanceTimersByTimeAsync(20000);
  expect(h.calls.every(c=>c.signal.aborted)).toBe(true);expect(h.completed).toHaveLength(0);expect(h.renders).toHaveLength(before);expect(h.calls).toHaveLength(2);
 });
 it('releases an ordinary unchanged trailing token only after the configured stability interval',async()=>{
  const h=setup({tailPolicy:'settled',settleMs:400});h.adapter.receive(speech('Увеличьте логотип'));await vi.advanceTimersByTimeAsync(1);expect(h.calls[0].input.text).toBe('Увеличьте');
  await vi.advanceTimersByTimeAsync(398);expect(h.calls).toHaveLength(1);await vi.advanceTimersByTimeAsync(2);expect(h.calls[1].input.text).toBe('Увеличьте логотип');
 });
 it('resets trailing stability when the ASR extends a word',async()=>{
  const h=setup({tailPolicy:'settled',settleMs:400});h.adapter.receive(speech('Пожалуйста увелич'));await vi.advanceTimersByTimeAsync(300);h.adapter.receive(speech('Пожалуйста увеличьте'));await vi.advanceTimersByTimeAsync(399);expect(h.calls).toHaveLength(1);await vi.advanceTimersByTimeAsync(2);expect(h.calls[1].input.text).toBe('Пожалуйста увеличьте');
 });
 it('never time-releases digit, number-word-prefix or negation tails',async()=>{
  expect(sensitiveTail('сор','ru')).toBe(true);expect(sensitiveTail('пят','ru')).toBe(true);expect(sensitiveTail('15','ru')).toBe(true);expect(sensitiveTail('не','ru')).toBe(true);expect(sensitiveTail('پنځ','ps')).toBe(true);
  const h=setup({tailPolicy:'settled',settleMs:400});h.adapter.receive(speech('Цена составляет сор'));await vi.advanceTimersByTimeAsync(1000);expect(h.calls).toHaveLength(1);expect(h.calls[0].input.text).toBe('Цена составляет');
  h.adapter.receive(speech('Цена составляет сорок '));await vi.advanceTimersByTimeAsync(1);expect(h.calls[1].input.text).toBe('Цена составляет сорок');
 });
 it('renders streaming additions before the translation response completes',async()=>{
  const h=setup({tailPolicy:'raw'});h.adapter.receive(speech('Live source words'));await vi.advanceTimersByTimeAsync(1);h.calls[0].emit({type:'translation.delta',delta:'Useful translated words'});
  expect(h.renders.at(-1)?.[0].text).toBe('Useful translated words');expect(h.completed).toHaveLength(0);
 });
 it('retains production display stability while a newer overlapping stream grows',async()=>{
  const h=setup({tailPolicy:'boundary',displayPolicy:'production'});h.adapter.receive(speech('Увеличьте логотип '));await vi.advanceTimersByTimeAsync(1);
  h.calls[0].emit({type:'translation.delta',delta:'Please increase the logo'});
  h.adapter.receive(speech('Увеличьте логотип на '));await vi.advanceTimersByTimeAsync(40);expect(h.calls).toHaveLength(2);
  h.calls[1].emit({type:'translation.delta',delta:'Please'});expect(h.renders.at(-1)?.[0].text).toBe('Please increase the logo');
  h.calls[1].emit({type:'translation.delta',delta:' enlarge the logo by'});expect(h.renders.at(-1)?.[0].text).toBe('Please enlarge the logo by');
  h.calls[0].emit({type:'translation.completed',text:'Please increase the logo'});expect(h.renders.at(-1)?.[0].text).toBe('Please enlarge the logo by');
 });
});
