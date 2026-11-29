import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Caption,Session,MeetingDetails} from '../../shared/types';
import {plainTranslation} from '../../shared/translation';
import {createCaptionTurnProjector,speakerRuns,type CaptionTurn} from '../../shared/turns';
import {api,endpoint} from '../lib/api';

type CleanupBody={firstId:string;lastId:string;target:string};
export type CleanupCandidate={key:string;source:string;body:CleanupBody};
type CleanupJob=CleanupCandidate&{retryAt:number};
/** Optional turn cleanup has one background slot and no recurring wakeup while idle/OFF. */
export class TurnCleanupQueue {
 private jobs=new Map<string,CleanupJob>();
 private active?:{job:CleanupJob;controller:AbortController};
 private timer?:ReturnType<typeof setTimeout>;
 private disposed=false;
 constructor(private translate:(body:CleanupBody,signal:AbortSignal)=>Promise<string>,private completed:(job:CleanupCandidate,text:string)=>void){}
 configure(candidates:CleanupCandidate[]){
  if(this.disposed)return;
  const next=new Map(candidates.map(candidate=>{const old=this.jobs.get(candidate.key);return [candidate.key,{...candidate,retryAt:old?.source===candidate.source?old.retryAt:0}] as const}));
  this.jobs=next;
  if(this.active){const current=next.get(this.active.job.key);if(!current||current.source!==this.active.job.source){this.active.controller.abort();this.active=undefined;}}
  this.pump();
 }
 cancel(){clearTimeout(this.timer);this.timer=undefined;this.active?.controller.abort();this.active=undefined;this.jobs.clear();}
 private pump(){
  clearTimeout(this.timer);this.timer=undefined;if(this.disposed||this.active||!this.jobs.size)return;
  const job=[...this.jobs.values()].find(item=>item.retryAt<=Date.now());
  if(!job){this.timer=setTimeout(()=>this.pump(),Math.max(0,Math.min(...[...this.jobs.values()].map(item=>item.retryAt))-Date.now()));return;}
  const controller=new AbortController(),task={job,controller};this.active=task;
  const canceled=new Promise<never>((_,reject)=>controller.signal.addEventListener('abort',()=>reject(new Error('Turn cleanup canceled.')),{once:true}));
  const timeout=setTimeout(()=>controller.abort(),15000);
  void Promise.race([Promise.resolve().then(()=>{controller.signal.throwIfAborted();return this.translate(job.body,controller.signal)}),canceled]).then(text=>{
   if(this.disposed||this.active!==task||controller.signal.aborted||this.jobs.get(job.key)?.source!==job.source)return;
   this.jobs.delete(job.key);this.completed(job,plainTranslation(text));
  }).catch(()=>{if(this.active!==task||this.disposed)return;const current=this.jobs.get(job.key);if(current?.source===job.source)current.retryAt=Date.now()+5000;}).finally(()=>{
   clearTimeout(timeout);if(this.active!==task)return;this.active=undefined;this.pump();
  });
 }
 dispose(){this.disposed=true;this.cancel();}
}

type Cleaned={source:string;text:string};
/** Cleanup is a derived translation of canonical chunks, never a replacement for source evidence. */
export function useTurns(session:Session,entries:Caption[],language:string,enabled=true,speakers:string[]|null=null){
 const project=useMemo(()=>createCaptionTurnProjector(),[session]);
 const turns=useMemo(()=>project(entries),[project,entries]);
 const [cleaned,setCleaned]=useState<Record<string,Cleaned>>({});
 const controllers=useRef(new Set<AbortController>()),generation=useRef(0);
 const queue=useMemo(()=>new TurnCleanupQueue(async(body,signal)=>{const result=await api<{text:string}>(endpoint(session,'/translate/turn'),{method:'POST',body:JSON.stringify(body),signal},session);return result.text},(job,text)=>setCleaned(current=>({...current,[job.key]:{source:job.source,text}}))),[session]);
 const speakerKey=speakers?[...speakers].sort().join(','):null;
 useLayoutEffect(()=>{generation.current++;queue.cancel();for(const controller of controllers.current)controller.abort();return()=>{generation.current++;queue.cancel();for(const controller of controllers.current)controller.abort();}},[queue,enabled,language,speakerKey]);
 useEffect(()=>()=>queue.dispose(),[queue]);
 const latest=useRef({turns,language,enabled,speakers});latest.current={turns,language,enabled,speakers};
 const key=(turn:CaptionTurn)=>`${turn.participantId}:${turn.id}|${turn.chunks.at(-1)!.id}|${turn.translationPaused?turn.language:language}`;
 useEffect(()=>{
  if(!enabled){queue.cancel();return;}
  const candidates:CleanupCandidate[]=[];
  // Most recent completed conversation first; old history can never launch an unbounded request burst.
  for(const turn of [...turns].reverse()){
   if(turn.excluded||turn.chunks.some(x=>x.translationPaused)||speakers&&!speakers.includes(turn.participantId)||turn.messageType==='typed'||!turn.closed||!turn.final||turn.chunks.some(x=>x.language!==language)||turn.chunks.length<2||turn.chunks.some(x=>x.spans?.length))continue;
   const id=key(turn);if(cleaned[id]?.source===turn.original)continue;
   candidates.push({key:id,source:turn.original,body:{firstId:`${turn.participantId}:${turn.id}`,lastId:`${turn.participantId}:${turn.chunks.at(-1)!.id}`,target:language}});
  }
  queue.configure(candidates);
 },[queue,turns,language,cleaned,enabled,speakerKey]);
 const displayCache=useRef(new WeakMap<CaptionTurn,{text:string;turn:CaptionTurn}>());
 const displayed=useMemo(()=>turns.filter(turn=>!turn.excluded).map(turn=>{
  const saved=cleaned[key(turn)];const text=!turn.spans?.length&&saved?.source===turn.original&&turn.chunks.every(x=>x.language===(turn.translationPaused?turn.language:language))?saved.text:turn.text;
  if(text===turn.text)return turn;
  const cached=displayCache.current.get(turn);if(cached?.text===text)return cached.turn;
  const value={...turn,text};displayCache.current.set(turn,{text,turn:value});return value;
 }),[turns,cleaned,language]);
 // Leaving one participant cannot close another participant’s ongoing speaker turn.
 async function flush(onlyParticipant?:string){
  const {language,enabled}=latest.current,started=generation.current;if(!enabled)return;
  const controller=new AbortController();controllers.current.add(controller);
  try{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]);
   // Use persisted timestamps/boundaries after audio drains, independently of meeting disconnection.
   const saved=await api<MeetingDetails>(endpoint(session,'/details'),{signal},session);
   const run=speakerRuns(saved.segments,s=>`${s.participant_id}:${s.message_type||'spoken'}`).at(-1);
   if(started!==generation.current||!latest.current.enabled||!run||latest.current.speakers&&!latest.current.speakers.includes(run[0].participant_id)||run.some(x=>x.inferred_spans?.length)||run[0].message_type==='typed'||run.length<2||(onlyParticipant&&run[0].participant_id!==onlyParticipant))return;
   const chunks=new Map(latest.current.turns.flatMap(t=>t.chunks).map(chunk=>[`${chunk.participantId}:${chunk.id}`,chunk]));
   if(run.some(row=>{const chunk=chunks.get(row.id);return !chunk||chunk.excluded||chunk.translationPaused;}))return;
   const result=await api<{text:string}>(endpoint(session,'/translate/turn'),{method:'POST',body:JSON.stringify({firstId:run[0].id,lastId:run.at(-1)!.id,target:language}),signal},session);
   if(started!==generation.current||!latest.current.enabled)return;
   const pid=run[0].participant_id,first=run[0].id.slice(pid.length+1),last=run.at(-1)!.id.slice(pid.length+1);
   setCleaned(current=>({...current,[`${pid}:${first}|${last}|${language}`]:{source:run.map(row=>row.original).join('\n'),text:plainTranslation(result.text)}}));
  }finally{controllers.current.delete(controller);}
 }
 return {entries:displayed,flush};
}
