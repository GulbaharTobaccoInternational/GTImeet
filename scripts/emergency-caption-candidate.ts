import type {LabAdapterFactory,LabAdapterContext} from './emergency-lab-adapters';
import type {SpeechEvent,CompletedCaption,TranslationEvent} from '../src/translation/caption-engine';
import {plainTranslation,stablePartial} from '../shared/translation';

export type CandidateOptions={tailPolicy?:'boundary'|'settled'|'raw';settleMs?:number;overlap?:boolean;minimumSpacingMs?:number;displayPolicy?:'progressive'|'production'};
type Entry={speech:SpeechEvent;revision:number;tail:string;tailChangedAt:number;lastStart:number;shownRevision:number;completedRevision:number;text:string;requestId?:string;lastCompletedSource?:string;lastCompletedFinal?:boolean};
type Job={key:string;entry:Entry;revision:number;source:string;speech:SpeechEvent;controller:AbortController;final:boolean;requestId:string;output:string;completed:boolean;timer:ReturnType<typeof setTimeout>};
const protectedWords={
 ru:['не','нет','ни','нельзя','один','два','две','три','четыре','пять','шесть','семь','восемь','девять','десять','одиннадцать','двенадцать','тринадцать','четырнадцать','пятнадцать','шестнадцать','семнадцать','восемнадцать','девятнадцать','двадцать','тридцать','сорок','пятьдесят','шестьдесят','семьдесят','восемьдесят','девяносто','сто','тысяча','миллион'],
 ps:['نه','مه','لا','یو','دوه','درې','څلور','پنځه','شپږ','اووه','اته','نهه','لس','یوولس','دولس','دیارلس','څوارلس','پنځلس','شپاړس','اوولس','اتلس','نولس','شل','دېرش','څلوېښت','پنځوس','سل','زر'],
 en:['not','no','never','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety','hundred','thousand','million'],
};
/** Lab safeguard, not a complete multilingual entity recognizer. Numeric/negation
 * tails require a real word boundary; a time-only guess never releases them. */
export function sensitiveTail(token:string,language?:string){
 if(/[\p{N}%$€£]/u.test(token))return true;
 const list=protectedWords[language as keyof typeof protectedWords];
 if(!list)return true;
 const word=token.toLocaleLowerCase().replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu,'');
 return !!word&&list.some(value=>value===word||word.length>=2&&value.startsWith(word));
}

/** ISOLATED LAB ONLY. Two immutable live revisions, one replaceable pending input,
 * and a separate final slot. It does not change production, history or persistence. */
export function emergencyCaptionCandidate(options:CandidateOptions={}):LabAdapterFactory{
 const policy=options.tailPolicy??'boundary',settleMs=options.settleMs??400,overlap=options.overlap??true,spacing=options.minimumSpacingMs??40;
 return context=>new Candidate(context,{policy,settleMs,overlap,spacing,displayPolicy:options.displayPolicy??'progressive'});
}
class Candidate {
 private entries=new Map<string,Entry>();private pending=new Set<string>();private jobs=new Set<Job>();
 private stopped=false;private timer?:ReturnType<typeof setTimeout>;
 constructor(private context:LabAdapterContext,private config:{policy:'boundary'|'settled'|'raw';settleMs:number;overlap:boolean;spacing:number;displayPolicy:'progressive'|'production'}){}
 receive=(speech:SpeechEvent)=>{
  if(this.stopped)return;const key=`${speech.participantId}:${speech.id}`,old=this.entries.get(key);
  if(old?.speech.final&&!speech.final||old?.speech.utteranceComplete&&!speech.final&&!speech.utteranceComplete)return;
  if(old&&old.speech.text===speech.text&&old.speech.final===speech.final&&!!old.speech.utteranceComplete===!!speech.utteranceComplete)return;
  const tail=speech.text.match(/\S+$/u)?.[0]??'',now=Date.now();
  const entry=old??{speech,revision:0,tail,tailChangedAt:now,lastStart:-Infinity,shownRevision:-1,completedRevision:-1,text:''};
  if(tail!==entry.tail){entry.tail=tail;entry.tailChangedAt=now;}
  entry.speech={...speech,timing:speech.timing?{...speech.timing}:undefined};entry.revision++;this.entries.set(key,entry);this.pending.add(key);
  // Canonical correction is independent of stale live requests and owns this row.
  if(speech.final)for(const job of [...this.jobs])if(job.key===key&&!job.final)this.cancel(job);
  this.publish();this.wake();
 };
 stop=()=>{this.stopped=true;clearTimeout(this.timer);this.pending.clear();for(const job of [...this.jobs])this.cancel(job);};
 private publish(){this.context.render([...this.entries].map(([id,e])=>({id,text:e.text,original:e.speech.text,requestId:e.requestId})));}
 private input(entry:Entry){
  const raw=entry.speech.text.trim();
  if(entry.speech.final||entry.speech.utteranceComplete||entry.speech.language===this.context.targetLanguage||this.config.policy==='raw')return raw;
  const bounded=stablePartial(entry.speech.text);
  if(this.config.policy!=='settled'||bounded===raw||sensitiveTail(entry.tail,entry.speech.language))return bounded;
  return Date.now()-entry.tailChangedAt>=this.config.settleMs?raw:bounded;
 }
 private wake(){clearTimeout(this.timer);if(this.stopped)return;this.timer=setTimeout(()=>this.pump(),0);}
 private cancel(job:Job){clearTimeout(job.timer);job.controller.abort();this.jobs.delete(job);}
 private pump(){
  if(this.stopped)return;let next=Infinity;
  // A speaker with no active request gets capacity before overlapping revisions.
  const keys=[...this.pending].sort((a,b)=>Number([...this.jobs].some(j=>j.entry.speech.participantId===this.entries.get(a)!.speech.participantId))-Number([...this.jobs].some(j=>j.entry.speech.participantId===this.entries.get(b)!.speech.participantId)));
  for(const key of keys){
   const entry=this.entries.get(key)!,speech=entry.speech,text=this.input(entry),live=[...this.jobs].filter(j=>!j.final),finals=[...this.jobs].filter(j=>j.final),mine=[...this.jobs].filter(j=>j.key===key);
   if(this.config.policy==='settled'&&!speech.final&&!speech.utteranceComplete&&!sensitiveTail(entry.tail,speech.language)&&text!==speech.text.trim())next=Math.min(next,Math.max(1,this.config.settleMs-(Date.now()-entry.tailChangedAt)));
   if(!text){if(!Number.isFinite(next))this.pending.delete(key);continue;}
   if(mine.some(j=>j.source===text&&j.final===speech.final)||entry.lastCompletedSource===text&&entry.lastCompletedFinal===speech.final){if(text===speech.text.trim()||this.config.policy!=='settled'||sensitiveTail(entry.tail,speech.language))this.pending.delete(key);continue;}
   if(speech.language===this.context.targetLanguage){entry.text=text;entry.shownRevision=entry.revision;entry.lastCompletedSource=text;entry.lastCompletedFinal=speech.final;this.pending.delete(key);this.publish();continue;}
   if(speech.final?finals.length>=1:live.length>=3||mine.length>=(this.config.overlap?2:1))continue;
   // Fairness: one listener cannot occupy every live slot with a fast speaker.
   if(!speech.final&&mine.length&&keys.some(other=>other!==key&&this.pending.has(other)&&this.entries.get(other)!.speech.participantId!==speech.participantId&&![...this.jobs].some(j=>j.entry.speech.participantId===this.entries.get(other)!.speech.participantId)))continue;
   const delay=speech.final?0:entry.lastStart+this.config.spacing-Date.now();if(delay>0){next=Math.min(next,delay);continue;}
   this.pending.delete(key);this.run(key,entry,text);
   if(this.config.policy==='settled'&&!speech.final&&!speech.utteranceComplete&&text!==speech.text.trim()&&!sensitiveTail(entry.tail,speech.language))this.pending.add(key);
  }
  if(Number.isFinite(next))this.timer=setTimeout(()=>this.pump(),next);
 }
 private run(key:string,entry:Entry,text:string){
  const speech={...entry.speech,text},revision=entry.revision,controller=new AbortController(),requestId=crypto.randomUUID();entry.lastStart=Date.now();
  const job:Job={key,entry,revision,source:text,speech,controller,requestId,final:speech.final,output:'',completed:false,timer:setTimeout(()=>{this.context.event('candidate_timeout',{key,revision});this.cancel(job);this.wake();},15000)};
  this.jobs.add(job);this.context.event('candidate_request',{key,revision,source:text,final:speech.final,requestId,policy:this.config.policy});
  const active=()=>!this.stopped&&!controller.signal.aborted&&this.jobs.has(job);
  const paint=(complete=false)=>{
   if(!active()||revision<entry.shownRevision)return false;const value=plainTranslation(job.output);
   // A new stream commonly begins by reproducing the existing prefix. Keep the
   // old tail until new words actually arrive, but never wait for response.done.
   if(this.config.displayPolicy==='production'){
    // Exact production guard: partial newer revisions retain the previous caption
    // until they contain at least 85% as much text. Completion can correct it.
    if(!complete&&entry.shownRevision<revision&&value.length<entry.text.length*.85)return false;
   }else if(!complete&&entry.text.startsWith(value)&&value.length<entry.text.length)return false;
   entry.text=value;entry.shownRevision=revision;entry.requestId=requestId;this.publish();this.context.event('candidate_render',{key,revision,requestId,text:value,source:text,complete});return true;
  };
  const event=(event:TranslationEvent)=>{
   if(!active())return;
   if(event.type==='translation.delta'){job.output+=event.delta??'';paint();}
   if(event.type==='translation.completed'){
    job.output=event.text??job.output;job.completed=true;if(!plainTranslation(job.output))throw Error('Empty translation');
    if(paint(true)&&revision>=entry.completedRevision){entry.completedRevision=revision;entry.lastCompletedSource=text;entry.lastCompletedFinal=speech.final;
     const completed:CompletedCaption={key,participantId:speech.participantId,id:speech.id,speaker:speech.speaker,source:text,text:plainTranslation(job.output),language:this.context.targetLanguage,sourceLanguage:speech.language,sourceFinal:speech.final,sourceComplete:speech.utteranceComplete||speech.final,timing:speech.timing,at:Date.now()};this.context.completed(completed);
    }
   }
   if(event.type==='translation.error')throw Error(event.message||'Translation failed');
  };
  const context=[...this.entries.values()].filter(e=>e!==entry&&e.speech.final&&e.speech.at<=speech.at).slice(-3).map(e=>({speaker:e.speech.speaker,text:e.speech.text.slice(-500)}));
  void Promise.resolve().then(()=>active()?this.context.translate({text,target:this.context.targetLanguage,sourceLanguage:speech.language,final:speech.final,segmentId:key,context},event,controller.signal):undefined).catch(error=>{if(active())this.context.event('candidate_error',{key,revision,message:error instanceof Error?error.message:String(error)});}).finally(()=>{
   this.cancel(job);if(!this.stopped){if(entry.revision>revision)this.pending.add(key);this.wake();}
  });
 }
}
