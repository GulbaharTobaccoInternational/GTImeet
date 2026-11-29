import type {Room} from 'livekit-client';
import {Track} from 'livekit-client';
import type {Session} from '../../shared/types';
import type {CompletedCaption} from '../translation/useCaptions';
import {voiceLanguageAvailable} from '../../shared/meeting-voice';
import {MeetingVoicePlayer} from './meeting-voice-player';
import {MeetingVoiceSocket} from './meeting-voice-socket';
import {VoiceLedger,synthesisChunks} from './meeting-voice-ledger';
import {translateVoiceClause} from './meeting-voice-translation';
import {latency} from '../translation/latency';

type Job={event:CompletedCaption;text:string;source?:string;queuedAt:number};
export class MeetingVoice {
 private player?:MeetingVoicePlayer;private socket?:MeetingVoiceSocket;private controller?:AbortController;
 private active=false;private ready=false;private connected=false;private generation=0;private language='en';private speakers:string[]|null=null;
 private ledger=new VoiceLedger();private live=new Map<string,number>();private queue:Job[]=[];private pumping=false;
 private volumes=new Map<string,number>();
 constructor(private session:Session,private room:Room,private status:(message:string)=>void){}
 /** Called synchronously from the explicit user gesture so browser audio is unlocked. */
 async enable(language:string){
  this.stop();if(!voiceLanguageAvailable(language))throw Error('Translated voice is not verified for this output language.');
  this.active=true;this.language=language;const generation=++this.generation;this.controller=new AbortController();this.player=new MeetingVoicePlayer();this.socket=new MeetingVoiceSocket(this.session,language,this.controller.signal);
  this.status('Connecting translated voice…');
  const player=this.player;
  const activated=player.activate().then(()=>{if(this.active&&this.player===player){this.ready=true;void this.pump();}});
  try{await Promise.all([activated,this.socket.prepare()]);if(generation!==this.generation)return;this.status('Listening for translated speech');void this.pump();}catch(error){if(generation===this.generation){this.stop();throw error;}}
 }
 private warm(){const generation=this.generation;void this.socket?.prepare().then(()=>{if(this.active&&this.connected&&generation===this.generation){this.status('Listening for translated speech');void this.pump();}}).catch(error=>{if(this.active&&generation===this.generation)this.status(error instanceof Error?error.message:'Translated voice could not reconnect.');});}
 setConnected(connected:boolean){if(this.connected===connected)return;this.connected=connected;if(!connected)this.reset('Voice paused while reconnecting');else if(this.active)this.warm();}
 setSpeakers(speakers:string[]|null){if(JSON.stringify(this.speakers)===JSON.stringify(speakers))return;this.speakers=speakers;this.reset('Listening for selected participants');if(this.active&&this.connected)this.warm();}
 observe(key:string,participantId:string){if(this.active&&this.connected&&participantId!==this.session.participant.id){this.live.set(key,Date.now());if(this.live.size>300)this.live.delete(this.live.keys().next().value!);}}
 receive(event:CompletedCaption){
  if(!this.active||!this.connected||event.participantId===this.session.participant.id||event.language!==this.language||this.speakers&&!this.speakers.includes(event.participantId))return;
  const family=(code?:string)=>code==='fa-AF'?'fa':code;if(event.sourceLanguage&&family(event.sourceLanguage)===family(event.language))return;
  const observed=this.live.get(event.key);if(!observed||Date.now()-observed>12000)return;
  const phrase=this.ledger.take(event);if(!phrase)return;
  if(phrase.revision)this.status('Spoken wording was updated — follow the corrected captions');
  if(!phrase.text&&!phrase.source)return;
  if(this.queue.length>=2){const skipped=this.queue.shift()!;latency('meeting_voice_skipped',skipped.event.key,{reason:'queue_length',queuedMs:Date.now()-skipped.queuedAt});this.status('Voice is catching up — earlier speech remains in captions');}
  this.queue.push({event,text:phrase.text,source:phrase.source,queuedAt:Date.now()});void this.pump();
 }
 private async pump(){
  if(this.pumping||!this.active||!this.ready||!this.connected)return;this.pumping=true;const generation=this.generation;
  try{while(this.active&&this.connected&&generation===this.generation&&this.queue.length){
   const job=this.queue.shift()!;if(Date.now()-job.queuedAt>5000){latency('meeting_voice_skipped',job.event.key,{reason:'queue_age',queuedMs:Date.now()-job.queuedAt});this.status('Voice skipped delayed speech — follow captions');continue;}
   const signal=this.controller!.signal,player=this.player!,socket=this.socket!;
   const translated=job.source?await translateVoiceClause(this.session,job.event,job.source,signal):job.text;
   if(signal.aborted||generation!==this.generation)break;
   this.status(`Hearing ${job.event.speaker}`);latency('meeting_voice_request',job.event.key,{...job.event.timing,language:this.language});
   let first=true;
   for(const text of synthesisChunks(translated)){
    if(signal.aborted||generation!==this.generation)break;
    await socket.speak(text,crypto.randomUUID(),async bytes=>{if(!this.active||signal.aborted||generation!==this.generation)return;if(first){first=false;this.duck();latency('meeting_voice_first_pcm',job.event.key,{...job.event.timing,language:this.language});}await player.write(bytes,job.event.key,job.event.timing);});
    await player.drain(signal);
   }
   if(generation===this.generation)this.restore();
  }}catch(error){if(this.active&&generation===this.generation){this.reset(error instanceof Error?error.message:'Translated voice was interrupted.');}}
  finally{if(generation===this.generation){this.pumping=false;this.restore();if(this.active&&!this.queue.length)this.status('Listening for translated speech');}}
 }
 private duck(){for(const p of this.room.remoteParticipants.values()){if(!p.getTrackPublication(Track.Source.Microphone)?.audioTrack)continue;if(!this.volumes.has(p.identity))this.volumes.set(p.identity,p.getVolume(Track.Source.Microphone)??1);p.setVolume(.18,Track.Source.Microphone);}}
 private restore(){for(const [id,volume]of this.volumes)this.room.remoteParticipants.get(id)?.setVolume(volume,Track.Source.Microphone);this.volumes.clear();}
 private reset(message:string){this.generation++;this.queue=[];this.pumping=false;this.controller?.abort();this.socket?.close();this.player?.stop();this.restore();this.ledger.clear();this.live.clear();if(this.active){this.controller=new AbortController();this.socket=new MeetingVoiceSocket(this.session,this.language,this.controller.signal);this.status(message);}}
 stop(){this.active=false;this.ready=false;this.reset('');this.player?.close();this.player=undefined;this.socket=undefined;this.controller=undefined;this.status('Translated voice off');}
}
