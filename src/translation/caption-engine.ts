import type {Caption,RoomEvent,Segment,InferredSpan} from '../../shared/types';
import {plainTranslation,stablePartial,type TranslationContext} from '../../shared/translation';
import {latency} from './latency';
export type SpeechEvent=Extract<RoomEvent,{type:'speech'}>;
type Translation={spans?:InferredSpan[];text:string;source:string;final:boolean;completed?:boolean;sourceComplete?:boolean;revision:number;requestId?:string;updatedAt:number};
type Snapshot={generation:number;revision:number;shown?:Translation;paused?:Caption|null;at:number;error?:string;caption:Caption};
type Entry={snapshot?:Snapshot;paused?:Caption|null;derived?:string;inferredSpans?:InferredSpan[];speech:SpeechEvent;revision:number;translations:Map<string,Translation>;lastRequest:number;receivedAt:number;last?:Translation&{language:string};error?:string};
export type TranslateRequest={text:string;target:string;sourceLanguage?:string;final:boolean;segmentId:string;context:TranslationContext[]};
export type TranslationEvent={model?:string;spans?:InferredSpan[];type:string;delta?:string;text?:string;message?:string;timing?:Record<string,unknown>};
/** A completed provider revision and the exact source it translated, never a newer ASR partial. */
export type CompletedCaption={key:string;participantId:string;id:string;speaker:string;source:string;text:string;language:string;sourceLanguage?:string;sourceFinal:boolean;sourceComplete?:boolean;timing:SpeechEvent['timing'];at:number};
export type Translator=(input:TranslateRequest,onEvent:(event:TranslationEvent)=>void,signal:AbortSignal)=>Promise<void>;
type Task={key:string;target:string;revision:number;text:string;startedAt:number;hasOutput?:boolean;controller:AbortController;promise:Promise<void>;speaker:string;final:boolean;background:boolean};
export class CaptionEngine {
 private records=new Map<string,Entry>();
 private due=new Map<string,number>();
 private queuedAt=new Map<string,number>();
 private tasks=new Map<string,Task>();
 private timer?:ReturnType<typeof setTimeout>;
 private disposed=false;
 private enabled=true;
 private generation=0;
 private speakers:Set<string>|null=null;
 private visible=new Set<string>();
 private orderedRecords:Entry[]=[];
 private orderDirty=true;
 constructor(private language:string,private translate:Translator,private changed:(captions:Caption[],error:string)=>void,enabled=true,private completed?:(caption:CompletedCaption)=>void){this.enabled=enabled;}
 private chronological(){if(this.orderDirty){this.orderedRecords=[...this.records.values()].sort((a,b)=>a.speech.at-b.speech.at);this.orderDirty=false;}return this.orderedRecords;}
 private included(entry:Entry){return !this.speakers||this.speakers.has(entry.speech.participantId);}
 receive(speech:SpeechEvent){
  const key=`${speech.participantId}:${speech.id}`,record=this.records.get(key);
  if(record?.speech.final&&!speech.final)return;
  if(record?.speech.utteranceComplete&&!speech.final&&!speech.utteranceComplete)return;
  if(record&&record.speech.text===speech.text&&record.speech.final===speech.final&&!!record.speech.utteranceComplete===!!speech.utteranceComplete)return;
  const entry:Entry=record||{speech,revision:0,translations:new Map(),lastRequest:0,receivedAt:Date.now()};
  const at=speech.final?speech.at:record?.speech.at||speech.at;if(!record||record.speech.at!==at)this.orderDirty=true;
  entry.paused=this.enabled?undefined:entry.paused??null;entry.speech={...speech,at};entry.receivedAt=Date.now();entry.revision++;this.records.set(key,entry);
  latency('speech_received',key,{...speech.timing,final:speech.final});
  for(const [taskKey,task]of this.tasks)if(task.key===key&&(speech.final||!task.final&&task.hasOutput&&task.text!==this.source(entry)&&Date.now()-task.startedAt>=1200))this.cancelTask(taskKey,task);
  this.schedule(key,speech.final||speech.utteranceComplete||speech.language===this.language?0:Math.max(0,40-(Date.now()-entry.lastRequest)));this.publish();
 }
 restore(segments:Segment[]){
  for(const segment of segments){
   if(segment.message_type==='typed')continue;
   const id=segment.id.startsWith(segment.participant_id+':')?segment.id.slice(segment.participant_id.length+1):segment.id,key=`${segment.participant_id}:${id}`;
   let entry=this.records.get(key);
   if(!entry){entry={speech:{type:'speech',id,participantId:segment.participant_id,speaker:segment.speaker,text:segment.original,language:segment.language,final:true,at:Date.parse(segment.created_at)},revision:1,translations:new Map(),lastRequest:0,receivedAt:0,paused:this.enabled?undefined:null};this.records.set(key,entry);this.orderDirty=true;}
   if(!entry.speech.final){entry.speech={...entry.speech,text:segment.original,language:segment.language,final:true};entry.revision++;}
   const derived=segment.display_original||segment.original;
   if((entry.derived||entry.speech.text)!==derived||JSON.stringify(entry.inferredSpans||[])!==JSON.stringify(segment.inferred_spans||[])){for(const [taskKey,task]of this.tasks)if(taskKey.startsWith(key+'|')){task.controller.abort();this.tasks.delete(taskKey);}entry.revision++;entry.translations.clear();entry.last=undefined;}entry.derived=derived;entry.inferredSpans=segment.inferred_spans;
   if(entry.speech.at!==Date.parse(segment.created_at))this.orderDirty=true;entry.speech.at=Date.parse(segment.created_at);
   if(entry.paused===undefined)for(const [language,text]of Object.entries(segment.translations))if(!entry.translations.get(language)?.final)entry.translations.set(language,{text:plainTranslation(text),source:derived,spans:segment.translation_spans?.[language]||[],final:true,revision:entry.revision,updatedAt:Date.parse(segment.created_at)});
   if(!entry.translations.get(this.language)?.final||entry.speech.language===this.language&&entry.translations.get(this.language)?.text!==derived)this.schedule(key,0);
  }
  this.publish();
 }
 // Paused rows retain only already-visible history; canonical refresh must not opt the viewer back in.
 private cancelTasks(){this.generation++;for(const task of this.tasks.values())task.controller.abort();this.tasks.clear();clearTimeout(this.timer);this.due.clear();this.queuedAt.clear();}
 setLanguage(language:string){if(language===this.language)return;this.cancelTasks();this.language=language;for(const [key,entry]of this.records){entry.error=undefined;this.schedule(key,0);}this.publish();}
 setEnabled(enabled:boolean){if(this.enabled===enabled)return;if(!enabled){for(const caption of this.snapshot()){const entry=this.records.get(`${caption.participantId}:${caption.id}`)!;entry.paused=caption.text?{...caption,final:true,pending:false,translationPaused:true}:null;entry.error=undefined;}}this.cancelTasks();this.enabled=enabled;this.publish();}
 setSpeakers(ids:string[]|null){const next=ids?new Set(ids):null;if(JSON.stringify(next?[...next].sort():null)===JSON.stringify(this.speakers?[...this.speakers].sort():null))return;this.cancelTasks();this.speakers=next;for(const key of this.records.keys())this.schedule(key,0);this.publish();}
 setVisible(keys:string[]){this.visible=new Set(keys);this.wake();}
 private priority(key:string){const e=this.records.get(key)!;const age=Date.now()-e.receivedAt;return e.speech.final&&age>=2000&&age<60000?-1:!e.speech.final?0:age<8000?1:this.visible.has(key)?2:3;}
 private ordered(){return [...this.due.keys()].sort((a,b)=>this.priority(a)-this.priority(b)||this.records.get(b)!.speech.at-this.records.get(a)!.speech.at);}
 private schedule(key:string,delay:number){if(this.disposed||!this.enabled||!this.included(this.records.get(key)!)||this.records.get(key)!.paused!==undefined)return;const next=Date.now()+delay;if(!this.due.has(key))this.queuedAt.set(key,Date.now());this.due.set(key,Math.min(next,this.due.get(key)??Infinity));this.wake();}
 private source(entry:Entry){return entry.speech.final?(entry.derived||entry.speech.text):entry.speech.utteranceComplete||entry.speech.language===this.language?entry.speech.text:stablePartial(entry.speech.text);}
 private cancelTask(key:string,task:Task){if(this.tasks.get(key)===task)this.tasks.delete(key);task.controller.abort();}
 // One current revision and one newer whole-word revision may overlap. The due map
 // holds only the latest source, never an ASR-token queue. Capacity, not a 650 ms
 // serial request timer, bounds work; 40 ms merely coalesces adjacent source updates.
 // Idle speakers get their first live slot before another speaker gets a second.
 // Separate pools keep final persistence out of the three live-speech slots.
 private eligible(){
  const tasks=[...this.tasks.values()],counts=new Map<string,number>();for(const task of tasks){const speaker=`${task.speaker}|${task.final}`;counts.set(speaker,(counts.get(speaker)||0)+1);}
  let background=tasks.some(task=>task.background),finals=tasks.filter(task=>task.final).length,partials=tasks.length-finals;
  const ordered=this.ordered().sort((a,b)=>{const x=this.records.get(a)!.speech,y=this.records.get(b)!.speech;return !x.final&&!y.final?Number(!!counts.get(`${x.participantId}|false`))-Number(!!counts.get(`${y.participantId}|false`)):0;});
  return ordered.filter(key=>{
   const entry=this.records.get(key)!,speech=entry.speech;if(speech.language===this.language)return true;
   const text=this.source(entry),speaker=`${speech.participantId}|${speech.final}`,count=counts.get(speaker)||0;
   if(tasks.some(task=>task.key===key&&task.target===this.language&&task.final===speech.final&&(speech.final||task.text===text)))return false;
   if(speech.final){if(finals>=2||count||[...this.due.keys()].some(other=>{const e=this.records.get(other)!;return !e.speech.final&&!e.lastRequest&&e.speech.participantId===speech.participantId;}))return false;}
   else if(partials>=3||count>=2)return false;
   if(this.priority(key)>=2&&background)return false;
   counts.set(speaker,count+1);if(speech.final)finals++;else partials++;if(this.priority(key)>=2)background=true;return true;
  });
 }
 private wake(){clearTimeout(this.timer);if(this.disposed||!this.enabled||!this.due.size)return;const eligible=this.eligible();if(eligible.length)this.timer=setTimeout(()=>this.pump(),Math.max(0,Math.min(...eligible.map(key=>this.due.get(key)!))-Date.now()));}
 private pump(){
  if(this.disposed||!this.enabled)return;
  for(const key of this.eligible()){
   if(this.tasks.size>=5&&this.records.get(key)!.speech.language!==this.language)continue;
   if(this.due.get(key)!>Date.now())continue;
   const entry=this.records.get(key)!,target=this.language;
   if(entry.speech.language!==target&&this.priority(key)>=2&&[...this.tasks.values()].some(t=>t.background))continue;
   const queuedAt=this.queuedAt.get(key)??Date.now();this.due.delete(key);this.queuedAt.delete(key);const cached=entry.translations.get(target);
   const text=this.source(entry);
   if(cached?.completed&&cached.source===text&&cached.final===entry.speech.final&&entry.speech.utteranceComplete&&!cached.sourceComplete){
    const value={...cached,sourceComplete:true,revision:entry.revision};entry.translations.set(target,value);entry.last={...value,language:target};this.publish();
    if(entry.receivedAt>0)this.completed?.({key,participantId:entry.speech.participantId,id:entry.speech.id,speaker:entry.speech.speaker,source:text,text:value.text,language:target,sourceLanguage:entry.speech.language,sourceFinal:entry.speech.final,sourceComplete:true,timing:entry.speech.timing,at:Date.now()});continue;
   }
   if(!entry.error&&cached?.source===(entry.derived||entry.speech.text)&&cached.final===entry.speech.final&&(entry.speech.language!==target||cached.text===(entry.derived||entry.speech.text)))continue;
   if(!text||!entry.error&&!entry.speech.final&&cached?.source===text)continue;
   this.run(key,entry,target,text,queuedAt);
  }
  this.wake();
 }
 private run(key:string,entry:Entry,target:string,text:string,queuedAt:number){
  const speech={...entry.speech,text},revision=entry.revision,generation=this.generation,taskKey=`${key}|${target}|${revision}`,controller=new AbortController(),requestId=crypto.randomUUID();
  entry.lastRequest=Date.now();
  if(speech.final)for(const [oldKey,old]of this.tasks)if(old.key===key&&!old.final)this.cancelTask(oldKey,old);
  // An explicitly declared matching language already has the requested text. Never send it to a model.
  if(speech.language===target){
   for(const [oldKey,old]of this.tasks)if(old.key===key&&old.target===target)this.cancelTask(oldKey,old);
   const value:Translation={text,source:text,spans:entry.inferredSpans||[],final:speech.final,completed:true,sourceComplete:speech.utteranceComplete||speech.final,revision,requestId,updatedAt:Date.now()};entry.translations.set(target,value);entry.last={...value,language:target};entry.error=undefined;this.publish();
   latency('translation_same_language',key,{requestId,...speech.timing,final:speech.final,target,queuedAt,queueWaitMs:Date.now()-queuedAt,sourceRevision:revision});
   if(entry.receivedAt>0)this.completed?.({key,participantId:speech.participantId,id:speech.id,speaker:speech.speaker,source:text,text,language:target,sourceLanguage:speech.language,sourceFinal:speech.final,sourceComplete:speech.utteranceComplete||speech.final,timing:speech.timing,at:Date.now()});return;
  }
  const context:TranslationContext[]=[];const ordered=this.chronological();for(let i=ordered.length-1;i>=0&&context.length<3;i--){const x=ordered[i];if(x!==entry&&x.speech.final&&x.speech.at<=speech.at)context.unshift({speaker:x.speech.speaker,text:x.speech.text.slice(-500)});}
  latency('translation_request',key,{requestId,...speech.timing,final:speech.final,target,queuedAt,queueWaitMs:Date.now()-queuedAt,sourceRevision:revision});
  let output='',spans:InferredSpan[]=[],completed=false,timedOut=false;
  const current=()=>!this.disposed&&!controller.signal.aborted&&this.enabled&&generation===this.generation;
  const paint=(final:boolean,complete=false)=>{
   if(!current())return false;const previous=entry.translations.get(target),clean=plainTranslation(output);
   if(previous&&previous.revision>revision)return false;
   if(!complete&&!final&&previous&&previous.revision<revision&&clean.length<previous.text.length*.85)return false;
   const value={text:clean,spans,source:text,final,completed:complete,sourceComplete:speech.utteranceComplete||speech.final,revision,requestId,updatedAt:Date.now()};entry.translations.set(target,value);entry.last={...value,language:target};entry.error=undefined;this.publish();
   return true;
  };
  // Race cancellation independently of the transport. A hung reader must never retain a queue slot.
  const canceled=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error(timedOut?'Translation timed out. Retrying…':'Translation canceled.')),{once:true}));
  const timeout=setTimeout(()=>{timedOut=true;controller.abort();},15000);
  const task:Task={key,target,revision,text,startedAt:Date.now(),controller,promise:Promise.resolve(),speaker:speech.participantId,final:speech.final,background:this.priority(key)>=2};
  this.tasks.set(taskKey,task);
  const work=Promise.resolve().then(()=>{if(!current())return;return this.translate({text,target,sourceLanguage:speech.language,final:speech.final,segmentId:key,context},event=>{
   if(!current())return;
   if(event.type==='translation.model')latency('translation_model',key,{requestId,model:event.model});
   if(event.type==='translation.started')latency('translation_started',key,{requestId,...event.timing});
   if(event.type==='translation.delta'){task.hasOutput=true;if(!output)latency('translation_response',key,{requestId,...event.timing});output+=event.delta||'';paint(false);}
   if(event.type==='translation.completed'){completed=true;output=event.text||output;spans=event.spans||[];if(!plainTranslation(output))throw new Error('Translation returned no text.');const visible=paint(speech.final,true);latency('translation_completed',key,{requestId,...event.timing});if(visible&&current()&&entry.receivedAt>0)this.completed?.({key,participantId:speech.participantId,id:speech.id,speaker:speech.speaker,source:text,text:plainTranslation(output),language:target,sourceLanguage:speech.language,sourceFinal:speech.final,sourceComplete:speech.utteranceComplete||speech.final,timing:speech.timing,at:Date.now()});}
   if(event.type==='translation.error')throw new Error(event.message||'Translation is catching up.');
  },controller.signal);});
  task.promise=Promise.race([work,canceled]).then(()=>{if(!completed&&current())throw new Error('Translation was interrupted.');}).catch(error=>{
   if(this.disposed||generation!==this.generation||controller.signal.aborted&&!timedOut)return;
   // A newer raw suffix is not necessarily newer translation work: stablePartial
   // can still select this exact source. Its failed stream must remain retryable.
   if((entry.translations.get(target)?.revision??0)>revision||entry.revision!==revision&&this.source(entry)!==text)return;
   entry.error=error instanceof Error?error.message:'Translation is catching up.';this.publish();this.due.delete(key);this.queuedAt.delete(key);if(!/authorized|expired/i.test(entry.error))this.schedule(key,1500);
  }).finally(()=>{
   clearTimeout(timeout);controller.abort();
   // A late callback from an old generation cannot remove its replacement.
   if(this.tasks.get(taskKey)!==task)return;
   this.tasks.delete(taskKey);
   if(!this.disposed){if(entry.revision!==revision&&target===this.language&&(!entry.error||this.source(entry)!==text))this.schedule(key,entry.speech.final||entry.speech.utteranceComplete?0:Math.max(0,40-(Date.now()-entry.lastRequest)));this.pump();}
  });
 }
 snapshot():Caption[]{return this.chronological().map(entry=>{
  const cached=entry.translations.get(this.language),shown=cached||entry.last,snapshot=entry.snapshot;
  if(snapshot&&snapshot.generation===this.generation&&snapshot.revision===entry.revision&&snapshot.shown===shown&&snapshot.paused===entry.paused&&snapshot.at===entry.speech.at&&snapshot.error===entry.error)return snapshot.caption;
  const caption:Caption=entry.paused?{...entry.paused,excluded:!this.included(entry)}:{excluded:entry.paused===null||!this.included(entry),translationPaused:entry.paused===null,id:entry.speech.id,participantId:entry.speech.participantId,speaker:entry.speech.speaker,original:entry.speech.text,sourceLanguage:entry.speech.language,text:entry.paused===null?'':shown?.text||'',spans:(shown?.spans||[]).map(span=>Object.freeze({...span})),language:cached?this.language:entry.last?.language||(!this.enabled?entry.speech.language||'auto':this.language),final:entry.paused===null||(!this.enabled||!!cached?.final)&&entry.speech.final,at:entry.speech.at,updatedAt:shown?.updatedAt||entry.speech.at,pending:this.enabled&&entry.paused===undefined&&(!cached||!!entry.error||cached.source!==(entry.derived||entry.speech.text)||!cached.final),requestId:shown?.requestId,timing:entry.speech.timing?Object.freeze({...entry.speech.timing}):undefined};
  if(caption.spans)Object.freeze(caption.spans);Object.freeze(caption);entry.snapshot={generation:this.generation,revision:entry.revision,shown,paused:entry.paused,at:entry.speech.at,error:entry.error,caption};return caption;
 });}
 private publish(){if(!this.disposed){const entries=[...this.records.values()].filter(entry=>this.included(entry)&&entry.paused===undefined);this.changed(this.snapshot(),entries.find(x=>x.error&&/authorized|expired/i.test(x.error))?.error||(entries.some(x=>x.error)?'Translation catching up…':''));}}
 async flush(){if(!this.enabled)return;for(const [key,entry]of this.records)if(entry.speech.final)this.schedule(key,0);const deadline=Date.now()+20000;while(Date.now()<deadline){if(!this.enabled)return;this.pump();if(![...this.records.values()].some(entry=>entry.paused===undefined&&this.included(entry)&&entry.speech.final&&(!entry.translations.get(this.language)?.final||entry.translations.get(this.language)?.source!==(entry.derived||entry.speech.text))))return;await new Promise(resolve=>setTimeout(resolve,60));}throw new Error('Some translations are still saving. Please try again.');}
 dispose(){this.disposed=true;this.cancelTasks();}
}
