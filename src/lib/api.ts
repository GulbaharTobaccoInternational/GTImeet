import type {Session,MeetingDetails,MeetingFile,Snapshot,ViewState} from '../../shared/types';
export class ApiError extends Error{constructor(message:string,public status:number){super(message);}}
export async function api<T>(path:string,options:RequestInit={},session?:Session):Promise<T>{const response=await fetch(`/api${path}`,{...options,signal:AbortSignal.any([...(options.signal?[options.signal]:[]),AbortSignal.timeout(30000)]),headers:{'Content-Type':'application/json',...(session?{Authorization:`Bearer ${session.token}`} : {}),...options.headers}});if(!response.ok){const data=await response.json().catch(()=>({})) as {error?:string};throw new ApiError(data.error||'Could not connect. Please try again.',response.status);}return response.json() as Promise<T>;}
export const endpoint=(s:Session,path:string)=>`/meetings/${s.meeting.id}${path}`;
export const call=<T>(s:Session,path:string,body?:unknown,method=body===undefined?'GET':'POST')=>api<T>(endpoint(s,path),{method,...(body===undefined?{}:{body:JSON.stringify(body)})},s);
export const details=(s:Session)=>call<MeetingDetails>(s,'/details');
export function saveSession(session:Session){const sessions=getSessions();sessions[session.meeting.id]=session;localStorage.setItem('gti.sessions',JSON.stringify(sessions));}
export function getSessions():Record<string,Session>{try{return JSON.parse(localStorage.getItem('gti.sessions')||'{}')}catch{return {}}}
export const getSession=(id:string)=>getSessions()[id];
export function pref(key:string,fallback=''){return localStorage.getItem(`gti.${key}`)||fallback;}
export function setPref(key:string,value:string){localStorage.setItem(`gti.${key}`,value);}
export function navigate(path:string){history.pushState(null,'',path);window.dispatchEvent(new PopStateEvent('popstate'));}
export const displayCode=(code:string)=>`${code.slice(0,3)}-${code.slice(3)}`;
export const meetingLink=(s:Session)=>`${location.origin}/join/${s.meeting.code}`;
export async function copyLink(s:Session){await navigator.clipboard.writeText(meetingLink(s));}
export function humanDuration(start:string,end?:string|null){const total=Math.max(0,Math.floor(((end?new Date(end).getTime():Date.now())-new Date(start).getTime())/1000));return total<60?'< 1 min':`${Math.round(total/60)} min`;}
export async function upload(s:Session,file:File,kind:'file'|'snapshot',snapshot?:{file_id:string;page:number;note:string;decision:'approved'|'changes'|null;view:ViewState}):Promise<MeetingFile|Snapshot>{if(file.size>20*1024*1024)throw new Error('Choose a file smaller than 20 MB.');if(!['application/pdf','image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Choose a PDF, PNG, JPG or WEBP file.');const ticket=await call<{url:string;ticket:string}>(s,'/uploads',{name:file.name,mime:file.type,size:file.size,kind});const r=await fetch(ticket.url,{method:'PUT',headers:{'Content-Type':file.type,'x-upsert':'false'},body:file});if(!r.ok)throw new Error('The upload did not finish. Your call is still connected. Please retry.');return call<MeetingFile|Snapshot>(s,'/uploads/complete',{ticket:ticket.ticket,snapshot});}
export async function fileUrl(s:Session,id:string,kind:'files'|'snapshots'='files'){return(await call<{url:string}>(s,`/${kind}/${id}/url`)).url;}
