import {useCallback,useEffect,useRef,useState} from 'react';
import {Room,RoomEvent,ConnectionState} from 'livekit-client';
import type {Meeting,Session,SoloState} from '../../shared/types';
import {call} from '../lib/api';
const fromMeeting=(m:Meeting):SoloState=>({speakerId:m.solo_speaker_id||null,revision:m.solo_revision||0,priorMics:m.solo_prior_mics||{},applied:m.solo_applied!==false});
export function useSolo(room:Room,session:Session,notify:(message:string)=>void){
 const [state,setState]=useState<SoloState>(()=>fromMeeting(session.meeting));const stateRef=useRef(state);const [busy,setBusy]=useState(false);const restoring=useRef(false);const restored=useRef(-1);const wanted=useRef(false);
 const apply=useCallback((next:SoloState)=>{
  if(next.revision<stateRef.current.revision)return;
  const before=stateRef.current;
  if(next.speakerId&&(!before.speakerId||before.revision!==next.revision))wanted.current=before.speakerId?wanted.current:room.localParticipant.isMicrophoneEnabled;
  stateRef.current=next;setState(next);
 },[room]);
 const syncMic=useCallback(async()=>{
  const current=stateRef.current,local=room.localParticipant;
  if(room.state!==ConnectionState.Connected)return;
  if(current.speakerId&&current.speakerId!==session.participant.id){if(local.isMicrophoneEnabled)await local.setMicrophoneEnabled(false);return;}
  const sources=local.permissions?.canPublishSources;
  const permission=local.permissions?.canPublish!==false&&(!sources?.length||sources.includes(2));
  if(!current.applied||!permission||!current.revision||restored.current===current.revision||restoring.current)return;
  const shouldRestore=wanted.current||current.priorMics[session.participant.id]===true;
  restoring.current=true;
  try{if(shouldRestore&&!local.isMicrophoneEnabled)await local.setMicrophoneEnabled(true);restored.current=current.revision;}finally{restoring.current=false;}
 },[room,session]);
 useEffect(()=>{const metadata=(raw:string)=>{try{const next=JSON.parse(raw)?.solo;if(next&&typeof next.revision==='number'&&typeof next.applied==='boolean'&&(next.speakerId===null||typeof next.speakerId==='string'))apply(next);}catch{/* Ignore unrelated room metadata. */}};const sync=()=>{void syncMic().catch(()=>notify('Your microphone can be turned on again.'));};room.on(RoomEvent.RoomMetadataChanged,metadata);room.on(RoomEvent.ParticipantPermissionsChanged,sync);room.on(RoomEvent.Reconnected,sync);if(room.metadata)metadata(room.metadata);return()=>{room.off(RoomEvent.RoomMetadataChanged,metadata);room.off(RoomEvent.ParticipantPermissionsChanged,sync);room.off(RoomEvent.Reconnected,sync)};},[room,apply,syncMic,notify]);
 useEffect(()=>{void syncMic().catch(()=>notify('Your microphone can be turned on again.'));},[state,syncMic,notify]);
 async function change(speakerId:string|null){if(busy)return;setBusy(true);try{const result=await call<{solo:SoloState}>(session,'/solo',{speakerId,revision:stateRef.current.revision});apply(result.solo);}catch(error){notify((error as Error).message);}finally{setBusy(false);}}
 return {state,busy,apply,restore:(meeting:Meeting)=>apply(fromMeeting(meeting)),blocked:!!state.speakerId&&state.speakerId!==session.participant.id,canEnd:!!state.speakerId&&(session.participant.id===session.meeting.host_id||session.participant.id===state.speakerId),start:(id:string)=>change(id),end:()=>change(null)};
}
