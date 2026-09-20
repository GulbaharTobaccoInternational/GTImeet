import {useEffect,useMemo,useState} from 'react';
import type {Caption,Session} from '../../shared/types';
import {call,endpoint} from '../lib/api';
import {CaptionEngine,type TranslationEvent} from './caption-engine';
export function useCaptions(session:Session,language:string,enabled=true){const [captions,setCaptions]=useState<Caption[]>([]),[error,setError]=useState('');
 const engine=useMemo(()=>new CaptionEngine(language,async(input,onEvent,signal)=>{const response=await fetch(`/api${endpoint(session,'/translate/live')}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.token}`},body:JSON.stringify(input),signal:AbortSignal.any([signal,AbortSignal.timeout(35000)])});if(!response.ok){const result=await response.json() as {error?:string};throw new Error(result.error||'Translation is catching up.');}const reader=response.body?.getReader();if(!reader)throw new Error('Translation stream is unavailable.');const decoder=new TextDecoder();let buffer='';while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)if(line.startsWith('data: '))onEvent(JSON.parse(line.slice(6)) as TranslationEvent);}},(entries,error)=>{setCaptions(entries);setError(error);},enabled),[session]);
 useEffect(()=>engine.setEnabled(enabled),[engine,enabled]);useEffect(()=>engine.setLanguage(language),[engine,language]);useEffect(()=>()=>engine.dispose(),[engine]);
 return {captions,error,receive:engine.receive.bind(engine),restore:engine.restore.bind(engine),flush:engine.flush.bind(engine)};
}
export function transcriptQueue(session:Session){const key=`gti.pending.${session.meeting.id}.${session.participant.id}`;let pending:{id:string;original:string;language?:string;spokenAt?:number}[]=[];try{pending=JSON.parse(localStorage.getItem(key)||'[]')}catch{/* recover invalid browser storage */}let sending:Promise<void>|undefined;
 function remember(){localStorage.setItem(key,JSON.stringify(pending));}
 function flush():Promise<void>{if(sending)return sending;sending=(async()=>{while(pending.length){await call(session,'/segments',pending[0]);pending.shift();remember();}})().finally(()=>{sending=undefined});return sending;}
 return {async add(id:string,original:string,language='auto',spokenAt?:number){if(!pending.some(x=>x.id===id))pending.push({id,original,language,spokenAt});remember();await flush();},flush,get pending(){return pending.length}};
}
