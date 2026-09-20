import {useEffect,useMemo,useRef,useState} from 'react';
import type {Caption,Session} from '../../shared/types';
import {captionTurns} from '../../shared/turns';
import {call} from '../lib/api';
/** Cleanup is a derived translation of canonical chunks, never a replacement for source evidence. */
export function useTurns(session:Session,entries:Caption[],language:string){
 const turns=useMemo(()=>captionTurns(entries),[entries]);const [cleaned,setCleaned]=useState<Record<string,string>>({});const requests=useRef(new Map<string,number>());const [retry,setRetry]=useState(0);
 const latest=useRef({turns,language});latest.current={turns,language};
 const key=(turn:typeof turns[number])=>`${turn.participantId}:${turn.id}|${turn.chunks.at(-1)!.id}|${language}`;
 useEffect(()=>{const timer=setInterval(()=>setRetry(x=>x+1),5000);for(const turn of turns){if(!turn.closed||!turn.final||turn.chunks.some(x=>x.language!==language)||turn.chunks.length<2)continue;const id=key(turn);if(cleaned[id]||(requests.current.get(id)||0)>Date.now())continue;requests.current.set(id,Date.now()+30000);void call<{text:string}>(session,'/translate/turn',{firstId:`${turn.participantId}:${turn.id}`,lastId:`${turn.participantId}:${turn.chunks.at(-1)!.id}`,target:language}).then(result=>{setCleaned(current=>({...current,[id]:result.text}));requests.current.set(id,Infinity)}).catch(()=>requests.current.set(id,Date.now()+5000));}return()=>{clearInterval(timer)}},[turns,language,session,cleaned,retry]);
 const displayed=turns.map(turn=>({...turn,text:turn.chunks.every(x=>x.language===language)?cleaned[key(turn)]||turn.text:turn.text}));
 // Leaving one participant cannot close another participant’s ongoing speaker turn.
 async function flush(onlyParticipant?:string){const {turns,language}=latest.current;const turn=turns.at(-1);if(!turn||turn.chunks.length<2||(onlyParticipant&&turn.participantId!==onlyParticipant))return;const result=await call<{text:string}>(session,'/translate/turn',{firstId:`${turn.participantId}:${turn.id}`,lastId:`${turn.participantId}:${turn.chunks.at(-1)!.id}`,target:language});setCleaned(current=>({...current,[`${turn.participantId}:${turn.id}|${turn.chunks.at(-1)!.id}|${language}`]:result.text}));}
 return {entries:displayed,flush};
}
