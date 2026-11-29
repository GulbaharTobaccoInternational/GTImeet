import {stablePartial} from '../../shared/translation';
import {SpeechBoundary} from '../audio/speech-boundary';
import {AdaptiveSpeechActivity} from '../audio/speech-activity';
import {RealtimeSessionManager,rotationDelay} from '../audio/session-manager';
import {SpeechTurns,type AudioTurn,type Recognition} from '../audio/speech-turns';
import {api,endpoint,ApiError} from '../lib/api';
import {latency} from './latency';
import type {Session,SpeechTiming} from '../../shared/types';
import {RealtimeConnection,type RealtimeEvent} from '../audio/realtime';
import {speechOptions,wavFromSamples} from '../../shared/speech';
export type SpeechUpdate={id:string;text:string;final:boolean;utteranceComplete?:boolean;language?:string;timing?:SpeechTiming};
type Slot={id:string;connection:RealtimeConnection;track:MediaStreamTrack;turns:SpeechTurns;failed:boolean;activated:boolean;ready:boolean;close():void};
/** Audio boundaries and transcript identity survive replacement of the AI transport. */
export class SpeechSession {
 private boundary=new SpeechBoundary();private activity=new AdaptiveSpeechActivity();private model='gpt-live-transcribe';private manager?:RealtimeSessionManager<Slot>;
 private context?:AudioContext;private meterTrack?:MediaStreamTrack;private closed=false;private blocked=false;private muted=false;
 private speaking=false;private started=0;private lastVoice=0;private chunks:Float32Array[]=[];private stopTask?:Promise<void>;
 private force=()=>{void this.manager?.rotate();};
 constructor(private session:Session,private input:MediaStreamTrack,private onSpeech:(update:SpeechUpdate)=>void|Promise<void>,private onStatus:(status:string)=>void,private spokenLanguage='auto'){}
 private status(message:string){latency('speech_status',this.session.participant.id,{message,connectionState:this.manager?.active?.connection.peer.connectionState});this.onStatus(message);}
 async start(){
  if(this.closed||this.manager)return;this.status('Starting live translation…');
  const options={create:(signal:AbortSignal)=>this.create(signal),activate:(next:Slot,previous?:Slot)=>{
   previous&&(previous.track.enabled=false);next.activated=true;next.track.enabled=!this.muted;this.boundary.reset();this.activity.reset();this.chunks=[];this.status('Live translation on');
  },retire:(slot:Slot)=>this.drain(slot),boundary:()=>!this.speaking||!this.manager?.active?.ready,
  enabled:true,rotateAfterMs:rotationDelay(import.meta.env.DEV,location.hostname,import.meta.env.DEV?sessionStorage.getItem('gti.test.rotationMs'):null),
  observe:(event:string,detail:Record<string,unknown>)=>latency('speech_session',this.session.participant.id,{event,...detail}),
  unavailable:(error:unknown)=>{if(!this.closed&&!this.blocked)this.status(`${error instanceof Error?error.message:'Speech interrupted.'} Reconnecting…`);}};
  this.manager=new RealtimeSessionManager(options);this.rotationOptions=options;
  if(import.meta.env.DEV&&['localhost','127.0.0.1'].includes(location.hostname))window.addEventListener('gti:test:rotate-speech',this.force);
  try{await this.startMeter();if(!this.closed)await this.manager.start();}catch(error){if(!this.closed)this.status((error as Error).message);}
 }
 private rotationOptions?:{enabled:boolean};
 private async create(signal:AbortSignal):Promise<Slot>{
  let slot:Slot|undefined;
  try{
   const access=await api<{value:string;model:string;rotationEnabled?:boolean}>(endpoint(this.session,'/speech-session'),{method:'POST',body:JSON.stringify({spokenLanguage:this.spokenLanguage,transport:'webrtc-v2'}),signal},this.session);
   if(signal.aborted||this.closed)throw new Error('Speech connection canceled.');this.model=access.model;if(this.rotationOptions)this.rotationOptions.enabled=access.rotationEnabled!==false;
   const id=crypto.randomUUID(),track=this.input.clone();track.enabled=false;
   const connection=new RealtimeConnection(track,event=>slot&&this.receive(slot,event),()=>{if(slot){slot.failed=true;this.recover(slot);this.manager?.disconnected(slot);}});
   let stopped=false;slot={id,connection,track,turns:new SpeechTurns(id),failed:false,activated:false,get ready(){return !stopped&&!this.failed&&connection.ready;},close(){if(stopped)return;stopped=true;track.stop();connection.close();}};
   const cancel=()=>slot?.close();signal.addEventListener('abort',cancel,{once:true});
   try{await connection.connect(access.value);await connection.configure(this.configuration(),signal);}finally{signal.removeEventListener('abort',cancel);}
   if(signal.aborted||this.closed||!slot.ready)throw new Error('Speech connection canceled.');
   // The replacement has received only silence. Configuration is acknowledged before activation.
   await connection.clearInput(signal);return slot;
  }catch(error){slot?.close();if(error instanceof ApiError&&[401,403,409].includes(error.status)){this.blocked=true;this.manager?.cancelRotation();this.status(error.message);}throw error;}
 }
 private configuration(){return {type:'transcription',audio:{input:{transcription:{model:this.model,delay:'minimal',...speechOptions(this.spokenLanguage)},turn_detection:null}}};}
 private receive(slot:Slot,event:RealtimeEvent){
  const id=typeof event.item_id==='string'?event.item_id:undefined;
  latency('speech_provider_event',this.session.participant.id,{type:event.type,sessionId:slot.id,code:(event.error as {code?:string})?.code});
  if(event.type==='error'){
   const error=event.error as {code?:string;message?:string};if(error?.code==='input_audio_buffer_commit_empty')return;
   slot.failed=true;if(slot===this.manager?.active){this.recover(slot);this.manager.disconnected(slot);}return;
  }
  if(!id||!slot.activated)return;
  if(event.type==='input_audio_buffer.committed'){slot.turns.item(id,true);return;}
  if(!event.type.startsWith('conversation.item.input_audio_transcription.'))return;
  const turn=slot.turns.item(id);if(turn.finalized)return;
  // Recognition can confirm quiet speech, but only alongside retained non-silent, varying audio.
  // Digital silence and steady microphone hiss must not create paid canonical transcription jobs.
  if(!this.closed&&!this.muted&&!this.speaking&&slot===this.manager?.active&&!turn.committed&&String(event.delta||event.transcript||'').trim()){
   const capturedAt=this.activity.evidence();if(capturedAt!==null){const now=Date.now();this.beginSpeech(slot,capturedAt,now,'recognition-and-audio');this.lastVoice=now;this.boundary.update(true,now,0);}
  }
  if(event.type.endsWith('.delta')){turn.timing.transcriptionPartialAt??=Date.now();turn.partial+=String(event.delta||'');if(stablePartial(turn.partial))turn.timing.transcriptionUsableAt??=Date.now();latency('transcription_partial',`${this.session.participant.id}:${turn.id}`,{...turn.timing});void this.onSpeech({id:turn.id,text:turn.partial,final:false,language:this.spokenLanguage,timing:turn.timing});}
  if(event.type.endsWith('.completed')){
   turn.partial=String(event.transcript||turn.partial);turn.timing.transcriptionCompletedAt=Date.now();
   // Provider-complete speech is useful now; canonical audio correction remains a separate job.
   // This is deliberately not final, so it cannot replace the persisted source transcript.
   if(turn.partial.trim()&&!turn.completion)void this.onSpeech({id:turn.id,text:turn.partial,final:false,utteranceComplete:true,language:this.spokenLanguage,timing:turn.timing});
   void this.complete(slot,turn);
  }
 }
 private async complete(slot:Slot,turn:AudioTurn){
  if(turn.completion)return turn.completion;
  turn.completion=(async()=>{const corrected=await turn.correction;turn.timing.transcriptionFinalAt=Date.now();latency('transcription_final',`${this.session.participant.id}:${turn.id}`,{...turn.timing});const text=(corrected?.text||turn.partial).trim();if(!text||!slot.turns.finish(turn))return;await this.onSpeech({id:turn.id,text,final:true,language:corrected?.language||this.spokenLanguage,timing:turn.timing});})();return turn.completion;
 }
 private async startMeter(){
  this.meterTrack=this.input.clone();const context=this.context=new AudioContext({sampleRate:24000});await context.resume();await context.audioWorklet.addModule('/pcm-capture.js');if(this.closed)return;
  const source=context.createMediaStreamSource(new MediaStream([this.meterTrack])),capture=new AudioWorkletNode(context,'gti-pcm-capture');
  capture.port.onmessage=event=>this.captureFrame(event.data as Float32Array,Date.now(),context.sampleRate);
  source.connect(capture);const silent=context.createGain();silent.gain.value=0;capture.connect(silent).connect(context.destination);
 }
 private beginSpeech(slot:Slot,capturedAt:number,detectedAt:number,reason:'energy'|'recognition-and-audio'){
  this.speaking=true;this.started=capturedAt;const turn=slot.turns.open(capturedAt),key=`${this.session.participant.id}:${turn.id}`;
  turn.timing.audioCapturedAt=Math.min(turn.timing.audioCapturedAt??capturedAt,capturedAt);turn.timing.audioReceivedAt=turn.timing.audioCapturedAt;
  latency('audio_captured',key,{audioCapturedAt:capturedAt,speechDetectedAt:detectedAt,detection:reason});
  if(sessionStorage.getItem('gti.measureLatency')==='1')void slot.connection.peer.getStats().then(stats=>{for(const stat of stats.values())if(stat.type==='outbound-rtp'&&stat.kind==='audio')latency('audio_sent',key,{audioCapturedAt:capturedAt,packetsSent:stat.packetsSent,bytesSent:stat.bytesSent,transport:'WebRTC',measurement:'RTP counter observation, not a provider receipt timestamp'});}).catch(()=>{});
 }
 private captureFrame(samples:Float32Array,now:number,rate:number){
  if(this.closed||this.muted||!samples.length)return;const slot=this.manager?.active;if(!slot?.ready)return;
  let energy=0;for(const value of samples)energy+=value*value;const {voiced}=this.activity.update(Math.sqrt(energy/samples.length),now,this.speaking);
  this.chunks.push(samples);if(!this.speaking&&this.chunks.length>60)this.chunks=this.chunks.slice(-60);
  if(voiced){if(!this.speaking)this.beginSpeech(slot,now,now,'energy');this.lastVoice=now;}
  if(this.boundary.update(voiced,now,samples.length/rate*1000)&&this.speaking)this.commit();
  if(!this.speaking){this.manager?.atBoundary();if(now-this.lastVoice>15000){slot.connection.send({type:'input_audio_buffer.clear'});this.lastVoice=now;}}
 }
 private commit(){const slot=this.manager?.active;if(!slot||!this.speaking)return;const chunks=this.chunks;this.chunks=[];const turn=slot.turns.commit(chunks.length?this.accurate(chunks,this.started):Promise.resolve(null));latency('audio_committed',`${this.session.participant.id}:${turn.id}`,{sessionId:slot.id,audioCapturedAt:this.started});if(slot.ready)slot.connection.send({type:'input_audio_buffer.commit'});this.speaking=false;this.boundary.reset();this.manager?.atBoundary();}
 private async accurate(chunks:Float32Array[],at:number):Promise<Recognition>{try{const body=new FormData();body.append('audio',new Blob([wavFromSamples(chunks,this.context?.sampleRate||24000)],{type:'audio/wav'}),'speech.wav');body.append('language',this.spokenLanguage);body.append('audioAt',String(at));const r=await fetch(`/api${endpoint(this.session,'/final-transcription')}`,{method:'POST',headers:{Authorization:`Bearer ${this.session.token}`},body,signal:AbortSignal.timeout(18000)});if(!r.ok)return null;return await r.json() as Exclude<Recognition,null>;}catch{return null;}}
 setLanguage(language:string){this.spokenLanguage=language;this.manager?.configure(slot=>slot.connection.send({type:'session.update',session:this.configuration()}));}
 setMuted(value:boolean){if(value){this.commit();this.activity.reset();this.chunks=[];}this.muted=value;const slot=this.manager?.active;if(slot)slot.track.enabled=!value;if(value)this.manager?.atBoundary();}
 private recover(slot:Slot){if(this.manager?.active===slot&&this.speaking)this.commit();for(const turn of slot.turns.pending)void this.complete(slot,turn).catch(error=>console.error('speech_recovery_error',error.message));}
 private async drain(slot:Slot){const start=Date.now();while(slot.turns.pending.length&&Date.now()-start<15000&&!slot.failed)await new Promise(resolve=>setTimeout(resolve,80));this.recover(slot);await Promise.allSettled([...slot.turns.turns].map(t=>t.completion).filter(Boolean));}
 stop(){if(this.stopTask)return this.stopTask;this.stopTask=(async()=>{this.manager?.cancelRotation();this.commit();this.closed=true;if(import.meta.env.DEV)window.removeEventListener('gti:test:rotate-speech',this.force);const active=this.manager?.active;if(active)active.track.enabled=false;this.meterTrack?.stop();const closing=this.context?.close().catch(()=>{});if(active)await this.drain(active);await closing;await this.manager?.close();})();return this.stopTask;}
}
