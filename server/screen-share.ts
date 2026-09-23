import {DataPacket_Kind,TrackSource} from 'livekit-server-sdk';
import {livekit} from './solo';
import type {Env} from './services';
import {ownsShare,shareConflict,type ShareAction,type ShareLease} from '../shared/screen-share';
/** One serialized, durable floor per room. Independent of document presentation and Solo Speaker. */
export class ScreenShareFloor {
 constructor(private state:DurableObjectState,private env:Env){}
 async fetch(request:Request){return this.state.blockConcurrencyWhile(async()=>{
  const input=await request.json() as Omit<ShareAction,'action'>&{action:ShareAction['action']|'close';meetingId:string;participantId:string;name:string};
  if(input.action==='close'){await this.state.storage.deleteAll();return Response.json({lease:null,ended:true});}
  let lease=await this.state.storage.get<ShareLease>('lease')||null;const lk=livekit(this.env),now=Date.now();
  if(lease&&lease.expiresAt<now){const people=await lk.listParticipants(input.meetingId);const owner=people.find(p=>p.identity===lease!.participantId);if(owner?.tracks.some(t=>t.source===TrackSource.SCREEN_SHARE&&!t.muted)){lease.expiresAt=now+30000;await this.state.storage.put('lease',lease);}else{lease=null;await this.state.storage.delete('lease');}}
  if(input.action==='claim'){
   const people=await lk.listParticipants(input.meetingId);if(!people.some(p=>p.identity===input.participantId))return Response.json({error:'Connect to the meeting before sharing.'},{status:409});
   if(shareConflict(lease,input.participantId,input.takeoverFrom))return Response.json({error:`${lease!.name} is sharing. Choose Take over sharing to replace their screen.`,lease},{status:409});
   if(lease&&lease.participantId===input.participantId)return Response.json({lease});
   if(lease){const old=people.find(p=>p.identity===lease!.participantId);for(const track of old?.tracks.filter(t=>[TrackSource.SCREEN_SHARE,TrackSource.SCREEN_SHARE_AUDIO].includes(t.source))||[])await lk.mutePublishedTrack(input.meetingId,old!.identity,track.sid,true);}
   lease={participantId:input.participantId,name:input.name,claimId:crypto.randomUUID(),expiresAt:now+30000};await this.state.storage.put('lease',lease);
   await lk.sendData(input.meetingId,new TextEncoder().encode('{"type":"screen-floor-changed"}'),DataPacket_Kind.RELIABLE,{topic:'gti-screen-share'}).catch(()=>{});
  }else if(input.action==='renew'){
   if(!ownsShare(lease,input.participantId,input.claimId))return Response.json({error:'Screen sharing has changed.',lease},{status:409});lease!.expiresAt=now+30000;await this.state.storage.put('lease',lease);
  }else if(input.action==='release'&&ownsShare(lease,input.participantId,input.claimId)){lease=null;await this.state.storage.delete('lease');}
  return Response.json({lease});
 });}
}
