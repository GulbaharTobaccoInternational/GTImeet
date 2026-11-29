import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {CaptionEngine,type SpeechEvent,type TranslateRequest,type TranslationEvent} from '../src/translation/caption-engine';
import {stablePartial,translationInstructions} from '../shared/translation';
import type {Segment} from '../shared/types';
const speech=(text:string,final=false,id='turn'):SpeechEvent=>({type:'speech',id,text,final,speaker:'Anna',participantId:'a',at:Date.now(),language:'pl'});
function harness(){const calls:{input:TranslateRequest;emit:(e:TranslationEvent)=>void;resolve:()=>void;reject:(e:Error)=>void;signal:AbortSignal}[]=[];const engine=new CaptionEngine('en',(input,emit,signal)=>new Promise<void>((resolve,reject)=>calls.push({input,emit,resolve,reject,signal})),()=>{});const finish=(i:number,text:string)=>{calls[i].emit({type:'translation.completed',text});calls[i].resolve()};return {engine,calls,finish};}
const live=new Set<CaptionEngine>();beforeEach(()=>vi.useFakeTimers());afterEach(()=>{for(const engine of live)engine.dispose();live.clear();vi.useRealTimers()});
function setup(){const h=harness();live.add(h.engine);return h;}
describe('Continuous translation and canonical history',()=>{
 it('translates before finalization and evolves one row without canceling its first visible response',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('We need a larger logo'));await vi.advanceTimersByTimeAsync(100);expect(calls).toHaveLength(1);engine.receive(speech('We need a larger logo by fifteen percent'));calls[0].emit({type:'translation.delta',delta:'We need a larger logo'});expect(engine.snapshot()[0].text).toContain('larger logo');expect(calls[0].signal.aborted).toBe(false);engine.receive(speech('We need a larger logo by fifteen percent.',true));finish(0,'We need a larger logo');await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(2);expect(calls[1].input.final).toBe(true);finish(1,'We need a larger logo by fifteen percent.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()).toHaveLength(1);expect(engine.snapshot()[0]).toMatchObject({final:true,text:'We need a larger logo by fifteen percent.'});});
 it('ignores late interim events after a finalized speech turn',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('Approved.',true));await vi.advanceTimersByTimeAsync(1);finish(0,'Approved.');await vi.advanceTimersByTimeAsync(1);engine.receive(speech('Approv'));expect(engine.snapshot()[0]).toMatchObject({original:'Approved.',final:true});expect(calls).toHaveLength(1)});
 it('keeps completed messages when more than three turns arrive',async()=>{const {engine,finish}=setup();for(let i=0;i<6;i++){engine.receive(speech('Line '+i,true,'turn'+i));await vi.advanceTimersByTimeAsync(1);finish(i,'Translated '+i);await vi.advanceTimersByTimeAsync(1);}expect(engine.snapshot()).toHaveLength(6);});
 it('retains readable text through a failed stream and retries',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('The deadline is Friday.',true));await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.delta',delta:'The deadline is Friday.'});calls[0].reject(new Error('connection lost'));await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toContain('Friday');await vi.advanceTimersByTimeAsync(1500);expect(calls).toHaveLength(2);finish(1,'The deadline is Friday.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].final).toBe(true)});
 it('switches language without deleting history or relabeling old text as the new language',async()=>{const {engine,finish}=setup();engine.receive(speech('Hello.',true));await vi.advanceTimersByTimeAsync(1);finish(0,'Hello.');await vi.advanceTimersByTimeAsync(1);engine.setLanguage('fr');expect(engine.snapshot()[0]).toMatchObject({text:'Hello.',language:'en',pending:true});await vi.advanceTimersByTimeAsync(1);finish(1,'Bonjour.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).toMatchObject({language:'fr',text:'Bonjour.',final:true});engine.setLanguage('en');expect(engine.snapshot()[0].text).toBe('Hello.');});
 it('restores canonical saved rows without duplicates or another translation request',async()=>{const {engine,calls}=setup();const row={id:'a:turn',participant_id:'a',speaker:'Anna',original:'Tak.',language:'pl',created_at:new Date().toISOString(),translations:{en:'Yes.'}} as Segment;engine.restore([row]);engine.restore([row]);await vi.advanceTimersByTimeAsync(5);expect(calls).toHaveLength(0);expect(engine.snapshot()).toHaveLength(1);expect(engine.snapshot()[0]).toMatchObject({id:'turn',text:'Yes.',final:true});});
 it('waits for the final translation on flush and does not submit it twice',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('Do not approve.',true));await vi.advanceTimersByTimeAsync(1);let flushed=false;void engine.flush().then(()=>flushed=true);await vi.advanceTimersByTimeAsync(100);expect(flushed).toBe(false);finish(0,'Do not approve.');await vi.advanceTimersByTimeAsync(80);expect(flushed).toBe(true);await engine.flush();expect(calls).toHaveLength(1)});
 it('catches up same-speaker chunks in order while another speaker can progress',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('First',true,'first'));await vi.advanceTimersByTimeAsync(1);engine.receive(speech('Second',true,'second'));engine.receive({...speech('Other speaker',true,'other'),participantId:'b'});await vi.advanceTimersByTimeAsync(1);expect(calls.map(x=>x.input.segmentId)).toEqual(['a:first','b:other']);finish(0,'First');await vi.advanceTimersByTimeAsync(1);expect(calls[2].input.segmentId).toBe('a:second');finish(1,'Other speaker');finish(2,'Second');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().every(x=>x.final)).toBe(true)});
 it('uses only preceding finalized turns for rolling context',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('The logo is blue.',true,'one'));await vi.advanceTimersByTimeAsync(1);finish(0,'The logo is blue.');await vi.advanceTimersByTimeAsync(1);engine.receive(speech('Move it upward.',false,'two'));await vi.advanceTimersByTimeAsync(100);expect(calls[1].input.context).toEqual([{speaker:'Anna',text:'The logo is blue.'}]);});
});
describe('Meaning-preserving partials',()=>{
 it('holds unfinished word suffixes but supports unspaced scripts',()=>{expect(stablePartial('The logo needs adjust')).toBe('The logo needs');expect(stablePartial('ロゴを大きく')).toBe('ロゴを大きく');expect(stablePartial('We')).toBe('')});
 it('constrains cleanup to speech and preserves critical facts',()=>{const prompt=translationInstructions('English',true);for(const requirement of['number','deadline','negation','approval','Never invent','do not repeat'])expect(prompt).toContain(requirement)});
});
describe('Personal speech translation switch',()=>{
 it('stops queued requests while off, retains translated history, and resumes independently',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('Saved.',true,'saved'));await vi.advanceTimersByTimeAsync(1);finish(0,'Saved translation.');await vi.advanceTimersByTimeAsync(1);engine.setEnabled(false);engine.receive(speech('New.',true,'new'));engine.setLanguage('ru');await vi.advanceTimersByTimeAsync(3000);expect(calls).toHaveLength(1);expect(engine.snapshot()[0].text).toBe('Saved translation.');await engine.flush();engine.setEnabled(true);await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(1);engine.receive(speech('Resumed.',true,'resumed'));await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(2);expect(calls[1].input.segmentId).toBe('a:resumed');});
 it('aborts an active personal translation when disabled and ignores typed records',async()=>{const {engine,calls}=setup();engine.receive(speech('Speaking.',true));await vi.advanceTimersByTimeAsync(1);engine.setEnabled(false);expect(calls[0].signal.aborted).toBe(true);engine.restore([{id:'a:typed_1',participant_id:'a',message_type:'typed',original:'Chat',created_at:new Date().toISOString(),translations:{}} as Segment]);expect(engine.snapshot()).toHaveLength(1);});
});

describe('Language switch regression',()=>{
 it('cancels an old target immediately even if its transport never settles',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('The sample is ready.',true));await vi.advanceTimersByTimeAsync(1);engine.setLanguage('hi');await vi.advanceTimersByTimeAsync(1);expect(calls[0].signal.aborted).toBe(true);expect(calls).toHaveLength(2);expect(calls[1].input.target).toBe('hi');finish(1,'नमूना तैयार है।');await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.completed',text:'Stale output'});calls[0].resolve();await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).toMatchObject({language:'hi',text:'नमूना तैयार है।',final:true});});
 it('recovers from a stalled translation without waiting forever',async()=>{const {engine,calls}=setup();engine.receive(speech('Still speaking.',true));await vi.advanceTimersByTimeAsync(20000);expect(calls[0].signal.aborted).toBe(true);expect(calls.length).toBeGreaterThan(1);});
 it('prioritizes live speech over history after a language change',async()=>{const {engine,calls}=setup();const rows=Array.from({length:12},(_,i)=>({id:'a:old'+i,participant_id:'a',speaker:'Anna',original:'Saved '+i,language:'pl',created_at:new Date(Date.now()-60000+i*1000).toISOString(),translations:{en:'Saved '+i}} as Segment));engine.restore(rows);engine.setLanguage('ru');engine.receive(speech('New live words arriving',false,'now'));await vi.advanceTimersByTimeAsync(110);expect(calls[0].input.segmentId).toBe('a:now');});
 it('renders model formatting as plain readable text',async()=>{const {engine,finish}=setup();engine.receive(speech('First. Second.',true));await vi.advanceTimersByTimeAsync(1);finish(0,'<p>First.<br>Second.</p>');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toBe('First.\nSecond.');});
});
describe('Personal speaker selection',()=>{
 it('keeps excluded originals and speaker boundaries without translating them',async()=>{const {engine,calls,finish}=setup();engine.setSpeakers(['b']);engine.receive(speech('A speaks first.',true,'first'));engine.receive({...speech('B speaks.',true,'middle'),participantId:'b'});engine.receive(speech('A speaks again.',true,'last'));await vi.advanceTimersByTimeAsync(1);expect(calls.map(c=>c.input.segmentId)).toEqual(['b:middle']);finish(0,'B speaks.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().filter(c=>!c.excluded)).toHaveLength(1);expect(engine.snapshot().filter(c=>c.excluded).map(c=>c.original)).toEqual(['A speaks first.','A speaks again.']);engine.setSpeakers(null);await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().every(c=>!c.excluded)).toBe(true);expect(calls).toHaveLength(2);});
 it('does not let a deselected speaker keep an in-flight translation slot',async()=>{const {engine,calls}=setup();engine.receive(speech('A live speech.',true));await vi.advanceTimersByTimeAsync(1);engine.setSpeakers(['b']);engine.receive({...speech('B live speech.',true),participantId:'b'});await vi.advanceTimersByTimeAsync(1);expect(calls[0].signal.aborted).toBe(true);expect(calls[1].input.segmentId).toBe('b:turn');});
});
describe('Continuous speech fairness',()=>{
 it('finishes a queued final while the next chunk keeps receiving interims',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('Older finalized chunk.',true,'first'));engine.receive(speech('Next words coming continuously',false,'next'));await vi.advanceTimersByTimeAsync(100);expect(calls[0].input.segmentId).toBe('a:next');await vi.advanceTimersByTimeAsync(2200);engine.receive(speech('Next words coming continuously while more words arrive',false,'next'));finish(0,'Interim words');await vi.advanceTimersByTimeAsync(1);expect(calls[1].input.segmentId).toBe('a:first');finish(1,'Older finalized chunk.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].final).toBe(true);});
});

it('aligns finalized ordering with the canonical audio timestamp',async()=>{const {engine}=setup();const now=Date.now();engine.receive({...speech('Earlier speech partial'),at:now});engine.receive({...speech('Earlier speech finalized.',true),at:now-1000});expect(engine.snapshot()[0].at).toBe(now-1000);engine.restore([{id:'a:turn',participant_id:'a',speaker:'Anna',original:'Earlier speech finalized.',language:'pl',created_at:new Date(now-1200).toISOString(),translations:{en:'Earlier speech finalized.'}} as Segment]);expect(engine.snapshot()[0].at).toBe(now-1200);});

it('invalidates in-flight raw translations when a separate context repair arrives',async()=>{const {engine,calls,finish}=setup();engine.receive(speech('Send [unclear] samples.',true));await vi.advanceTimersByTimeAsync(1);engine.restore([{id:'a:turn',participant_id:'a',speaker:'Anna',original:'Send [unclear] samples.',display_original:'Send blue samples.',inferred_spans:[{start:5,end:9,original:'[unclear]',evidence:'blue samples'}],language:'en',created_at:new Date().toISOString(),translations:{}} as Segment]);await vi.advanceTimersByTimeAsync(1);expect(calls[0].signal.aborted).toBe(true);expect(calls[1].input.text).toBe('Send blue samples.');calls[1].emit({type:'translation.completed',text:'Send blue samples.',spans:[{start:5,end:9,original:'[unclear]',evidence:'blue samples'}]});calls[1].resolve();await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].original).toBe('Send [unclear] samples.');expect(engine.snapshot()[0].spans).toHaveLength(1);finish(0,'Stale unmarked translation');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toBe('Send blue samples.');});


describe('Viewer OFF isolates canonical refresh from translation',()=>{
 it('freezes translated history and never imports another viewer’s translations while OFF',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('First words coming',false,'first'));await vi.advanceTimersByTimeAsync(100);calls[0].emit({type:'translation.delta',delta:'First words'});
  engine.setEnabled(false);const frozen=engine.snapshot().filter(x=>!x.excluded);expect(frozen[0]).toMatchObject({text:'First words',final:true,pending:false});
  engine.receive(speech('First words completed.',true,'first'));engine.receive(speech('New words while off',false,'off'));
  engine.restore([{id:'a:first',participant_id:'a',speaker:'Anna',original:'First words completed.',language:'pl',created_at:new Date().toISOString(),translations:{en:'Changed by other viewer.'}},{id:'a:off',participant_id:'a',speaker:'Anna',original:'New words while off.',language:'pl',created_at:new Date().toISOString(),translations:{en:'Other viewer translation.'}}] as Segment[]);
  finish(0,'Late canceled text');await vi.advanceTimersByTimeAsync(50);expect(engine.snapshot().filter(x=>!x.excluded)).toEqual(frozen);expect(calls).toHaveLength(1);
  engine.setLanguage('ru');engine.setEnabled(true);await vi.advanceTimersByTimeAsync(50);expect(calls).toHaveLength(1);expect(engine.snapshot().filter(x=>!x.excluded)).toEqual(frozen);await engine.flush();
  engine.receive(speech('Fresh resumed speech.',true,'fresh'));await vi.advanceTimersByTimeAsync(1);expect(calls[1].input).toMatchObject({segmentId:'a:fresh',target:'ru'});
 });
 it('starts OFF without creating cards or requests from original or saved translated speech',async()=>{
  const {engine,calls}=setup();engine.setEnabled(false);engine.receive(speech('Interim while off',false));engine.receive(speech('Final while off.',true));engine.restore([{id:'b:saved',participant_id:'b',speaker:'B',original:'Saved.',language:'pl',created_at:new Date().toISOString(),translations:{en:'Saved translated text.'}}] as Segment[]);
  await vi.advanceTimersByTimeAsync(1000);expect(engine.snapshot().filter(x=>!x.excluded)).toEqual([]);expect(engine.snapshot().some(x=>x.pending)).toBe(false);expect(calls).toHaveLength(0);await engine.flush();
 });
 it('rapid toggles reject stale results, enforce the speaker filter, and resume one fresh row',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Old pending speech.',true,'old'));await vi.advanceTimersByTimeAsync(1);engine.setEnabled(false);engine.setEnabled(true);engine.setEnabled(false);engine.setEnabled(true);finish(0,'Stale translation');engine.setSpeakers(['b']);engine.receive(speech('Excluded speech.',true,'excluded'));await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(1);
  engine.receive({...speech('Selected fresh speech.',true,'fresh'),participantId:'b'});await vi.advanceTimersByTimeAsync(1);finish(1,'Fresh translation.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().filter(x=>!x.excluded)).toMatchObject([{id:'fresh',text:'Fresh translation.',final:true,pending:false}]);expect(calls).toHaveLength(2);
 });
});

it('lets a new live partial proceed while the previous turn waits for final persistence',async()=>{const {engine,calls}=setup();engine.receive(speech('The previous complete sentence.',true,'previous'));await vi.advanceTimersByTimeAsync(1);engine.receive(speech('The next sentence is beginning',false,'live'));await vi.advanceTimersByTimeAsync(100);expect(calls.map(c=>c.input.segmentId)).toEqual(['a:previous','a:live']);expect(calls[0].signal.aborted).toBe(false);});

it('releases a stalled interim stream after visible output when newer speech arrives',async()=>{const {engine,calls}=setup();engine.receive(speech('Please enlarge'));await vi.advanceTimersByTimeAsync(100);calls[0].emit({type:'translation.delta',delta:'Please enlarge'});await vi.advanceTimersByTimeAsync(1300);engine.receive(speech('Please enlarge the logo by fifteen percent'));await vi.advanceTimersByTimeAsync(60);expect(calls[0].signal.aborted).toBe(true);expect(calls).toHaveLength(2);expect(calls[1].input.text).toContain('fifteen');expect(engine.snapshot()[0].text).toBe('Please enlarge');});

describe('Live capacity under final-transcript backlog',()=>{
 it('starts new speech within the 40 ms dispatch window while final translations are stalled',async()=>{
  const {engine,calls}=setup();
  for(const participantId of ['a','b','c'])engine.receive({...speech('An earlier final sentence.',true,'saved'),participantId});
  await vi.advanceTimersByTimeAsync(10);
  engine.receive({...speech('New words are arriving now',false,'live'),participantId:'d'});
  await vi.advanceTimersByTimeAsync(40);
  expect(calls.some(call=>call.input.segmentId==='d:live')).toBe(true);
  expect(calls.filter(call=>call.input.final)).toHaveLength(2);
  expect(calls.filter(call=>call.signal.aborted)).toHaveLength(0);
 });
 it('lets the pending final run after capacity is released without duplicating a completed translation',async()=>{
  const {engine,calls,finish}=setup();
  for(const participantId of ['a','b','c'])engine.receive({...speech('An earlier final sentence.',true,'saved'),participantId});
  await vi.advanceTimersByTimeAsync(1);
  finish(0,'Finished first translation.');await vi.advanceTimersByTimeAsync(1);
  expect(calls).toHaveLength(3);
  expect(new Set(calls.map(call=>call.input.segmentId)).size).toBe(3);
 });
 it('keeps three simultaneous live speakers independent of two stalled finals',async()=>{
  const {engine,calls}=setup();
  for(const participantId of ['a','b'])engine.receive({...speech('An earlier final sentence.',true,'saved'),participantId});
  await vi.advanceTimersByTimeAsync(1);
  for(const participantId of ['c','d','e'])engine.receive({...speech('New words are arriving now',false,'live'),participantId});
  await vi.advanceTimersByTimeAsync(40);
  expect(calls.filter(call=>!call.input.final)).toHaveLength(3);
  expect(calls.filter(call=>call.input.final)).toHaveLength(2);
 });
});

describe('Translation consumers share completed text safely',()=>{
 it('reports the exact translated source rather than a newer ASR partial',async()=>{
  const observer=vi.fn(),calls:{input:TranslateRequest;emit:(event:TranslationEvent)=>void;resolve:()=>void}[]=[];
  const engine=new CaptionEngine('en',(input,emit)=>new Promise<void>(resolve=>calls.push({input,emit,resolve})),()=>{},true,observer);live.add(engine);
  engine.receive(speech('The blue color is approved.'));
  await vi.advanceTimersByTimeAsync(50);
  engine.receive(speech('The blue color is approved. Change the logo later.'));
  calls[0].emit({type:'translation.completed',text:'The blue color is approved.'});calls[0].resolve();
  await vi.advanceTimersByTimeAsync(1);
  expect(observer).toHaveBeenCalledTimes(1);
  expect(observer.mock.calls[0][0]).toMatchObject({key:'a:turn',source:'The blue color is approved.',text:'The blue color is approved.',sourceFinal:false,language:'en'});
 });
 it('never notifies playback consumers for OFF, old languages, restored history or disposed requests',async()=>{
  const observer=vi.fn(),calls:{emit:(event:TranslationEvent)=>void;resolve:()=>void}[]=[];
  const engine=new CaptionEngine('en',(_input,emit)=>new Promise<void>(resolve=>calls.push({emit,resolve})),()=>{},true,observer);live.add(engine);
  engine.receive(speech('An old language request.',true,'first'));await vi.advanceTimersByTimeAsync(1);
  engine.setLanguage('ru');await vi.advanceTimersByTimeAsync(1);
  calls[0].emit({type:'translation.completed',text:'Old English output.'});calls[0].resolve();
  engine.setEnabled(false);calls[1].emit({type:'translation.completed',text:'Canceled Russian output.'});calls[1].resolve();
  engine.restore([{id:'b:saved',participant_id:'b',speaker:'B',original:'Saved.',language:'pl',created_at:new Date().toISOString(),translations:{en:'Old history.'}}] as Segment[]);
  engine.setEnabled(true);engine.receive(speech('Fresh speech.',true,'next'));await vi.advanceTimersByTimeAsync(1);
  engine.dispose();calls[2].emit({type:'translation.completed',text:'Disposed output.'});calls[2].resolve();
  await vi.advanceTimersByTimeAsync(1);expect(observer).not.toHaveBeenCalled();
 });
});

describe('Explicit source-language captions',()=>{
 it('shows partials immediately without translating or withholding the latest word',async()=>{
  const {engine,calls}=setup();engine.receive({...speech('The logo is ready'),language:'en'});await vi.advanceTimersByTimeAsync(1);
  expect(engine.snapshot()[0]).toMatchObject({text:'The logo is ready',final:false,language:'en'});expect(calls).toHaveLength(0);
  engine.receive({...speech('The logo is ready for review'),language:'en'});await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toBe('The logo is ready for review');
  engine.receive({...speech('The logo is ready for review.',true),language:'en'});await vi.advanceTimersByTimeAsync(1);await engine.flush();expect(calls).toHaveLength(0);expect(engine.snapshot()[0]).toMatchObject({final:true,pending:false});
 });
 it('does not assume the language of automatic-detection speech',async()=>{const {engine,calls}=setup();engine.receive({...speech('The logo is ready.'),language:'auto'});await vi.advanceTimersByTimeAsync(50);expect(calls).toHaveLength(1)});
 it('bypasses saturated translation capacity and still stops immediately when OFF',async()=>{
  const {engine,calls}=setup();for(const participantId of ['a','b'])engine.receive({...speech('Final foreign words.',true,'final'),participantId});await vi.advanceTimersByTimeAsync(1);
  for(const participantId of ['c','d','e'])engine.receive({...speech('Foreign words arriving',false,'live'),participantId});await vi.advanceTimersByTimeAsync(40);expect(calls).toHaveLength(5);
  engine.receive({...speech('Original English words',false,'original'),participantId:'f',language:'en'});await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().find(x=>x.id==='original')?.text).toBe('Original English words');
  engine.setEnabled(false);engine.receive({...speech('New English words',false,'off'),participantId:'f',language:'en'});await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot().find(x=>x.id==='off')?.text).toBe('');expect(calls).toHaveLength(5);
 });
 it('corrects same-language source and inferred spans without playing restored history',async()=>{
  const observer=vi.fn(),translate=vi.fn(),engine=new CaptionEngine('en',translate,()=>{},true,observer);live.add(engine);
  const row={id:'a:saved',participant_id:'a',speaker:'A',original:'Send [unclear] samples.',display_original:'Send blue samples.',inferred_spans:[{start:5,end:9,original:'[unclear]',evidence:'blue samples'}],language:'en',created_at:new Date().toISOString(),translations:{en:'Old incorrect model wording.'}} as Segment;
  engine.restore([row]);await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).toMatchObject({original:'Send [unclear] samples.',text:'Send blue samples.',spans:[{start:5,end:9}],final:true});expect(translate).not.toHaveBeenCalled();expect(observer).not.toHaveBeenCalled();
  engine.restore([{...row,display_original:'Send red samples.',inferred_spans:[{start:5,end:8,original:'[unclear]',evidence:'red samples'}],translations:{}}]);await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).toMatchObject({text:'Send red samples.',spans:[{start:5,end:8}]});
 });
 it('supplies matching source-language output to the voice observer only for fresh speech',async()=>{
  const observer=vi.fn(),engine=new CaptionEngine('en',vi.fn(),()=>{},true,observer);live.add(engine);engine.receive({...speech('Fresh English sentence.',true),language:'en'});await vi.advanceTimersByTimeAsync(1);
  expect(observer).toHaveBeenCalledTimes(1);expect(observer.mock.calls[0][0]).toMatchObject({source:'Fresh English sentence.',text:'Fresh English sentence.',sourceFinal:true,language:'en'});
 });
});

describe('Provider-complete speech remains distinct from corrected transcript',()=>{
 it('translates the complete live utterance immediately without marking it canonical',async()=>{
  const {engine,calls,finish}=setup();engine.receive({...speech('The blue color is approved'),utteranceComplete:true});await vi.advanceTimersByTimeAsync(1);
  expect(calls[0].input).toMatchObject({text:'The blue color is approved',final:false});finish(0,'The blue color is approved.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].final).toBe(false);
  engine.receive(speech('The blue color was NOT approved.',true));await vi.advanceTimersByTimeAsync(1);expect(calls[1].input.final).toBe(true);finish(1,'The blue color was not approved.');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).toMatchObject({final:true,text:'The blue color was not approved.'});
 });
 it('promotes an already translated identical complete clause without another API call',async()=>{
  const observer=vi.fn(),calls:{emit:(event:TranslationEvent)=>void;resolve:()=>void}[]=[];
  const engine=new CaptionEngine('en',(_input,emit)=>new Promise<void>(resolve=>calls.push({emit,resolve})),()=>{},true,observer);live.add(engine);
  engine.receive(speech('A complete sentence.'));await vi.advanceTimersByTimeAsync(50);calls[0].emit({type:'translation.completed',text:'A complete sentence.'});calls[0].resolve();await vi.advanceTimersByTimeAsync(1);
  engine.receive({...speech('A complete sentence.'),utteranceComplete:true});await vi.advanceTimersByTimeAsync(1);
  expect(calls).toHaveLength(1);expect(observer).toHaveBeenCalledTimes(2);expect(observer.mock.calls[1][0]).toMatchObject({sourceComplete:true,sourceFinal:false,sourceLanguage:'pl',source:'A complete sentence.'});
  engine.receive(speech('A late unfinished'));expect(engine.snapshot()[0].original).toBe('A complete sentence.');
 });
});

describe('Immutable caption snapshots',()=>{
 it('retains untouched caption references while new live speech changes',async()=>{
  const {engine,finish}=setup();engine.receive(speech('History.',true,'old'));await vi.advanceTimersByTimeAsync(1);finish(0,'Old translation.');await vi.advanceTimersByTimeAsync(1);
  const before=engine.snapshot();engine.receive(speech('Live words',false,'new'));const after=engine.snapshot();expect(after[0]).toBe(before[0]);expect(Object.isFrozen(after[0])).toBe(true);expect(Object.isFrozen(after[0].spans)).toBe(true);
  engine.setSpeakers(['b']);expect(engine.snapshot()[0]).not.toBe(before[0]);expect(engine.snapshot()[0].excluded).toBe(true);
 });
 it('invalidates snapshots on errors, OFF and target-language changes',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Pending sentence.',true));await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.delta',delta:'Visible partial.'});const partial=engine.snapshot()[0];
  calls[0].reject(new Error('temporary failure'));await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0]).not.toBe(partial);
  engine.setEnabled(false);const paused=engine.snapshot()[0];expect(paused).toMatchObject({pending:false,translationPaused:true});engine.setLanguage('ru');expect(engine.snapshot()[0]).not.toBe(paused);expect(engine.snapshot()[0].text).toBe('Visible partial.');
 });
});

describe('Bounded overlapping live revisions',()=>{
 it('starts a newer whole-word input without waiting for the previous response, and coalesces further updates',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Please increase '));await vi.advanceTimersByTimeAsync(1);
  engine.receive(speech('Please increase the logo '));await vi.advanceTimersByTimeAsync(40);expect(calls).toHaveLength(2);expect(calls.every(c=>!c.signal.aborted)).toBe(true);
  for(let i=1;i<=30;i++)engine.receive(speech(`Please increase the logo by ${i} percent `));
  await vi.advanceTimersByTimeAsync(100);expect(calls).toHaveLength(2);
  finish(0,'Please increase');await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(3);expect(calls[2].input.text).toBe('Please increase the logo by 30 percent');
 });
 it('does not retranslate an unfinished suffix or duplicate a source already in flight',async()=>{
  const {engine,calls}=setup();engine.receive(speech('Please increase the logo b'));await vi.advanceTimersByTimeAsync(1);
  engine.receive(speech('Please increase the logo by'));await vi.advanceTimersByTimeAsync(100);expect(calls).toHaveLength(1);
  engine.receive(speech('Please increase the logo by '));await vi.advanceTimersByTimeAsync(1);expect(calls).toHaveLength(2);expect(calls[1].input.text).toBe('Please increase the logo by');
 });
 it('retries a failed stable input when only its unfinished suffix has changed',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Please increase the logo b'));await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.delta',delta:'Please'});
  engine.receive(speech('Please increase the logo by'));await vi.advanceTimersByTimeAsync(50);calls[0].reject(new Error('Stream interrupted'));await vi.advanceTimersByTimeAsync(1000);expect(calls).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(501);expect(calls).toHaveLength(2);expect(calls[1].input.text).toBe('Please increase the logo');finish(1,'Please increase the logo');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toBe('Please increase the logo');
 });
 it('keeps an aged visible stream alive when the new raw suffix selects the same stable source',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Please increase the logo b'));await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.delta',delta:'Please'});await vi.advanceTimersByTimeAsync(1230);
  engine.receive(speech('Please increase the logo by'));await vi.advanceTimersByTimeAsync(100);expect(calls[0].signal.aborted).toBe(false);expect(calls).toHaveLength(1);
  finish(0,'Please increase the logo');await vi.advanceTimersByTimeAsync(1);expect(engine.snapshot()[0].text).toBe('Please increase the logo');expect(calls).toHaveLength(1);
 });
 it('gives idle speakers capacity before overlapping one fast speaker and preserves both pools',async()=>{
  const {engine,calls}=setup();for(const participantId of ['d','e'])engine.receive({...speech('Final prior speech.',true,'final'),participantId});await vi.advanceTimersByTimeAsync(1);
  engine.receive(speech('First live words '));await vi.advanceTimersByTimeAsync(1);
  engine.receive(speech('First live words continued '));for(const participantId of ['b','c'])engine.receive({...speech('Other live words ',false),participantId});await vi.advanceTimersByTimeAsync(50);
  expect(calls.filter(c=>!c.input.final).map(c=>c.input.segmentId).sort()).toEqual(['a:turn','b:turn','c:turn']);expect(calls.filter(c=>c.input.final)).toHaveLength(2);
 });
 it('bounds continuous chunks from one speaker and frees all capacity synchronously on OFF',async()=>{
  const {engine,calls}=setup();for(let i=0;i<20;i++)engine.receive(speech(`Continuous chunk ${i} `,false,`chunk${i}`));await vi.advanceTimersByTimeAsync(100);
  expect(calls).toHaveLength(2);expect(calls.every(call=>call.input.segmentId.startsWith('a:'))).toBe(true);
  engine.setEnabled(false);expect(calls.every(call=>call.signal.aborted)).toBe(true);
  expect((engine as unknown as {tasks:Map<string,unknown>}).tasks.size).toBe(0);expect((engine as unknown as {due:Map<string,unknown>}).due.size).toBe(0);
  engine.setEnabled(true);engine.receive({...speech('A different speaker begins ',false,'fresh'),participantId:'b'});await vi.advanceTimersByTimeAsync(1);
  expect(calls).toHaveLength(3);expect(calls[2].input.segmentId).toBe('b:fresh');
 });
 it('preserves the 85 percent display guard and rejects an older completion and error after a newer paint',async()=>{
  const observer=vi.fn(),calls:{emit:(event:TranslationEvent)=>void;resolve:()=>void;reject:(e:Error)=>void}[]=[];
  const engine=new CaptionEngine('en',(_input,emit)=>new Promise<void>((resolve,reject)=>calls.push({emit,resolve,reject})),()=>{},true,observer);live.add(engine);
  engine.receive(speech('Please increase the logo '));await vi.advanceTimersByTimeAsync(1);calls[0].emit({type:'translation.delta',delta:'Please increase the logo'});
  engine.receive(speech('Please increase the logo by '));await vi.advanceTimersByTimeAsync(40);calls[1].emit({type:'translation.delta',delta:'Please'});expect(engine.snapshot()[0].text).toBe('Please increase the logo');
  calls[1].emit({type:'translation.completed',text:'Please enlarge the logo by'});calls[1].resolve();await vi.advanceTimersByTimeAsync(1);
  calls[0].emit({type:'translation.completed',text:'Old stale words'});calls[0].reject(new Error('Old transport failure'));await vi.advanceTimersByTimeAsync(1600);
  expect(engine.snapshot()[0].text).toBe('Please enlarge the logo by');expect(observer.mock.calls.map(c=>c[0].text)).toEqual(['Please enlarge the logo by']);expect(calls).toHaveLength(2);
 });
 it('cancels both live revisions for a canonical final and flushes without duplicating it',async()=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Do not approve '));await vi.advanceTimersByTimeAsync(1);engine.receive(speech('Do not approve blue packaging '));await vi.advanceTimersByTimeAsync(40);
  engine.receive(speech('Do not approve blue packaging yet.',true));await vi.advanceTimersByTimeAsync(1);expect(calls.slice(0,2).every(c=>c.signal.aborted)).toBe(true);expect(calls[2].input.final).toBe(true);
  const flushing=engine.flush();finish(0,'Approve old packaging');finish(1,'Approve blue packaging');finish(2,'Do not approve blue packaging yet.');await vi.advanceTimersByTimeAsync(80);await flushing;
  expect(engine.snapshot()[0]).toMatchObject({text:'Do not approve blue packaging yet.',final:true});expect(calls).toHaveLength(3);
 });
 it.each(['off','language','speakers'] as const)('invalidates all overlapping revisions synchronously on %s',async mode=>{
  const {engine,calls,finish}=setup();engine.receive(speech('Old live words '));await vi.advanceTimersByTimeAsync(1);engine.receive(speech('Old live words continued '));await vi.advanceTimersByTimeAsync(40);
  if(mode==='off')engine.setEnabled(false);else if(mode==='language')engine.setLanguage('ru');else engine.setSpeakers(['b']);
  expect(calls.slice(0,2).every(c=>c.signal.aborted)).toBe(true);finish(0,'Old one');finish(1,'Old two');await vi.advanceTimersByTimeAsync(60);expect(engine.snapshot()[0].text).not.toContain('Old');
  if(mode==='language'){expect(calls[2].input.target).toBe('ru');expect(calls).toHaveLength(3);}else expect(calls).toHaveLength(2);
 });
});
