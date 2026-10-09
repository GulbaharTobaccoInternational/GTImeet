import type {Session} from '../../shared/types';
import {api,endpoint} from '../lib/api';
import {transcriptQueue} from '../translation/useCaptions';
const exits=new Map<string,Promise<void>>(),finishing=new Set<string>();
const key=(s:Session)=>`gti.exit.${s.meeting.id}.${s.participant.id}`;
const post=(s:Session,path:string)=>api(endpoint(s,path),{method:'POST',body:'{}',keepalive:true},s);
/** Navigation does not cancel termination. A reload can replay the same idempotent request. */
export function requestExit(s:Session,end:boolean){
 const id=key(s);if(exits.has(id))return exits.get(id)!;try{localStorage.setItem(id,end?'end':'leave');}catch{console.error('meeting_exit_retry_storage_unavailable');}
 const task=(async()=>{for(let attempt=0;attempt<5;attempt++){try{await post(s,end?'/end':'/leave');try{localStorage.removeItem(id);}catch{/* The server already accepted the exit. */}return;}catch{await new Promise(resolve=>setTimeout(resolve,Math.min(1000*2**attempt,15000)));}}})().finally(()=>exits.delete(id));exits.set(id,task);return task;
}
export function finishInBackground(s:Session,drain:Promise<void>,queue:ReturnType<typeof transcriptQueue>,typed:()=>Promise<void>){
 const id=key(s);finishing.add(id);
 void(async()=>{await Promise.allSettled([drain,typed()]);for(let attempt=0;attempt<5;attempt++){try{await queue.flush();await post(s,'/finalize');return;}catch{await new Promise(resolve=>setTimeout(resolve,Math.min(1000*2**attempt,15000)));}}})().finally(()=>finishing.delete(id));
}
export function resumeFinalization(s:Session){
 const exit=localStorage.getItem(key(s));if(exit)void requestExit(s,exit==='end');
 if(!finishing.has(key(s)))finishInBackground(s,Promise.resolve(),transcriptQueue(s),async()=>{});
}

export function resumePendingExit(s:Session){if(localStorage.getItem(key(s)))resumeFinalization(s);}
