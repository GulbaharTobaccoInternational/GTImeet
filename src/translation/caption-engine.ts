import type {Caption,RoomEvent,Segment,InferredSpan} from '../../shared/types';
import {plainTranslation,stablePartial,type TranslationContext} from '../../shared/translation';
import {latency} from './latency';
export type SpeechEvent=Extract<RoomEvent,{type:'speech'}>;
type Translation={spans?:InferredSpan[];text:string;source:string;final:boolean;revision:number;requestId?:string;updatedAt:number};
type Entry={paused?:Caption|null;derived?:string;speech:SpeechEvent;revision:number;translations:Map<string,Translation>;lastRequest:number;receivedAt:number;last?:Translation&{language:string};error?:string};
export type TranslateRequest={text:string;target:string;sourceLanguage?:string;final:boolean;segmentId:string;context:TranslationContext[]};
export type TranslationEvent={model?:string;spans?:InferredSpan[];type:string;delta?:string;text?:string;message?:string;timing?:Record<string,unknown>};
export type Translator=(input:TranslateRequest,onEvent:(event:TranslationEvent)=>void,signal:AbortSignal)=>Promise<void>;
type Task={hasOutput?:boolean;controller:AbortController;promise:Promise<void>;speaker:string;final:boolean;background:boolean};
export class CaptionEngine {
 private records=new Map<string,Entry>();
 private due=new Map<string,number>();
 private tasks=new Map<string,Task>();
 private timer?:ReturnType<typeof setTimeout>;
 private disposed=false;
 private enabled=true;
 private generation=0;
 private speakers:Set<string>|null=null;
 private visible=new Set<string>();
 constructor(private language:string,private translate:Translator,private changed:(captions:Caption[],error:string)=>void,enabled=true){this.enabled=enabled;}
 private included(entry:Entry){return !this.speakers||this.speakers.has(entry.speech.participantId);}
 receive(speech:SpeechEvent){
  const key=`${speech.participantId}:${speech.id}`,record=this.records.get(key);
  if(record?.speech.final&&!speech.final)return;
  if(record&&record.speech.text===speech.text&&record.speech.final===speech.final)return;
  const entry:Entry=record||{speech,revision:0,translations:new Map(),lastRequest:0,receivedAt:Date.now()};
  entry.paused=this.enabled?undefined:entry.paused??null;entry.speech={...speech,at:speech.final?speech.at:record?.speech.at||speech.at};entry.receivedAt=Date.now();entry.revision++;this.records.set(key,entry);
  latency('speech_received',key,{...speech.timing,final:speech.final});
  const task=this.tasks.get(`${key}|${this.language}`);if(task&&!task.final&&task.hasOutput&&Date.now()-entry.lastRequest>=1200)task.controller.abort();
  this.schedule(key,speech.final?0:Math.max(40,650-(Date.now()-entry.lastRequest)));this.publish();
 }
 restore(segments:Segment[]){
  for(const segment of segments){
   if(segment.message_type==='typed')continue;
   const id=segment.id.startsWith(segment.participant_id+':')?segment.id.slice(segment.participant_id.length+1):segment.id,key=`${segment.participant_id}:${id}`;
   let entry=this.records.get(key);
   if(!entry){entry={speech:{type:'speech',id,participantId:segment.participant_id,speaker:segment.speaker,text:segment.original,language:segment.language,final:true,at:Date.parse(segment.created_at)},revision:1,translations:new Map(),lastRequest:0,receivedAt:0,paused:this.enabled?undefined:null};this.records.set(key,entry);}
   if(!entry.speech.final){entry.speech={...entry.speech,text:segment.original,language:segment.language,final:true};entry.revision++;}
   const derived=segment.display_original||segment.original;
   if((entry.derived||entry.speech.text)!==derived){for(const [taskKey,task]of this.tasks)if(taskKey.startsWith(key+'|')){task.controller.abort();this.tasks.delete(taskKey);}entry.revision++;entry.translations.clear();entry.last=undefined;}entry.derived=derived;
   entry.speech.at=Date.parse(segment.created_at);
   if(entry.paused===undefined)for(const [language,text]of Object.entries(segment.translations))if(!entry.translations.get(language)?.final)entry.translations.set(language,{text:plainTranslation(text),source:derived,spans:segment.translation_spans?.[language]||[],final:true,revision:entry.revision,updatedAt:Date.parse(segment.created_at)});
   if(!entry.translations.get(this.language)?.final)this.schedule(key,0);
  }
  this.publish();
 }
 // Paused rows retain only already-visible history; canonical refresh must not opt the viewer back in.
 private cancelTasks(){this.generation++;for(const task of this.tasks.values())task.controller.abort();this.tasks.clear();clearTimeout(this.timer);this.due.clear();}
 setLanguage(language:string){if(language===this.language)return;this.cancelTasks();this.language=language;for(const [key,entry]of this.records){entry.error=undefined;this.schedule(key,0);}this.publish();}
 setEnabled(enabled:boolean){if(this.enabled===enabled)return;if(!enabled){for(const caption of this.snapshot()){const entry=this.records.get(`${caption.participantId}:${caption.id}`)!;entry.paused=caption.text?{...caption,final:true,pending:false,translationPaused:true}:null;entry.error=undefined;}}this.cancelTasks();this.enabled=enabled;this.publish();}
 setSpeakers(ids:string[]|null){const next=ids?new Set(ids):null;if(JSON.stringify(next?[...next].sort():null)===JSON.stringify(this.speakers?[...this.speakers].sort():null))return;this.cancelTasks();this.speakers=next;for(const key of this.records.keys())this.schedule(key,0);this.publish();}
 setVisible(keys:string[]){this.visible=new Set(keys);this.wake();}
 private priority(key:string){const e=this.records.get(key)!;const age=Date.now()-e.receivedAt;return e.speech.final&&age>=2000&&age<60000?-1:!e.speech.final?0:age<8000?1:this.visible.has(key)?2:3;}
 private ordered(){return [...this.due.keys()].sort((a,b)=>this.priority(a)-this.priority(b)||this.records.get(b)!.speech.at-this.records.get(a)!.speech.at);}
 private schedule(key:string,delay:number){if(this.disposed||!this.enabled||!this.included(this.records.get(key)!)||this.records.get(key)!.paused!==undefined)return;const next=Date.now()+delay;this.due.set(key,Math.min(next,this.due.get(key)??Infinity));this.wake();}
 private eligible(){const busy=new Set([...this.tasks.values()].map(t=>`${t.speaker}|${t.final}`));const background=[...this.tasks.values()].some(t=>t.background);return this.ordered().filter(key=>{const speech=this.records.get(key)!.speech;if(speech.final&&[...this.due.keys()].some(other=>{const e=this.records.get(other)!;return !e.speech.final&&!e.lastRequest&&e.speech.participantId===speech.participantId;}))return false;const speaker=`${speech.participantId}|${speech.final}`;if(this.tasks.has(`${key}|${this.language}`)||busy.has(speaker))return false;busy.add(speaker);return this.priority(key)<2||!background;});}
 private wake(){clearTimeout(this.timer);if(this.disposed||!this.enabled||!this.due.size||this.tasks.size>=3)return;const eligible=this.eligible();if(eligible.length)this.timer=setTimeout(()=>this.pump(),Math.max(0,Math.min(...eligible.map(key=>this.due.get(key)!))-Date.now()));}
 private pump(){
  if(this.disposed||!this.enabled)return;
  for(const key of this.eligible()){
   if(this.tasks.size>=3)break;
   if(this.due.get(key)!>Date.now())continue;
   const entry=this.records.get(key)!,target=this.language;
   if(this.priority(key)>=2&&[...this.tasks.values()].some(t=>t.background))continue;
   this.due.delete(key);const cached=entry.translations.get(target);
   if(!entry.error&&cached?.source===(entry.derived||entry.speech.text)&&cached.final===entry.speech.final)continue;
   const text=entry.speech.final?(entry.derived||entry.speech.text):stablePartial(entry.speech.text);
   if(!text||!entry.error&&!entry.speech.final&&cached?.source===text)continue;
   this.run(key,entry,target,text);
  }
  this.wake();
 }
 private run(key:string,entry:Entry,target:string,text:string){
  const speech={...entry.speech,text},revision=entry.revision,generation=this.generation,taskKey=`${key}|${target}`,controller=new AbortController(),requestId=crypto.randomUUID();
  entry.lastRequest=Date.now();
  const context=[...this.records.values()].filter(x=>x!==entry&&x.speech.final&&x.speech.at<=speech.at).sort((a,b)=>a.speech.at-b.speech.at).slice(-3).map(x=>({speaker:x.speech.speaker,text:x.speech.text.slice(-500)}));
  latency('translation_request',key,{requestId,...speech.timing,final:speech.final,target});
  let output='',spans:InferredSpan[]=[],completed=false,timedOut=false;
  const current=()=>!this.disposed&&!controller.signal.aborted&&this.enabled&&generation===this.generation;
  const paint=(final:boolean,complete=false)=>{
   if(!current())return;const previous=entry.translations.get(target),clean=plainTranslation(output);
   if(previous&&previous.revision>revision)return;
   if(!complete&&!final&&previous&&previous.revision<revision&&clean.length<previous.text.length*.85)return;
   const value={text:clean,spans,source:text,final,revision,requestId,updatedAt:Date.now()};entry.translations.set(target,value);entry.last={...value,language:target};entry.error=undefined;this.publish();
  };
  // Race cancellation independently of the transport. A hung reader must never retain a queue slot.
  const canceled=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error(timedOut?'Translation timed out. Retrying…':'Translation canceled.')),{once:true}));
  const timeout=setTimeout(()=>{timedOut=true;controller.abort();},15000);
  const task:Task={controller,promise:Promise.resolve(),speaker:speech.participantId,final:speech.final,background:this.priority(key)>=2};
  this.tasks.set(taskKey,task);
  const work=Promise.resolve().then(()=>{if(!current())return;return this.translate({text,target,sourceLanguage:speech.language,final:speech.final,segmentId:key,context},event=>{
   if(!current())return;
   if(event.type==='translation.model')latency('translation_model',key,{requestId,model:event.model});
   if(event.type==='translation.started')latency('translation_started',key,{requestId,...event.timing});
   if(event.type==='translation.delta'){task.hasOutput=true;if(!output)latency('translation_response',key,{requestId,...event.timing});output+=event.delta||'';paint(false);}
   if(event.type==='translation.completed'){completed=true;output=event.text||output;spans=event.spans||[];if(!plainTranslation(output))throw new Error('Translation returned no text.');paint(speech.final,true);latency('translation_completed',key,{requestId,...event.timing});}
   if(event.type==='translation.error')throw new Error(event.message||'Translation is catching up.');
  },controller.signal);});
  task.promise=Promise.race([work,canceled]).then(()=>{if(!completed&&current())throw new Error('Translation was interrupted.');}).catch(error=>{
   if(this.disposed||generation!==this.generation||controller.signal.aborted&&!timedOut)return;
   entry.error=error instanceof Error?error.message:'Translation is catching up.';this.publish();if(!/authorized|expired/i.test(entry.error))this.schedule(key,1500);
  }).finally(()=>{
   clearTimeout(timeout);controller.abort();
   // A late callback from an old generation cannot remove its replacement.
   if(this.tasks.get(taskKey)!==task)return;
   this.tasks.delete(taskKey);
   if(!this.disposed){if(entry.revision!==revision&&target===this.language)this.schedule(key,entry.speech.final?0:Math.max(0,650-(Date.now()-entry.lastRequest)));this.pump();}
  });
 }
 snapshot():Caption[]{return [...this.records.values()].sort((a,b)=>a.speech.at-b.speech.at).map(entry=>{if(entry.paused)return {...entry.paused,excluded:!this.included(entry)};const cached=entry.translations.get(this.language),shown=cached||entry.last;return {excluded:entry.paused===null||!this.included(entry),translationPaused:entry.paused===null,id:entry.speech.id,participantId:entry.speech.participantId,speaker:entry.speech.speaker,original:entry.speech.text,sourceLanguage:entry.speech.language,text:entry.paused===null?'':shown?.text||'',spans:shown?.spans||[],language:cached?this.language:entry.last?.language||(!this.enabled?entry.speech.language||'auto':this.language),final:entry.paused===null||(!this.enabled||!!cached?.final)&&entry.speech.final,at:entry.speech.at,updatedAt:shown?.updatedAt||entry.speech.at,pending:this.enabled&&entry.paused===undefined&&(!cached||!!entry.error||cached.source!==(entry.derived||entry.speech.text)||!cached.final),requestId:shown?.requestId,timing:entry.speech.timing};});}
 private publish(){if(!this.disposed){const entries=[...this.records.values()].filter(entry=>this.included(entry)&&entry.paused===undefined);this.changed(this.snapshot(),entries.find(x=>x.error&&/authorized|expired/i.test(x.error))?.error||(entries.some(x=>x.error)?'Translation catching up…':''));}}
 async flush(){if(!this.enabled)return;for(const [key,entry]of this.records)if(entry.speech.final)this.schedule(key,0);const deadline=Date.now()+20000;while(Date.now()<deadline){if(!this.enabled)return;this.pump();if(![...this.records.values()].some(entry=>entry.paused===undefined&&this.included(entry)&&entry.speech.final&&(!entry.translations.get(this.language)?.final||entry.translations.get(this.language)?.source!==(entry.derived||entry.speech.text))))return;await new Promise(resolve=>setTimeout(resolve,60));}throw new Error('Some translations are still saving. Please try again.');}
 dispose(){this.disposed=true;this.cancelTasks();}
}
