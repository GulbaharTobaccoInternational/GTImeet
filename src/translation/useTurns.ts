import {useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import type {Caption,Session,MeetingDetails} from '../../shared/types';
import {plainTranslation} from '../../shared/translation';
import {captionTurns,speakerRuns} from '../../shared/turns';
import {api,endpoint} from '../lib/api';
/** Cleanup is a derived translation of canonical chunks, never a replacement for source evidence. */
export function useTurns(session:Session,entries:Caption[],language:string,enabled=true,speakers:string[]|null=null){
 const turns=useMemo(()=>captionTurns(entries),[entries]);const [cleaned,setCleaned]=useState<Record<string,string>>({});const requests=useRef(new Map<string,number>());const controllers=useRef(new Set<AbortController>());
 async function translate(body:unknown){const controller=new AbortController();controllers.current.add(controller);try{return await api<{text:string}>(endpoint(session,'/translate/turn'),{method:'POST',body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])},session);}finally{controllers.current.delete(controller)}}
 const generation=useRef(0);useLayoutEffect(()=>{generation.current++;for(const controller of controllers.current)controller.abort();return()=>{generation.current++;for(const controller of controllers.current)controller.abort();}},[enabled,language,speakers]);const [retry,setRetry]=useState(0);
 const latest=useRef({turns,language,enabled,speakers});latest.current={turns,language,enabled,speakers};
 const key=(turn:typeof turns[number])=>`${turn.participantId}:${turn.id}|${turn.chunks.at(-1)!.id}|${turn.translationPaused?turn.language:language}`;
 useEffect(()=>{const timer=setInterval(()=>setRetry(x=>x+1),5000);for(const turn of turns){if(!enabled||turn.excluded||turn.chunks.some(x=>x.translationPaused)||speakers&&!speakers.includes(turn.participantId)||turn.messageType==='typed'||!turn.closed||!turn.final||turn.chunks.some(x=>x.language!==language)||turn.chunks.length<2||turn.chunks.some(x=>x.spans?.length))continue;const id=key(turn);if(cleaned[id]||(requests.current.get(id)||0)>Date.now())continue;requests.current.set(id,Date.now()+30000);const started=generation.current;void translate({firstId:`${turn.participantId}:${turn.id}`,lastId:`${turn.participantId}:${turn.chunks.at(-1)!.id}`,target:language}).then(result=>{if(started!==generation.current||!latest.current.enabled)return;setCleaned(current=>({...current,[id]:plainTranslation(result.text)}));requests.current.set(id,Infinity)}).catch(()=>requests.current.set(id,Date.now()+5000));}return()=>{clearInterval(timer)}},[turns,language,session,cleaned,retry,enabled,speakers]);
 const displayed=turns.filter(turn=>!turn.excluded).map(turn=>({...turn,text:!turn.spans?.length&&turn.chunks.every(x=>x.language===(turn.translationPaused?turn.language:language))?cleaned[key(turn)]||turn.text:turn.text}));
 // Leaving one participant cannot close another participant’s ongoing speaker turn.
 async function flush(onlyParticipant?:string){
  const {language,enabled}=latest.current,started=generation.current;if(!enabled)return;
  // Use persisted timestamps and boundaries after all audio has drained. Interim arrival order is not canonical order.
  const saved=await api<MeetingDetails>(endpoint(session,'/details'),{},session);
  const run=speakerRuns(saved.segments,s=>`${s.participant_id}:${s.message_type||'spoken'}`).at(-1);
  if(started!==generation.current||!latest.current.enabled||!run||latest.current.speakers&&!latest.current.speakers.includes(run[0].participant_id)||run.some(x=>x.inferred_spans?.length)||run[0].message_type==='typed'||run.length<2||(onlyParticipant&&run[0].participant_id!==onlyParticipant))return;
  const chunks=latest.current.turns.flatMap(t=>t.chunks);if(run.some(row=>{const chunk=chunks.find(c=>`${c.participantId}:${c.id}`===row.id);return !chunk||chunk.excluded||chunk.translationPaused;}))return;
  const result=await translate({firstId:run[0].id,lastId:run.at(-1)!.id,target:language});
  if(started!==generation.current||!latest.current.enabled)return;
  const pid=run[0].participant_id,first=run[0].id.slice(pid.length+1),last=run.at(-1)!.id.slice(pid.length+1);
  setCleaned(current=>({...current,[`${pid}:${first}|${last}|${language}`]:plainTranslation(result.text)}));
 }

 return {entries:displayed,flush};
}
