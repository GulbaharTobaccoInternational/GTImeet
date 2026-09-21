import {microphoneAllowed} from './solo';
import {HTTPException} from 'hono/http-exception';
import {Buffer} from 'node:buffer';
import {db,ensure,verify,type Env} from './services';
import {speechOptions,speechFailure} from '../shared/speech';
import {languages,type SpeechTiming} from '../shared/types';
/** The Worker owns the upstream socket and records forwarded audio for diagnostics. */
export async function speechStream(request:Request,e:Env,ctx:Pick<ExecutionContext,'waitUntil'>){
 if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')throw new HTTPException(426,{message:'A speech streaming connection is required.'});
 const claim=await verify(e,new URL(request.url).searchParams.get('ticket')||'');
 if(claim.kind!=='speech-stream'||typeof claim.mid!=='string'||typeof claim.pid!=='string'||typeof claim.jti!=='string')throw new HTTPException(403,{message:'Speech access is not authorized.'});
 const d=db(e);const [meeting,member]=await Promise.all([d.from('meetings').select('*').eq('id',claim.mid).single(),d.from('participants').select('id').eq('id',claim.pid).eq('meeting_id',claim.mid).single()]);
 if(meeting.data?.status!=='active'||!member.data)throw new HTTPException(409,{message:'This meeting is no longer active.'});
 if(!microphoneAllowed(meeting.data,claim.pid))throw new HTTPException(403,{message:'Your microphone is paused during Solo Speaker.'});
 const opened=await d.from('speech_streams').insert({id:claim.jti,meeting_id:claim.mid,participant_id:claim.pid});
 if(opened.error?.code==='23505')throw new HTTPException(409,{message:'This speech ticket has already been used.'});ensure(opened.error?null:true,opened.error);
 let upstream:WebSocket;
 try{const response=await fetch('https://api.openai.com/v1/realtime?intent=transcription',{headers:{Upgrade:'websocket',Authorization:`Bearer ${e.OPENAI_API_KEY}`,...(e.OPENAI_PROJECT_ID?{'OpenAI-Project':e.OPENAI_PROJECT_ID}:{})}});
 if(response.status!==101||!response.webSocket){const body=await response.text();console.error('speech_upstream_error',JSON.stringify({status:response.status,requestId:response.headers.get('x-request-id'),body:body.slice(0,2000)}));throw new Error('The speech provider could not connect.');}upstream=response.webSocket;upstream.accept();
 }catch(error){await d.from('speech_streams').update({status:'closed',closed_at:new Date().toISOString()}).eq('id',claim.jti);throw new HTTPException(503,{message:error instanceof Error?error.message:'Speech could not connect.'});}
 const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();server.binaryType='arraybuffer';
 let bytes=0,closed=false,ready=false,lastSaved=Date.now();let queue=Promise.resolve();let currentTiming:SpeechTiming|undefined;const committedTimings:SpeechTiming[]=[];const itemTimings=new Map<string,SpeechTiming>();
 const send=(value:unknown)=>{if(server.readyState===WebSocket.OPEN)server.send(JSON.stringify(value));};
 const config=(language:string)=>({type:'session.update',session:{type:'transcription',audio:{input:{format:{type:'audio/pcm',rate:24000},transcription:{model:e.OPENAI_TRANSCRIPTION_MODEL,delay:'minimal',...speechOptions(language)},turn_detection:null}}}});
 const finish=(reason:string)=>{if(closed)return;closed=true;clearTimeout(timeout);try{upstream.close(1000,'Speech ended');}catch{}try{server.close(1000,reason.slice(0,100));}catch{}ctx.waitUntil(queue.catch(()=>{}).then(async()=>{const result=await d.from('speech_streams').update({audio_bytes:bytes,status:'closed',closed_at:new Date().toISOString()}).eq('id',claim.jti);if(result.error)console.error('speech_accounting_error',result.error.code);console.log('speech_stream_closed',JSON.stringify({streamId:claim.jti,audioSeconds:bytes/48000,reason}));}));};
 const timeout=setTimeout(()=>finish('Session duration reached. Reconnecting.'),55*60*1000);
 upstream.addEventListener('message',event=>{if(typeof event.data!=='string')return;try{const data=JSON.parse(event.data) as {type:string;item_id?:string;error?:{type?:string;code?:string;message?:string}};
 if(data.type==='session.created')upstream.send(JSON.stringify(config(String(claim.language||'auto'))));
 if(data.type==='session.updated'){ready=true;send({type:'gti.ready',model:e.OPENAI_TRANSCRIPTION_MODEL});console.log('speech_stream_ready',JSON.stringify({streamId:claim.jti,model:e.OPENAI_TRANSCRIPTION_MODEL}));}
 if(['input_audio_buffer.committed','conversation.item.input_audio_transcription.delta','conversation.item.input_audio_transcription.completed'].includes(data.type)){const id=data.item_id!;if(data.type==='input_audio_buffer.committed'){console.log('speech_committed',JSON.stringify({streamId:claim.jti,itemId:id,audioSeconds:bytes/48000}));const next=committedTimings.shift();if(next&&!itemTimings.has(id))itemTimings.set(id,next);}if(!itemTimings.has(id))itemTimings.set(id,committedTimings[0]||currentTiming||{});const timing=itemTimings.get(id)!;send({...data,gti:{...timing,transcriptionPartialAt:Date.now()}});if(data.type.endsWith('.completed'))itemTimings.delete(id);}
 if(data.type==='error'){console.error('speech_provider_error',JSON.stringify(data.error));if(data.error?.code==='input_audio_buffer_commit_empty')send(data);else{send({type:'gti.error',...speechFailure(data.error||{})});finish('Speech provider error');}}
 }catch(error){console.error('speech_event_error',error instanceof Error?error.message:'invalid event');}});
 upstream.addEventListener('close',()=>finish('Speech connection closed'));upstream.addEventListener('error',()=>finish('Speech connection interrupted'));
 server.addEventListener('message',event=>{queue=queue.then(async()=>{if(closed||!ready)return;if(event.data instanceof ArrayBuffer){if(currentTiming&&!currentTiming.audioReceivedAt)currentTiming.audioReceivedAt=Date.now();if(event.data.byteLength>32768||event.data.byteLength%2!==0){finish('Invalid microphone audio');return;}const next=bytes+event.data.byteLength;const audio=Buffer.from(event.data).toString('base64');upstream.send(JSON.stringify({type:'input_audio_buffer.append',audio}));bytes=next;if(Date.now()-lastSaved>5000){lastSaved=Date.now();ctx.waitUntil(Promise.resolve(d.from('speech_streams').update({audio_bytes:bytes,updated_at:new Date().toISOString()}).eq('id',claim.jti)));}return;}
 if(typeof event.data!=='string'||event.data.length>1000)return;const data=JSON.parse(event.data) as {type:string;language?:string;capturedAt?:number};if(data.type==='audio.start'&&Number.isFinite(data.capturedAt)){currentTiming={audioCapturedAt:data.capturedAt};}else if(data.type==='commit'){committedTimings.push(currentTiming||{});currentTiming=undefined;upstream.send(JSON.stringify({type:'input_audio_buffer.commit'}));}else if(data.type==='clear')upstream.send(JSON.stringify({type:'input_audio_buffer.clear'}));else if(data.type==='language'&&(data.language==='auto'||languages.some(l=>l.code===data.language)))upstream.send(JSON.stringify(config(data.language!)));
 }).catch(error=>{console.error('speech_forward_error',error instanceof Error?error.message:'unknown');send({type:'gti.error',message:'Speech audio could not be forwarded.',retryable:true});finish('Audio forwarding failed');});});
 server.addEventListener('close',()=>finish('Participant disconnected'));server.addEventListener('error',()=>finish('Participant connection error'));
 return new Response(null,{status:101,webSocket:client});
}
