import {RoomServiceClient,TrackSource,type ParticipantInfo} from 'livekit-server-sdk';
import {HTTPException} from 'hono/http-exception';
import {db,ensure,type Env} from './services';
import type {Meeting} from '../shared/types';
export const livekit=(e:Env)=>new RoomServiceClient(e.LIVEKIT_URL.replace('wss:','https:'),e.LIVEKIT_API_KEY,e.LIVEKIT_API_SECRET,{requestTimeout:8});
export const microphoneAllowed=(m:Meeting,pid:string)=>!m.solo_speaker_id||m.solo_speaker_id===pid;
export const publishSources=(m:Meeting,pid:string)=>microphoneAllowed(m,pid)?[TrackSource.CAMERA,TrackSource.MICROPHONE,TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO]:[TrackSource.CAMERA,TrackSource.SCREEN_SHARE];
export const soloState=(m:Meeting)=>({speakerId:m.solo_speaker_id||null,revision:m.solo_revision||0,priorMics:m.solo_prior_mics||{},applied:m.solo_applied!==false});
async function apply(e:Env,m:Meeting,participants?:ParticipantInfo[]){
 const lk=livekit(e);const people=participants||await lk.listParticipants(m.id);
 // Metadata stops capture promptly; LiveKit permissions are the authoritative enforcement.
 await lk.updateRoomMetadata(m.id,JSON.stringify({solo:soloState(m)}));
 await Promise.all(people.map(async p=>{
  const result=await lk.updateParticipant(m.id,p.identity,{permission:{canPublish:true,canSubscribe:true,canPublishData:true,canPublishSources:publishSources(m,p.identity)}});
  if(!microphoneAllowed(m,p.identity))for(const track of result.tracks.filter(t=>t.source===TrackSource.MICROPHONE||t.source===TrackSource.SCREEN_SHARE_AUDIO))await lk.mutePublishedTrack(m.id,p.identity,track.sid,true);
 }));
 const result=await db(e).from('meetings').update({solo_applied:true,solo_lock:null,solo_lock_until:null}).eq('id',m.id).eq('solo_revision',m.solo_revision).select().maybeSingle();ensure(result.error?null:true,result.error);
 if(result.data){await lk.updateRoomMetadata(m.id,JSON.stringify({solo:soloState(result.data)}));return result.data as Meeting;}return m;
}
export async function setSolo(e:Env,m:Meeting,actor:string,speaker:string|null,expected:number,system=false){
 if(!system&&m.host_id!==actor&&(speaker!==null||m.solo_speaker_id!==actor))throw new HTTPException(403,{message:'Only the host can select a Solo Speaker. The host or Solo Speaker can end it.'});
 if(m.status!=='active')throw new HTTPException(409,{message:'This meeting has ended.'});
 const people=await livekit(e).listParticipants(m.id);
 if(speaker&&!people.some(p=>p.identity===speaker))throw new HTTPException(409,{message:'That participant is no longer connected.'});
 const prior=Object.fromEntries(people.map(p=>[p.identity,p.tracks.some(t=>t.source===TrackSource.MICROPHONE&&!t.muted)]));
 const changed=await db(e).rpc('gti_claim_solo',{mid:m.id,actor,speaker,expected,operation:crypto.randomUUID(),prior,system_action:system});ensure(changed.data,changed.error);
 const next=changed.data[0] as Meeting|undefined;if(!next)throw new HTTPException(409,{message:'Solo Speaker changed. Please try again.'});
 try{return await apply(e,next,people);}catch(error){console.error('solo_permissions_error',{message:error instanceof Error?error.message:'LiveKit permission update failed'});await db(e).from('meetings').update({solo_lock:null,solo_lock_until:null}).eq('id',m.id).eq('solo_revision',next.solo_revision);throw new HTTPException(503,{message:'Solo Speaker permissions are still updating. Reconnecting the controls…'});}
}
/** At most one connected viewer checks floor presence each five seconds. */
export async function reconcileSolo(e:Env,m:Meeting):Promise<Meeting>{
 if(m.status!=='active'||!m.solo_speaker_id&&m.solo_applied!==false)return m;
 const d=db(e);const claim=await d.from('meetings').update({solo_checked_at:new Date().toISOString()}).eq('id',m.id).eq('solo_revision',m.solo_revision).or(`solo_checked_at.is.null,solo_checked_at.lt.${new Date(Date.now()-5000).toISOString()}`).select().maybeSingle();ensure(claim.error?null:true,claim.error);if(!claim.data)return m;
 const current=claim.data as Meeting;
 if(current.solo_lock_until&&Date.parse(current.solo_lock_until)>Date.now())return current;
 if(current.solo_applied===false)return apply(e,current);
 const people=await livekit(e).listParticipants(m.id);
 if(people.some(p=>p.identity===current.solo_speaker_id)){
  if(current.solo_missing_since)await d.from('meetings').update({solo_missing_since:null}).eq('id',m.id).eq('solo_revision',current.solo_revision);return current;
 }
 if(!current.solo_missing_since){await d.from('meetings').update({solo_missing_since:new Date().toISOString()}).eq('id',m.id).eq('solo_revision',current.solo_revision);return current;}
 if(Date.now()-Date.parse(current.solo_missing_since)<20000)return current;
 return setSolo(e,current,current.host_id,null,current.solo_revision||0,true);
}
