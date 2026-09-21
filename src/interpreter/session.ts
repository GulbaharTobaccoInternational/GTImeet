import {SpeechBoundary} from '../audio/speech-boundary';
import {RealtimeConnection,voiceCapture,type RealtimeEvent} from '../audio/realtime';
import {plainTranslation} from '../../shared/translation';
export type InterpreterLine={id:string;text:string;at:number;language:string};
export class InterpreterSession {
 private controller=new AbortController();private capture?:MediaStream;private realtime?:RealtimeConnection;private context?:AudioContext;private destination?:MediaStreamAudioDestinationNode;private sources=new Set<AudioBufferSourceNode>();private nextAudioAt=0;private oddByte?:number;private token='';private pipeline='direct';private closed=false;private stopped=false;private chain:Promise<void>=Promise.resolve();private source=new Map<string,{text:string;consumed:number}>();private previous='';private line?:InterpreterLine;private lastTextAt=0;
 constructor(private target:string,private spokenLanguage:string,private output:HTMLAudioElement,private onLine:(line:InterpreterLine)=>void,private onStatus:(status:string)=>void,private onError:(message:string)=>void){}
 async start(){
  try{
   this.onStatus('Starting microphone…');this.context=new AudioContext({sampleRate:24000});this.destination=this.context.createMediaStreamDestination();this.output.srcObject=this.destination.stream;void this.output.play().catch(()=>{});await this.context.resume();this.capture=await navigator.mediaDevices.getUserMedia({audio:voiceCapture()});if(this.closed){this.capture.getTracks().forEach(t=>t.stop());return;}
   const response=await fetch('/api/interpreter/session',{method:'POST',headers:{'Content-Type':'application/json','X-GTI-Interpreter':'1'},body:JSON.stringify({target:this.target,source:this.spokenLanguage}),signal:AbortSignal.any([this.controller.signal,AbortSignal.timeout(20000)])});const access=await response.json() as {value:string;token:string;pipeline:string;error?:string};if(!response.ok)throw new Error(access.error||'Interpreter could not connect.');if(this.closed)return;
   this.token=access.token;this.pipeline=access.pipeline;
   if(this.pipeline==='transcribe')await this.output.play();
   this.realtime=new RealtimeConnection(this.capture.getAudioTracks()[0],event=>this.receive(event),()=>this.fail('The interpreter connection was interrupted. Start again to reconnect.'),stream=>{if(!this.closed){this.output.srcObject=stream;void this.output.play().catch(()=>this.onError('Tap Enable audio to hear the translation.'));}});
   await this.realtime.connect(access.value,this.pipeline==='direct');if(this.closed)return;if(this.pipeline==='transcribe')await this.detectSpeech();if(!this.closed)this.onStatus('Listening');
  }catch(error){if(!this.closed)this.fail(error instanceof Error?error.message:'The interpreter could not start.');}
 }
 private async detectSpeech(){
  const context=this.context!;await context.audioWorklet.addModule('/pcm-capture.js');if(this.closed)return;
  const microphone=context.createMediaStreamSource(this.capture!),meter=new AudioWorkletNode(context,'gti-pcm-capture');const boundary=new SpeechBoundary();let started=0,lastVoice=Date.now();
  meter.port.onmessage=event=>{if(this.closed||!this.realtime?.ready)return;const samples=event.data as Float32Array,now=Date.now();let energy=0;for(const sample of samples)energy+=sample*sample;
   const voiced=Math.sqrt(energy/samples.length)>.014;if(voiced){if(!started)started=now;lastVoice=now;}
   if(boundary.update(voiced,now,samples.length/context.sampleRate*1000)&&started){this.realtime.send({type:'input_audio_buffer.commit'});started=0;boundary.reset();}
   if(!started&&now-lastVoice>15000){this.realtime.send({type:'input_audio_buffer.clear'});lastVoice=now;}
  };
  const silent=context.createGain();silent.gain.value=0;microphone.connect(meter).connect(silent).connect(context.destination);
 }
 private receive(event:RealtimeEvent){
  if(this.closed)return;
  if(event.type==='error'){this.fail((event.error as {message?:string})?.message||'Interpreter encountered a speech service error.');return;}
  if(this.pipeline==='direct'&&event.type==='session.output_transcript.delta'){
   const now=Date.now();if(!this.line||now-this.lastTextAt>2500||this.line.text.length>420&&/[.!?。؟।]\s*$/.test(this.line.text))this.line={id:crypto.randomUUID(),text:'',at:now,language:this.target};
   this.lastTextAt=now;this.line={...this.line,text:this.line.text+String(event.delta||'')};this.onLine({...this.line,text:plainTranslation(this.line.text)});return;
  }
  const id=String(event.item_id||'');if(!id)return;
  if(event.type==='conversation.item.input_audio_transcription.delta'||event.type==='conversation.item.input_audio_transcription.completed'){
   const row=this.source.get(id)||{text:'',consumed:0};row.text=event.type.endsWith('.completed')?String(event.transcript||row.text):row.text+String(event.delta||'');this.source.set(id,row);
   const remaining=row.text.slice(row.consumed);let end=event.type.endsWith('.completed')?remaining.length:0;
   if(!end){const boundaries=[...remaining.matchAll(/[.!?。؟।]\s+/g)];const last=boundaries.at(-1);if(last&&last.index!>14)end=last.index!+last[0].length;else if(remaining.length>60){const space=remaining.lastIndexOf(' ');end=space>35?space:remaining.length>90?remaining.length:0;}}
   if(end){const phrase=remaining.slice(0,end).trim();row.consumed+=end;if(phrase)this.enqueue(phrase);}
   if(event.type.endsWith('.completed'))this.source.delete(id);
  }
 }
 private enqueue(phrase:string){const context=this.previous;this.previous=(this.previous+' '+phrase).slice(-1500);this.chain=this.chain.then(()=>this.translateAndSpeak(phrase,context)).catch(error=>{if(!this.closed)this.fail(error instanceof Error?error.message:'The translation was interrupted.');});}
 private async request(route:string,body:unknown){for(let attempt=0;;attempt++){try{const response=await fetch('/api/interpreter/'+route,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.token}`},body:JSON.stringify(body),signal:AbortSignal.any([this.controller.signal,AbortSignal.timeout(20000)])});if(!response.ok){const data=await response.json().catch(()=>({})) as {error?:string};if(attempt===0&&response.status>=500&&!this.closed)continue;throw new Error(data.error||'The interpreter service is temporarily unavailable.');}return response;}catch(error){if(attempt===0&&!this.closed&&(error instanceof DOMException||error instanceof TypeError))continue;throw error;}}}
 private async translateAndSpeak(phrase:string,context:string){
  if(this.closed)return;const line:InterpreterLine={id:crypto.randomUUID(),text:'',at:Date.now(),language:this.target};const response=await this.request('translate',{text:phrase,context});const reader=response.body!.getReader(),decoder=new TextDecoder();let buffer='',raw='',completed=false;
  try{while(!this.closed){const c=await reader.read();if(c.done)break;buffer+=decoder.decode(c.value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const row of lines){if(!row.startsWith('data: ')||row.slice(6)==='[DONE]')continue;const event=JSON.parse(row.slice(6));if(event.type==='response.output_text.delta'){raw+=event.delta||'';line.text=plainTranslation(raw);this.onLine({...line});}if(event.type==='response.completed')completed=true;if(['response.failed','response.incomplete','error'].includes(event.type))throw new Error('This speech fragment could not be fully translated.');}}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  if(this.closed)return;if(!completed||!line.text)throw new Error('The interpreter returned an incomplete translation.');
  const speech=await this.request('speech',{text:line.text});const audio=speech.body!.getReader();try{while(!this.closed){const c=await audio.read();if(c.done)break;this.play(c.value);}}finally{await audio.cancel().catch(()=>{});audio.releaseLock();}
 }
 private play(chunk:Uint8Array){
  const context=this.context;if(this.closed||!context||!this.destination)return;
  let bytes=chunk;if(this.oddByte!==undefined){bytes=new Uint8Array(chunk.length+1);bytes[0]=this.oddByte;bytes.set(chunk,1);this.oddByte=undefined;}
  if(bytes.length%2){this.oddByte=bytes.at(-1);bytes=bytes.subarray(0,-1);}if(!bytes.length)return;
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),buffer=context.createBuffer(1,bytes.length/2,24000),samples=buffer.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=data.getInt16(i*2,true)/32768;
  const source=context.createBufferSource();source.buffer=buffer;source.connect(this.destination);source.onended=()=>{this.sources.delete(source);source.disconnect();};this.sources.add(source);const at=Math.max(context.currentTime+.04,this.nextAudioAt);source.start(at);this.nextAudioAt=at+buffer.duration;
 }
 private fail(message:string){if(this.closed)return;this.stop();this.onError(message);}
 stop(){if(this.stopped)return;this.stopped=true;this.closed=true;this.controller.abort();this.capture?.getTracks().forEach(t=>t.stop());this.realtime?.close();for(const source of this.sources){try{source.stop()}catch{/* Already ended. */}}this.sources.clear();void this.context?.close().catch(()=>{});this.output.pause();this.output.srcObject=null;this.source.clear();this.onStatus('Stopped');}
}
