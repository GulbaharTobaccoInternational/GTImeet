import {useEffect,useMemo,useRef,useState} from 'react';
import type {Caption,Session,MeetingDetails} from '../../shared/types';
import {plainTranslation} from '../../shared/translation';
import {captionTurns,speakerRuns} from '../../shared/turns';
import {api,endpoint} from '../lib/api';
/** Cleanup is a derived translation of canonical chunks, never a replacement for source evidence. */
export function useTurns(session:Session,entries:Caption[],language:string,enabled=true){
 const turns=useMemo(()=>captionTurns(entries),[entries]);const [cleaned,setCleaned]=useState<Record<string,string>>({});const requests=useRef(new Map<string,number>());const controllers=useRef(new Set<AbortController>());
 async function translate(body:unknown){const controller=new AbortController();controllers.current.add(controller);try{return await api<{text:string}>(endpoint(session,'/translate/turn'),{method:'POST',body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])},session);}finally{controllers.current.delete(controller)}}
 useEffect(()=>{if(!enabled)for(const controller of controllers.current)controller.abort();return()=>{for(const controller of controllers.current)controller.abort();}},[enabled,language]);const [retry,setRetry]=useState(0);
 const latest=useRef({turns,language,enabled});latest.current={turns,language,enabled};
 const key=(turn:typeof turns[number])=>`${turn.participantId}:${turn.id}|${turn.chunks.at(-1)!.id}|${language}`;
 useEffect(()=>{const timer=setInterval(()=>setRetry(x=>x+1),5000);for(const turn of turns){if(!enabled||turn.excluded||turn.messageType==='typed'||!turn.closed||!turn.final||turn.chunks.some(x=>x.language!==language)||turn.chunks.length<2||turn.chunks.some(x=>x.spans?.length))continue;const id=key(turn);if(cleaned[id]||(requests.current.get(id)||0)>Date.now())continue;requests.current.set(id,Date.now()+30000);void translate({firstId:`${turn.participantId}:${turn.id}`,lastId:`${turn.participantId}:${turn.chunks.at(-1)!.id}`,target:language}).then(result=>{setCleaned(current=>({...current,[id]:plainTranslation(result.text)}));requests.current.set(id,Infinity)}).catch(()=>requests.current.set(id,Date.now()+5000));}return()=>{clearInterval(timer)}},[turns,language,session,cleaned,retry,enabled]);
 const displayed=turns.filter(turn=>!turn.excluded).map(turn=>({...turn,text:!turn.spans?.length&&turn.chunks.every(x=>x.language===language)?cleaned[key(turn)]||turn.text:turn.text}));
 // Leaving one participant cannot close another participant’s ongoing speaker turn.
 async function flush(onlyParticipant?:string){
  const {language,enabled}=latest.current;if(!enabled)return;
  // Use persisted timestamps and boundaries after all audio has drained. Interim arrival order is not canonical order.
  const saved=await api<MeetingDetails>(endpoint(session,'/details'),{},session);
  const run=speakerRuns(saved.segments,s=>`${s.participant_id}:${s.message_type||'spoken'}`).at(-1);
  if(!run||run.some(x=>x.inferred_spans?.length)||run[0].message_type==='typed'||run.length<2||(onlyParticipant&&run[0].participant_id!==onlyParticipant))return;
  if(latest.current.turns.find(t=>t.participantId===run[0].participant_id)?.excluded)return;
  const result=await translate({firstId:run[0].id,lastId:run.at(-1)!.id,target:language});
  const pid=run[0].participant_id,first=run[0].id.slice(pid.length+1),last=run.at(-1)!.id.slice(pid.length+1);
  setCleaned(current=>({...current,[`${pid}:${first}|${last}|${language}`]:plainTranslation(result.text)}));
 }

 return {entries:displayed,flush};
}
