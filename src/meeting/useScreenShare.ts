import {useCallback,useEffect,useRef,useState} from 'react';
import {ConnectionState,Room,RoomEvent,Track,type LocalTrack,type LocalVideoTrack,type Participant} from 'livekit-client';
import type {Session} from '../../shared/types';
import type {ShareLease} from '../../shared/screen-share';
import {call} from '../lib/api';
export function useScreenShare(room:Room,session:Session,notify:(message:string)=>void,blocked:boolean){
 const [lease,setLease]=useState<ShareLease|null>(null),[busy,setBusy]=useState(false),[version,render]=useState(0),[capturing,setCapturing]=useState(false);
 const current=useRef<ShareLease|null>(null),tracks=useRef<LocalTrack[]>([]),pendingTracks=useRef<LocalTrack[]>([]),alive=useRef(true),operation=useRef(0),working=useRef(false),polling=useRef(false),stopRef=useRef<()=>Promise<void>>(async()=>{}),blockedRef=useRef(blocked);blockedRef.current=blocked;
 const apply=(next:ShareLease|null)=>{current.current=next;if(alive.current)setLease(next);};
 const stop=useCallback(async()=>{
  operation.current++;const owned=tracks.current;tracks.current=[];for(const track of pendingTracks.current)if(!owned.includes(track))track.stop();pendingTracks.current=[];if(alive.current){setCapturing(false);render(v=>v+1);}
  for(const track of owned){track.mediaStreamTrack.onended=null;track.stop();await room.localParticipant.unpublishTrack(track,true).catch(()=>{});}
  const prior=current.current;if(prior?.participantId===session.participant.id){apply(null);await call(session,'/screen-share',{action:'release',claimId:prior.claimId}).catch(()=>{});}
 },[room,session]);stopRef.current=stop;
 const refresh=useCallback(async()=>{
  if(polling.current||room.state!==ConnectionState.Connected)return;polling.current=true;
  try{const prior=current.current,own=tracks.current.length>0&&prior?.participantId===session.participant.id;
   const result=await call<{lease:ShareLease|null}>(session,'/screen-share',{action:own?'renew':'state',...(own?{claimId:prior.claimId}:{})});
   if(!alive.current)return;apply(result.lease);if(tracks.current.length&&result.lease?.participantId!==session.participant.id){await stopRef.current();notify('Screen sharing passed to another participant.');}
  }catch(error){if(tracks.current.length&&(error as {status?:number}).status===409){apply(null);await stopRef.current();notify('Screen sharing passed to another participant.');}}
  finally{polling.current=false;}
 },[room,session,notify]);
 useEffect(()=>{
  alive.current=true;const update=()=>{render(v=>v+1);};const changed=()=>{update();void refresh();};
  const data=(_bytes:Uint8Array,_participant:unknown,_kind:unknown,topic?:string)=>{if(topic==='gti-screen-share')void refresh();};
  const disconnected=()=>{void stopRef.current();update();};const muted=(publication:{source:Track.Source;isMuted:boolean},participant:Participant)=>{update();if(participant===room.localParticipant&&publication.source===Track.Source.ScreenShare&&publication.isMuted)void stopRef.current();};
  room.on(RoomEvent.TrackSubscribed,update).on(RoomEvent.TrackUnsubscribed,update).on(RoomEvent.TrackPublished,changed).on(RoomEvent.TrackUnpublished,changed).on(RoomEvent.LocalTrackPublished,update).on(RoomEvent.LocalTrackUnpublished,update).on(RoomEvent.ParticipantDisconnected,changed).on(RoomEvent.TrackMuted,muted).on(RoomEvent.TrackUnmuted,update).on(RoomEvent.DataReceived,data).on(RoomEvent.Connected,changed).on(RoomEvent.Reconnected,changed).on(RoomEvent.Disconnected,disconnected);
  const timer=setInterval(()=>void refresh(),8000);void refresh();
  return()=>{alive.current=false;clearInterval(timer);room.off(RoomEvent.TrackSubscribed,update).off(RoomEvent.TrackUnsubscribed,update).off(RoomEvent.TrackPublished,changed).off(RoomEvent.TrackUnpublished,changed).off(RoomEvent.LocalTrackPublished,update).off(RoomEvent.LocalTrackUnpublished,update).off(RoomEvent.ParticipantDisconnected,changed).off(RoomEvent.TrackMuted,muted).off(RoomEvent.TrackUnmuted,update).off(RoomEvent.DataReceived,data).off(RoomEvent.Connected,changed).off(RoomEvent.Reconnected,changed).off(RoomEvent.Disconnected,disconnected);void stopRef.current();};
 },[room,refresh]);
 useEffect(()=>{const audio=tracks.current.find(t=>t.source===Track.Source.ScreenShareAudio);if(!audio)return;void(async()=>{if(blocked){audio.mediaStreamTrack.enabled=false;await room.localParticipant.unpublishTrack(audio,false);}else{audio.mediaStreamTrack.enabled=true;if(!room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio))await room.localParticipant.publishTrack(audio,{source:Track.Source.ScreenShareAudio});}})().catch(()=>notify('Screen audio is paused. Change the shared screen to enable it again.'));},[blocked,room,notify]);
 async function start(takeoverFrom?:string){
  if(working.current)return;if(!navigator.mediaDevices?.getDisplayMedia){notify('This browser can view shared screens but cannot start screen capture. Use a supported desktop browser to share.');return;}
  working.current=true;setBusy(true);const generation=++operation.current;let captured:LocalTrack[]=[];let claimed:ShareLease|undefined;
  try{
   // Native picker is invoked in the click gesture, before any network request.
   captured=await room.localParticipant.createScreenTracks({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:2},resolution:{width:1920,height:1080,frameRate:15},contentHint:'detail',surfaceSwitching:'include',systemAudio:'include',selfBrowserSurface:'exclude'});
   if(!alive.current||generation!==operation.current)throw new Error('Capture canceled.');pendingTracks.current=captured;setCapturing(true);
   const result=await call<{lease:ShareLease}>(session,'/screen-share',{action:'claim',...(takeoverFrom?{takeoverFrom}:{})});claimed=result.lease;
   if(!alive.current||generation!==operation.current)throw new Error('Capture canceled.');apply(result.lease);
   const video=captured.find(t=>t.kind===Track.Kind.Video) as LocalVideoTrack|undefined;if(!video)throw new Error('The browser did not provide a screen video track.');
   const old=tracks.current,oldVideo=old.find(t=>t.source===Track.Source.ScreenShare) as LocalVideoTrack|undefined;
   if(oldVideo){const native=oldVideo.mediaStreamTrack;native.onended=null;await oldVideo.replaceTrack(video.mediaStreamTrack);native.stop();captured=captured.map(t=>t===video?oldVideo:t);}
   else await room.localParticipant.publishTrack(video,{source:Track.Source.ScreenShare,videoCodec:'vp8',simulcast:true,screenShareEncoding:{maxBitrate:4000000,maxFramerate:15},degradationPreference:'maintain-resolution'});
   tracks.current=captured;pendingTracks.current=[];
   for(const audio of old.filter(t=>t.kind===Track.Kind.Audio)){await room.localParticipant.unpublishTrack(audio,true).catch(()=>{});audio.stop();}
   for(const audio of captured.filter(t=>t.kind===Track.Kind.Audio)){if(blockedRef.current)audio.mediaStreamTrack.enabled=false;else await room.localParticipant.publishTrack(audio,{source:Track.Source.ScreenShareAudio}).catch(()=>{audio.stop();notify('Your screen is shared. This browser could not share its audio.');});}
   const native=captured.find(t=>t.kind===Track.Kind.Video)!.mediaStreamTrack;native.onended=()=>{void stopRef.current();};
   if(!alive.current||generation!==operation.current){await stopRef.current();return;}
   setCapturing(true);render(v=>v+1);
  }catch(error){pendingTracks.current=[];if(alive.current)setCapturing(tracks.current.length>0);for(const track of captured)if(!tracks.current.includes(track))track.stop();
   if(claimed&&!tracks.current.length){await call(session,'/screen-share',{action:'release',claimId:claimed.claimId}).catch(()=>{});apply(null);}
   const name=(error as DOMException).name;if(alive.current&&name!=='NotAllowedError'&&name!=='AbortError'&&(error as Error).message!=='Capture canceled.')notify((error as Error).message||'Screen sharing could not start.');
  }finally{working.current=false;if(alive.current)setBusy(false);}
 }
 const participants=[room.localParticipant,...room.remoteParticipants.values()];
 const sharers=participants.filter(p=>{const publication=p.getTrackPublication(Track.Source.ScreenShare);return publication&&!publication.isMuted;});
 const active=sharers.find(p=>p.identity===lease?.participantId)||sharers[0];
 return{lease,busy,capturing,active,version,start,stop,audio:tracks.current.some(t=>t.kind===Track.Kind.Audio&&t.mediaStreamTrack.readyState==='live'),supported:!!navigator.mediaDevices?.getDisplayMedia};
}
