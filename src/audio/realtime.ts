export type RealtimeEvent={type:string;[key:string]:unknown};
/** Credentials expire after initialization. Audio travels over WebRTC, never through the Worker. */
export class RealtimeConnection {
 readonly peer=new RTCPeerConnection();
 readonly events=this.peer.createDataChannel('oai-events');
 private abort=new AbortController();
 private closed=false;
 private listeners=new Set<(event:RealtimeEvent)=>void>();
 constructor(input:MediaStreamTrack,onEvent:(event:RealtimeEvent)=>void,onDisconnect:()=>void,onAudio?:(stream:MediaStream)=>void){
  this.peer.addTrack(input,new MediaStream([input]));
  this.events.onmessage=({data})=>{if(this.closed)return;let event:RealtimeEvent;try{event=JSON.parse(data)}catch{return;}for(const listener of this.listeners)listener(event);onEvent(event);};
  this.peer.ontrack=event=>onAudio?.(event.streams[0]||new MediaStream([event.track]));
  this.peer.onconnectionstatechange=()=>{if(!this.closed&&['failed','disconnected'].includes(this.peer.connectionState))onDisconnect();};
  this.events.onclose=()=>{if(!this.closed)onDisconnect();};
 }
 async connect(value:string,translation=false){
  const signal=AbortSignal.any([this.abort.signal,AbortSignal.timeout(20000)]);
  const offer=await this.peer.createOffer();if(this.closed)throw new Error('Connection canceled.');await this.peer.setLocalDescription(offer);
  const response=await fetch(`https://api.openai.com/v1/realtime/${translation?'translations/':''}calls`,{method:'POST',headers:{Authorization:`Bearer ${value}`,'Content-Type':'application/sdp'},body:offer.sdp,signal});
  if(!response.ok){const result=await response.json().catch(()=>null) as {error?:{code?:string;message?:string}}|null;console.error('realtime_connection_error',{status:response.status,code:result?.error?.code});throw new Error(result?.error?.message||`The speech connection could not start (${response.status}).`);}
  if(this.closed)throw new Error('Connection canceled.');await this.peer.setRemoteDescription({type:'answer',sdp:await response.text()});
  if(this.events.readyState==='open')return;
  await new Promise<void>((resolve,reject)=>{const finish=(error?:Error)=>{this.events.removeEventListener('open',open);signal.removeEventListener('abort',cancel);error?reject(error):resolve();};const open=()=>finish();const cancel=()=>finish(new Error('The speech connection timed out.'));this.events.addEventListener('open',open,{once:true});signal.addEventListener('abort',cancel,{once:true});if(signal.aborted)cancel();});
 }
 send(event:unknown){if(!this.closed&&this.events.readyState==='open')this.events.send(JSON.stringify(event));}
 configure(session:unknown,signal:AbortSignal){return this.acknowledge({type:'session.update',session},'session.updated',signal);}
 clearInput(signal:AbortSignal){return this.acknowledge({type:'input_audio_buffer.clear'},'input_audio_buffer.cleared',signal);}
 private acknowledge(message:unknown,expected:string,signal:AbortSignal){return new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>finish(new Error('Speech configuration timed out.')),10000);const cancel=()=>finish(new Error('Speech configuration canceled.'));const listener=(event:RealtimeEvent)=>{if(event.type===expected)finish();else if(event.type==='error')finish(new Error('Speech configuration was rejected.'));};const finish=(error?:Error)=>{clearTimeout(timeout);this.listeners.delete(listener);signal.removeEventListener('abort',cancel);error?reject(error):resolve();};this.listeners.add(listener);signal.addEventListener('abort',cancel,{once:true});if(signal.aborted||!this.ready)cancel();else this.send(message);});}
 get ready(){return !this.closed&&this.events.readyState==='open';}
 close(){if(this.closed)return;this.closed=true;this.abort.abort();this.events.close();this.peer.close();}
}
/** Browsers silently ignore unsupported optional capture constraints. */
export function voiceCapture():MediaTrackConstraints {
 const supported=navigator.mediaDevices.getSupportedConstraints() as MediaTrackSupportedConstraints&{voiceIsolation?:boolean};
 return {echoCancellation:true,noiseSuppression:true,autoGainControl:true,...(supported.voiceIsolation?{voiceIsolation:true}:{})};
}
