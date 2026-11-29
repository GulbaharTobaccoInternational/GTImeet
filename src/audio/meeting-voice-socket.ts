import {endpoint} from '../lib/api';
import type {Session} from '../../shared/types';
import type {VoiceStreamServerEvent} from '../../shared/meeting-voice';

/** One persistent synthesis connection per enabled listener. No microphone audio enters it. */
export class MeetingVoiceSocket {
 private socket?:WebSocket;
 private opening?:Promise<void>;
 private closed=false;
 private current?:{id:string;push:(bytes:Uint8Array)=>void;resolve:()=>void;reject:(error:Error)=>void};
 constructor(private session:Session,private language:string,private signal:AbortSignal){signal.addEventListener('abort',()=>this.close(),{once:true});}
 prepare(){return this.connect();}
 private async connect(){
  if(this.closed||this.signal.aborted)throw new DOMException('Voice stopped','AbortError');
  if(this.opening)return this.opening;if(this.socket?.readyState===WebSocket.OPEN)return;
  this.opening=(async()=>{
   const r=await fetch(`/api${endpoint(this.session,'/voice-session')}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${this.session.token}`},body:JSON.stringify({target:this.language}),signal:AbortSignal.any([this.signal,AbortSignal.timeout(15000)])});
   const result=await r.json() as {ticket?:string;error?:string};if(!r.ok||!result.ticket)throw Error(result.error||'Translated voice could not connect.');
   if(this.closed||this.signal.aborted)throw new DOMException('Voice stopped','AbortError');
   const url=new URL('/api/meeting-voice-stream',location.origin);url.protocol=url.protocol==='https:'?'wss:':'ws:';url.searchParams.set('ticket',result.ticket);
   await new Promise<void>((resolve,reject)=>{
    const socket=new WebSocket(url);this.socket=socket;let ready=false;
    const timer=setTimeout(()=>{socket.close();reject(Error('Translated voice connection timed out.'));},15000);
    socket.onmessage=event=>{if(this.socket!==socket||this.closed)return;let data:VoiceStreamServerEvent;try{data=JSON.parse(event.data)}catch{return;}
     if(data.type==='ready'){ready=true;clearTimeout(timer);resolve();return;}
     const job=this.current;if(!job||!('id'in data)||data.id!==job.id)return;
     if(data.type==='audio'){const raw=atob(data.delta),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);job.push(bytes);}
     else if(data.type==='done'){this.current=undefined;job.resolve();}
     else if(data.type==='error'){this.current=undefined;job.reject(Error(data.message));}
    };
    socket.onerror=()=>{if(!ready){clearTimeout(timer);reject(Error('Translated voice could not connect.'));}};
    socket.onclose=()=>{clearTimeout(timer);if(!ready)reject(Error('Translated voice could not connect.'));if(this.socket!==socket)return;this.socket=undefined;const job=this.current;this.current=undefined;job?.reject(Error('Translated voice connection interrupted.'));};
   });
  })().finally(()=>{this.opening=undefined;});return this.opening;
 }
 async speak(text:string,id:string,onChunk:(bytes:Uint8Array)=>Promise<void>){
  await this.connect();if(this.closed||this.signal.aborted)throw new DOMException('Voice stopped','AbortError');
  let bytesQueued=0,chain=Promise.resolve();
  await new Promise<void>((resolve,reject)=>{let timer:ReturnType<typeof setTimeout>;const failure=(error:Error)=>{clearTimeout(timer);reject(error);};const progress=()=>{clearTimeout(timer);timer=setTimeout(()=>{failure(Error('Translated voice stopped responding. Follow captions or enable voice again.'));this.close();},12000);};progress();this.current={id,resolve:()=>{clearTimeout(timer);void chain.then(resolve,reject);},reject:failure,push:bytes=>{
   progress();
   bytesQueued+=bytes.length;if(bytesQueued>48000*15){this.close();reject(Error('Translated voice fell behind. Listen to the original audio or follow captions.'));return;}
   chain=chain.then(()=>onChunk(bytes)).finally(()=>{bytesQueued-=bytes.length;});void chain.catch(error=>{this.close();reject(error)});
  }};this.socket!.send(JSON.stringify({type:'speak',id,text,language:this.language}));});
 }
 close(){if(this.closed)return;this.closed=true;const job=this.current;this.current=undefined;job?.reject(new DOMException('Voice stopped','AbortError'));this.socket?.close(1000,'Voice stopped');this.socket=undefined;}
}
