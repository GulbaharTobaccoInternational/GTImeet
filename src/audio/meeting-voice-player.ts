import {latency} from '../translation/latency';
import type {SpeechTiming} from '../../shared/types';

/** Browser output only: never attach this destination to a published microphone track. */
export class MeetingVoicePlayer {
 readonly output:HTMLAudioElement;
 private context:AudioContext;
 private destination:MediaStreamAudioDestinationNode;
 private sources=new Set<AudioBufferSourceNode>();
 private nextAt=0;
 private odd?:number;
 private closed=false;
 private epoch=0;
 private audibleKeys=new Set<string>();
 constructor(){
  this.output=document.createElement('audio');this.output.dataset.meetingTranslatedVoice='true';this.output.setAttribute('aria-hidden','true');this.output.style.display='none';document.body.appendChild(this.output);
  this.context=new AudioContext({sampleRate:24000});this.destination=this.context.createMediaStreamDestination();this.output.srcObject=this.destination.stream;
 }
 async activate(){await this.context.resume();await this.output.play();}
 async write(chunk:Uint8Array,key:string,timing?:SpeechTiming){
  const epoch=this.epoch;
  // Apply playback backpressure instead of scheduling minutes of translated audio.
  while(!this.closed&&epoch===this.epoch&&this.nextAt-this.context.currentTime>1.5){if(this.context.state!=='running'||this.output.paused)throw Error('Audio playback was paused. Enable translated voice again.');await new Promise(resolve=>setTimeout(resolve,30));}
  if(this.closed||epoch!==this.epoch)return;
  let bytes=chunk;if(this.odd!==undefined){bytes=new Uint8Array(chunk.length+1);bytes[0]=this.odd;bytes.set(chunk,1);this.odd=undefined;}
  if(bytes.length%2){this.odd=bytes.at(-1);bytes=bytes.subarray(0,-1);}if(!bytes.length)return;
  const buffer=this.context.createBuffer(1,bytes.length/2,24000),samples=buffer.getChannelData(0),data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let i=0;i<samples.length;i++)samples[i]=data.getInt16(i*2,true)/32768;
  const source=this.context.createBufferSource();source.buffer=buffer;source.connect(this.destination);this.sources.add(source);source.onended=()=>{this.sources.delete(source);source.disconnect();};
  const at=Math.max(this.context.currentTime+.025,this.nextAt);source.start(at);this.nextAt=at+buffer.duration;
  latency('meeting_voice_audio_scheduled',key,{...timing,playAt:Date.now()+(at-this.context.currentTime)*1000,samples:samples.length,contextState:this.context.state,outputPaused:this.output.paused});
  if(!this.audibleKeys.has(key)&&samples.some(sample=>Math.abs(sample)>.0001)){this.audibleKeys.add(key);latency('meeting_voice_nonzero_scheduled',key,{...timing,playAt:Date.now()+(at-this.context.currentTime)*1000,contextState:this.context.state,outputPaused:this.output.paused,measurement:'scheduled nonzero PCM; physical audibility not verified'});}
 }
 async drain(signal:AbortSignal){while(!this.closed&&!signal.aborted&&this.sources.size){if(this.context.state!=='running'||this.output.paused)throw Error('Audio playback was paused. Enable translated voice again.');await new Promise(resolve=>setTimeout(resolve,25));}this.odd=undefined;}
 stop(){this.epoch++;for(const source of this.sources){try{source.stop()}catch{/* Already ended. */}source.disconnect();}this.sources.clear();this.audibleKeys.clear();this.nextAt=0;this.odd=undefined;}
 close(){if(this.closed)return;this.closed=true;this.stop();this.output.pause();this.output.srcObject=null;this.output.remove();void this.context.close().catch(()=>{});}
}
