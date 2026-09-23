import {useCallback,useEffect,useRef,useState} from 'react';
import {ConnectionState,Room,RoomEvent,Track,type LocalTrack,type LocalVideoTrack,type Participant,type LocalTrackPublication} from 'livekit-client';
import type {Session} from '../../shared/types';
import type {ShareLease} from '../../shared/screen-share';
import {call} from '../lib/api';
import {ScreenCapture} from './ScreenCapture';
export function useScreenShare(room:Room,session:Session,notify:(message:string)=>void,blocked:boolean){
 const [lease,setLease]=useState<ShareLease|null>(null),[busy,setBusy]=useState(false),[version,render]=useState(0),[capturing,setCapturing]=useState(false),[conflict,setConflict]=useState(false);
 const current=useRef<ShareLease|null>(null),tracks=useRef<LocalTrack[]>([]),capture=useRef<ScreenCapture|null>(null),alive=useRef(true),operation=useRef(0),working=useRef(false),polling=useRef(false),pollAgain=useRef(false),floorEpoch=useRef(0),starting=useRef(Promise.resolve()),stopping=useRef(Promise.resolve()),stopRef=useRef<()=>Promise<void>>(async()=>{}),blockedRef=useRef(blocked);blockedRef.current=blocked;
 const apply=(next:ShareLease|null)=>{current.current=next;if(alive.current)setLease(next);};
 const stop=useCallback(()=>{
  const owned=capture.current;if(!owned)return stopping.current;
  const prior=current.current;
  capture.current=null;tracks.current=[];operation.current++;floorEpoch.current++;working.current=false;
  if(prior?.participantId===session.participant.id)apply(null);
  if(alive.current){setCapturing(false);setBusy(false);render(v=>v+1);}
  const cleanup=owned.stop(async()=>{if(prior?.participantId===session.participant.id)await call(session,'/screen-share',{action:'release',claimId:prior.claimId}).catch(()=>{});});
  stopping.current=cleanup;return cleanup;
 },[room,session]);stopRef.current=stop;
 const refresh=useCallback(async()=>{
  if(polling.current){pollAgain.current=true;return;}
  if(room.state!==ConnectionState.Connected||working.current)return;
  polling.current=true;
  try{do{
   pollAgain.current=false;const epoch=floorEpoch.current,prior=current.current,own=!!capture.current&&!capture.current.stopped&&prior?.participantId===session.participant.id;
   try{const result=await call<{lease:ShareLease|null}>(session,'/screen-share',{action:own?'renew':'state',...(own?{claimId:prior.claimId}:{})});
    if(!alive.current||epoch!==floorEpoch.current||working.current)continue;
    apply(result.lease);if(capture.current&&result.lease?.participantId!==session.participant.id){await stopRef.current();notify('Screen sharing passed to another participant.');}
   }catch(error){if(alive.current&&epoch===floorEpoch.current&&!working.current&&capture.current&&(error as {status?:number}).status===409){apply(null);await stopRef.current();notify('Screen sharing passed to another participant.');pollAgain.current=true;}}
  }while(pollAgain.current&&alive.current&&room.state===ConnectionState.Connected&&!working.current);
  }finally{polling.current=false;}
 },[room,session,notify]);
 useEffect(()=>{
  alive.current=true;const update=()=>{if(alive.current)render(v=>v+1);};const changed=()=>{update();void refresh();};
  const data=(_bytes:Uint8Array,_participant:unknown,_kind:unknown,topic?:string)=>{if(topic==='gti-screen-share')void refresh();};
  const disconnected=()=>{void stopRef.current();update();};
  const unpublished=(publication:LocalTrackPublication)=>{if(publication.source===Track.Source.ScreenShare&&publication.track&&capture.current?.tracks.has(publication.track))void stopRef.current();update();};
  const muted=(publication:{source:Track.Source;isMuted:boolean},participant:Participant)=>{update();if(participant===room.localParticipant&&publication.source===Track.Source.ScreenShare&&publication.isMuted)void stopRef.current();};
  room.on(RoomEvent.TrackSubscribed,changed).on(RoomEvent.TrackUnsubscribed,changed).on(RoomEvent.TrackPublished,changed).on(RoomEvent.TrackUnpublished,changed).on(RoomEvent.LocalTrackPublished,update).on(RoomEvent.LocalTrackUnpublished,unpublished).on(RoomEvent.ParticipantDisconnected,changed).on(RoomEvent.TrackMuted,muted).on(RoomEvent.TrackUnmuted,update).on(RoomEvent.DataReceived,data).on(RoomEvent.Connected,changed).on(RoomEvent.Reconnected,changed).on(RoomEvent.Disconnected,disconnected);
  const timer=setInterval(()=>void refresh(),8000);void refresh();
  return()=>{alive.current=false;clearInterval(timer);room.off(RoomEvent.TrackSubscribed,changed).off(RoomEvent.TrackUnsubscribed,changed).off(RoomEvent.TrackPublished,changed).off(RoomEvent.TrackUnpublished,changed).off(RoomEvent.LocalTrackPublished,update).off(RoomEvent.LocalTrackUnpublished,unpublished).off(RoomEvent.ParticipantDisconnected,changed).off(RoomEvent.TrackMuted,muted).off(RoomEvent.TrackUnmuted,update).off(RoomEvent.DataReceived,data).off(RoomEvent.Connected,changed).off(RoomEvent.Reconnected,changed).off(RoomEvent.Disconnected,disconnected);void stopRef.current();};
 },[room,refresh]);
 useEffect(()=>{const owner=capture.current,audio=tracks.current.find(t=>t.source===Track.Source.ScreenShareAudio);if(!audio||!owner)return;void(async()=>{if(blocked){audio.mediaStreamTrack.enabled=false;await room.localParticipant.unpublishTrack(audio,false);}else if(!owner.stopped&&audio.mediaStreamTrack.readyState==='live'){audio.mediaStreamTrack.enabled=true;if(!room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio))await room.localParticipant.publishTrack(audio,{source:Track.Source.ScreenShareAudio});if(owner.stopped)await room.localParticipant.unpublishTrack(audio,true);}})().catch(()=>{if(!owner.stopped)notify('Screen audio is paused. Change the shared screen to enable it again.');});},[blocked,room,notify]);
 async function start(takeoverFrom?:string){
  if(working.current)return;if(!navigator.mediaDevices?.getDisplayMedia){notify('This browser can view shared screens but cannot start screen capture. Use a supported desktop browser to share.');return;}
  const previousStart=starting.current;let settled!:()=>void;starting.current=new Promise<void>(resolve=>{settled=resolve;});
  working.current=true;setBusy(true);setConflict(false);floorEpoch.current++;const generation=++operation.current;let captured:LocalTrack[]=[];let claimed:ShareLease|undefined;let owner:ScreenCapture|null=null;
  const valid=()=>alive.current&&generation===operation.current&&!owner?.stopped;
  const check=()=>{if(!valid()||captured.some(t=>t.kind===Track.Kind.Video&&t.mediaStreamTrack.readyState!=='live'))throw new Error('Capture canceled.');};
  try{
   // Keep the native picker inside the user gesture, before any network/cleanup await.
   captured=await room.localParticipant.createScreenTracks({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:2},resolution:{width:1920,height:1080,frameRate:15},contentHint:'detail',surfaceSwitching:'include',systemAudio:'include',selfBrowserSurface:'exclude'});
   check();
   owner=capture.current||new ScreenCapture(track=>room.localParticipant.unpublishTrack(track,true),()=>{if(capture.current===owner)void stopRef.current();});capture.current=owner;
   for(const track of captured)owner.add(track);check();setCapturing(true);
   await previousStart;await stopping.current;check();
   const result=await call<{lease:ShareLease}>(session,'/screen-share',{action:'claim',...(takeoverFrom?{takeoverFrom}:{})});claimed=result.lease;check();apply(result.lease);
   const video=captured.find(t=>t.kind===Track.Kind.Video) as LocalVideoTrack|undefined;if(!video)throw new Error('The browser did not provide a screen video track.');
   const old=tracks.current,oldVideo=old.find(t=>t.source===Track.Source.ScreenShare) as LocalVideoTrack|undefined;
   if(oldVideo){const native=oldVideo.mediaStreamTrack;owner.unwatch(oldVideo);await oldVideo.replaceTrack(video.mediaStreamTrack);native.stop();check();owner.watch(oldVideo);captured=captured.map(t=>t===video?oldVideo:t);}
   else await room.localParticipant.publishTrack(video,{source:Track.Source.ScreenShare,videoCodec:'vp8',simulcast:true,screenShareEncoding:{maxBitrate:4000000,maxFramerate:15},degradationPreference:'maintain-resolution'});
   check();tracks.current=captured;
   await call(session,'/screen-share',{action:'published',claimId:claimed.claimId});check();
   for(const audio of old.filter(t=>t.kind===Track.Kind.Audio)){await room.localParticipant.unpublishTrack(audio,true).catch(()=>{});audio.stop();owner.forget(audio);check();}
   for(const audio of captured.filter(t=>t.kind===Track.Kind.Audio)){check();if(blockedRef.current)audio.mediaStreamTrack.enabled=false;else await room.localParticipant.publishTrack(audio,{source:Track.Source.ScreenShareAudio}).catch(()=>{audio.stop();notify('Your screen is shared. This browser could not share its audio.');});}
   check();setCapturing(true);render(v=>v+1);
  }catch(error){
   const canceled=!valid();
   if(owner&&capture.current===owner)await stopRef.current();
   for(const track of captured)if(!tracks.current.includes(track))track.stop();
   // A claim can arrive after a native-ended event. Release only that exact claim.
   if(claimed&&(!valid()||!capture.current))await call(session,'/screen-share',{action:'release',claimId:claimed.claimId}).catch(()=>{});
   const name=(error as DOMException).name;
   if(!canceled&&alive.current&&!capture.current&&(error as {status?:number}).status===409){working.current=false;await refresh();if(current.current&&current.current.participantId!==session.participant.id)setConflict(true);else if((error as Error).message!=='Screen sharing has changed.')notify((error as Error).message);}
   else if(!canceled&&alive.current&&name!=='NotAllowedError'&&name!=='AbortError'&&(error as Error).message!=='Capture canceled.')notify((error as Error).message||'Screen sharing could not start.');
  }finally{settled();if(generation===operation.current){working.current=false;if(alive.current)setBusy(false);}void refresh();}
 }
 const participants=[room.localParticipant,...room.remoteParticipants.values()];
 const sharers=participants.filter(p=>{const publication=p.getTrackPublication(Track.Source.ScreenShare);return publication&&!publication.isMuted&&(p!==room.localParticipant||capturing);});
 const active=sharers.find(p=>p.identity===lease?.participantId)||sharers[0];
 return{lease,busy,capturing,active,version,start,stop,refresh,conflict,clearConflict:()=>setConflict(false),audio:tracks.current.some(t=>t.kind===Track.Kind.Audio&&t.mediaStreamTrack.readyState==='live'),supported:!!navigator.mediaDevices?.getDisplayMedia};
}
