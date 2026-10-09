import {RoomServiceClient} from 'livekit-server-sdk';
import {db,ensure,generateMinutes,type Env} from './services';
import {setSolo} from './solo';
import {repairSegment} from './inference';
import {unclearMarkers} from '../shared/inference';
import type {Meeting,Participant} from '../shared/types';

type Member={id:string;name:string;leftAt?:number;finalizedAt?:number};
type State={id:string;hostId:string;startedAt:string;members:Record<string,Member>;endedAt?:number;roomTerminatedAt?:number;tokensRevokedAt?:number;revision:number;summaryRevision?:number;summaryAttempts?:number;soloId?:string|null;soloAt?:string|null;soloRevision?:number};
type PendingSegment={id:string;meeting_id:string;participant_id:string;speaker:string;original:string;language:string;created_at:string};
export type LifecycleStatus={ended:boolean;endedAt:number|null;roomTerminatedAt:number|null;finalizationPending:boolean};
const status=(s:State):LifecycleStatus=>({ended:!!s.endedAt,endedAt:s.endedAt||null,roomTerminatedAt:s.roomTerminatedAt||null,finalizationPending:!!s.endedAt&&s.summaryRevision!==s.revision});
const missing=(error:unknown)=>{const e=error as {status?:number;code?:string};return e.status===404||e.code==='not_found';};

/** The call's ended flag is durable and independent of Supabase and AI availability. */
export class MeetingLifecycle {
 private terminating?:Promise<void>;
 private working?:Promise<void>;
 constructor(private state:DurableObjectState,private env:Env){}
 private async change<T>(visit:(s:State)=>Promise<T>|T){return this.state.blockConcurrencyWhile(async()=>{const s=await this.state.storage.get<State>('meeting');if(!s)throw new Error('Meeting lifecycle is not initialized.');const result=await visit(s);await this.state.storage.put('meeting',s);return result;});}
 private async schedule(delay=1000){const alarm=await this.state.storage.getAlarm(),next=Date.now()+delay;if(alarm===null||alarm>next)await this.state.storage.setAlarm(next);}
 async fetch(request:Request){
  const input=await request.json() as {action:string;meeting?:Meeting;participant?:Participant;participantId?:string;id?:string;original?:string;language?:string;spokenAt?:number};
  if(input.action==='register'){
   const meeting=input.meeting!,participant=input.participant;
   const result=await this.state.blockConcurrencyWhile(async()=>{let s=await this.state.storage.get<State>('meeting');s??={id:meeting.id,hostId:meeting.host_id,startedAt:meeting.started_at,members:{},revision:0,...(meeting.status==='ended'?{endedAt:Date.parse(meeting.ended_at||new Date().toISOString())}:{})};
    if((meeting.solo_revision||0)>=(s.soloRevision||0)){s.soloRevision=meeting.solo_revision||0;s.soloId=meeting.solo_speaker_id;s.soloAt=meeting.solo_started_at;}
    if(participant&&(!s.endedAt||!s.members[participant.id]))s.members[participant.id]={id:participant.id,name:participant.name};await this.state.storage.put('meeting',s);return status(s);});
   return Response.json(result);
  }
  const current=await this.state.storage.get<State>('meeting');if(!current)return Response.json({error:'Reconnect to initialize this meeting.'},{status:409});
  if(input.action==='authorize'){if(!current.members[input.participantId||''])return Response.json({error:'Please rejoin this meeting.'},{status:403});return Response.json(status(current));}
  if(input.action==='state')return Response.json(status(current));
  if(input.action==='sweep'){await this.schedule();return Response.json({ok:true});}
  if(input.action!=='external-end'&&!current.members[input.participantId||''])return Response.json({error:'This participant is not registered in the meeting.'},{status:403});
  if(input.action==='end'&&current.hostId!==input.participantId)return Response.json({error:'Only the host can end the meeting for everyone.'},{status:403});
  if(input.action==='end'||input.action==='external-end'||input.action==='leave'){
   const result=await this.change(s=>{if(input.action==='leave'){s.members[input.participantId!].leftAt??=Date.now();}if(input.action!=='leave'||Object.values(s.members).every(p=>p.leftAt))s.endedAt??=Date.now();return status(s);});
   await this.schedule();
   if(result.ended){const stop=this.terminate();this.state.waitUntil(stop.catch(()=>{}));await Promise.race([stop.catch(()=>{}),new Promise(resolve=>setTimeout(resolve,1200))]);}
   this.state.waitUntil(this.work());return Response.json({...status((await this.state.storage.get<State>('meeting'))!),ok:true});
  }
  if(input.action==='segment'){
   const p=current.members[input.participantId!];const spokenAt=Math.max(Date.parse(current.startedAt),Math.min(Date.now(),input.spokenAt||Date.now()));
   if(current.soloId&&current.soloId!==p.id&&spokenAt>=Date.parse(current.soloAt||''))return Response.json({error:'Your microphone is paused during Solo Speaker.'},{status:403});
   const id=`${p.id}:${input.id}`,key=`segment:${id}`;
   await this.change(async s=>{if(await this.state.storage.get(key)||await this.state.storage.get(`seen:${id}`))return;const row:PendingSegment={id,meeting_id:s.id,participant_id:p.id,speaker:p.name,original:input.original!,language:input.language||'auto',created_at:new Date(spokenAt).toISOString()};await this.state.storage.put(key,row);s.revision++;s.summaryAttempts=0;});
   await this.schedule(250);this.state.waitUntil(this.work());return Response.json({id,durable:true});
  }
  if(input.action==='finalized'){await this.change(s=>{s.members[input.participantId!].finalizedAt=Date.now();});await this.schedule(250);return Response.json({ok:true});}
  return Response.json({error:'Unknown lifecycle action.'},{status:400});
 }
 private terminate():Promise<void>{
  if(this.terminating)return this.terminating;
  this.terminating=(async()=>{const s=(await this.state.storage.get<State>('meeting'))!;if(s.roomTerminatedAt&&s.tokensRevokedAt)return;
   const rooms=new RoomServiceClient(this.env.LIVEKIT_URL.replace('wss:','https:'),this.env.LIVEKIT_API_KEY,this.env.LIVEKIT_API_SECRET,{requestTimeout:4});
   if(!s.roomTerminatedAt){try{await rooms.deleteRoom(s.id);}catch(error){if(!missing(error))throw error;}
   await this.change(current=>{current.roomTerminatedAt=Date.now();});}console.log('meeting_room_terminated',JSON.stringify({meetingId:s.id,endedAt:s.endedAt,terminatedAt:Date.now()}));
   // Cloud token revocation also prevents old tokens from recreating a deleted room.
   await Promise.all(Object.keys(s.members).map(id=>rooms.removeParticipant(s.id,id,{revokeTokenTs:BigInt(Math.ceil(Date.now()/1000)+1)}).catch(error=>{if(!missing(error))throw error;})));await this.change(current=>{current.tokensRevokedAt=Date.now();});
  })().finally(()=>{this.terminating=undefined;});return this.terminating;
 }
 private work():Promise<void>{if(this.working)return this.working;this.working=this.persist().catch(async error=>{console.error('meeting_finalize_retry',error instanceof Error?error.message:'Persistence unavailable');await this.schedule(5000);}).finally(()=>{this.working=undefined;});return this.working;}
 private async persist(){
  let s=(await this.state.storage.get<State>('meeting'))!;const d=db(this.env);
  if(s.endedAt){const update=await d.from('meetings').update({status:'ended',ended_at:new Date(s.endedAt).toISOString()}).eq('id',s.id);ensure(update.error?null:true,update.error);}
  const left=Object.values(s.members).filter(p=>p.leftAt);if(left.length){const saved=await d.from('participants').update({last_seen:new Date(0).toISOString(),hand_raised:false}).in('id',left.map(p=>p.id)).eq('meeting_id',s.id);ensure(saved.error?null:true,saved.error);}
  if(!s.endedAt&&s.soloId&&left.some(p=>p.id===s.soloId||p.id===s.hostId)){const found=await d.from('meetings').select('*').eq('id',s.id).single();const meeting=ensure(found.data,found.error) as Meeting;if(meeting.status==='active'&&meeting.solo_speaker_id){const next=await setSolo(this.env,meeting,meeting.host_id,null,meeting.solo_revision||0,true);await this.change(current=>{current.soloId=next.solo_speaker_id;current.soloAt=next.solo_started_at;current.soloRevision=next.solo_revision;});}}
  const rows=await this.state.storage.list<PendingSegment>({prefix:'segment:',limit:100});
  if(rows.size){const saved=await d.from('transcript_segments').upsert([...rows.values()],{onConflict:'id',ignoreDuplicates:true});ensure(saved.error?null:true,saved.error);await this.state.storage.put(Object.fromEntries([...rows.values()].map(row=>[`seen:${row.id}`,true])));await this.state.storage.delete([...rows.keys()]);for(const row of rows.values())if(unclearMarkers(row.original).length)this.state.waitUntil(repairSegment(this.env,s.id,row.id).catch(()=>{}));}
  if((await this.state.storage.list({prefix:'segment:',limit:1})).size){await this.schedule(250);return;}
  s=(await this.state.storage.get<State>('meeting'))!;if(!s.endedAt)return;
  if(!s.tokensRevokedAt){this.state.waitUntil(this.terminate().catch(()=>{}));await this.schedule(1000);}
  if(s.summaryRevision===s.revision)return;
  // Drain final committed audio after disconnect; late durable arrivals invalidate an older summary.
  if(Date.now()-s.endedAt<2000||Object.values(s.members).some(p=>!p.finalizedAt)&&Date.now()-s.endedAt<30000){await this.schedule(1000);return;}
  if((s.summaryAttempts||0)>=3)return;
  const revision=s.revision;await this.change(current=>{current.summaryAttempts=(current.summaryAttempts||0)+1;});
  const pending=await d.from('meetings').update({summary_status:'pending'}).eq('id',s.id).neq('summary_status','generating');ensure(pending.error?null:true,pending.error);
  await generateMinutes(this.env,s.id);
  const result=await d.from('meetings').select('summary_status').eq('id',s.id).single();ensure(result.data,result.error);
  if(result.data?.summary_status==='ready'){await this.change(current=>{current.summaryRevision=revision;});if((await this.state.storage.get<State>('meeting'))!.revision!==revision)await this.schedule(1000);}
  else await this.schedule(60000);
 }
 async alarm(){const s=await this.state.storage.get<State>('meeting');if(!s)return;if(s.endedAt&&!s.tokensRevokedAt)this.state.waitUntil(this.terminate().catch(async()=>{await this.schedule(1000);}));await this.work();}
}
export async function lifecycle(e:Env,id:string,body:Record<string,unknown>){const stub=e.MEETING_LIFECYCLE.get(e.MEETING_LIFECYCLE.idFromName(id));return stub.fetch('https://meeting-lifecycle.internal/',{method:'POST',body:JSON.stringify(body)});}
export async function registerLifecycle(e:Env,meeting:Meeting,participant?:Participant){const r=await lifecycle(e,meeting.id,{action:'register',meeting,participant});if(!r.ok)throw new Error('Could not initialize the meeting lifecycle.');return r.json() as Promise<LifecycleStatus>;}

/** Initialize rooms created before the lifecycle binding existed, once. Normal calls never read the database here. */
export async function existingLifecycle(e:Env,id:string,body:Record<string,unknown>){
 const response=await lifecycle(e,id,body);if(response.status!==409)return response;
 const d=db(e);const [meeting,participants]=await Promise.all([d.from('meetings').select('*').eq('id',id).single(),d.from('participants').select('*').eq('meeting_id',id)]);
 const m=ensure(meeting.data,meeting.error) as Meeting;const members=ensure(participants.data,participants.error) as Participant[];
 await registerLifecycle(e,m);for(const participant of members)await registerLifecycle(e,m,participant);
 return lifecycle(e,id,body);
}
