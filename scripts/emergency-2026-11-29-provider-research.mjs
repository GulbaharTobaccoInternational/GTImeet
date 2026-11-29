import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import WebSocket from 'ws';
import {env} from './env.mjs';

// Explicit-key, bounded alternative-provider probe. Never modifies application data.
// Default: one existing native PS, one native RU and one synthetic ML recording.
// Script intentionally refuses to run without the provider credential.
const root='.local/emergency-2026-11-29';
mkdirSync(root,{recursive:true});
const provider=process.env.RESEARCH_PROVIDER||'deepgram';
if(provider!=='deepgram')throw Error('This adapter currently supports only Deepgram Nova-3.');
if(!env.DEEPGRAM_API_KEY)throw Error('Missing DEEPGRAM_API_KEY; no API requests made.');
const count=Math.max(1,Math.min(5,Number(process.env.RESEARCH_SAMPLE_COUNT||1)));
const native=JSON.parse(readFileSync('.local/refinement-2026-11-29/native-fixtures.json')).samples;
const synthetic=JSON.parse(readFileSync('.local/refinement-2026-11-29/fixtures.json')).samples;
const samples=[...native.filter(x=>x.index<count),...synthetic.filter(x=>x.code==='ml'&&x.index<count)];
const report={at:new Date().toISOString(),provider,model:'nova-3',scope:'Direct provider real-time-paced PCM, not application/LiveKit/UI latency. Native public PS/RU read speech plus synthetic ML; no physical microphones or native output review. Every attempted input retained; no phrase hints.',requestedSampleCount:count,cases:[]};
const save=()=>writeFileSync(root+'/deepgram-research.json',JSON.stringify(report,null,2));
function pcmFromWav(buffer){let offset=12;while(offset+8<=buffer.length){const kind=buffer.subarray(offset,offset+4).toString(),length=buffer.readUInt32LE(offset+4);if(kind==='data')return buffer.subarray(offset+8,offset+8+length);offset+=8+length+(length%2);}throw Error('Missing WAV data chunk');}
function onset(pcm){for(let i=0;i+480<=pcm.length;i+=480){let sum=0;for(let j=i;j<i+480;j+=2)sum+=(pcm.readInt16LE(j)/32768)**2;if(Math.sqrt(sum/240)>.001)return i/48;}return null;}
const clean=message=>String(message).replace(/(?:Token|Bearer)\s+\S+/g,'[REDACTED]').replace(/sk-[\w-]+/g,'[REDACTED]');
for(const sample of samples){
  const pcm=pcmFromWav(readFileSync(sample.file)),speechOnsetMs=onset(pcm),row={id:sample.id,code:sample.code,sourceType:sample.sourceType||'synthetic',reference:sample.reference,sourceText:sample.text,durationMs:pcm.length/48,speechOnsetMs,events:[],errors:[]};
  report.cases.push(row);save();let socket,audioStartedAt=null,finalPieces=[],closed=false;
  const options={model:'nova-3',language:sample.code==='ps'?'ps-AF':sample.code,encoding:'linear16',sample_rate:'24000',channels:'1',interim_results:'true',punctuate:'true',endpointing:'200',vad_events:'true'};
  row.configuration=options;
  try{
    const setupStart=performance.now();
    socket=new WebSocket('wss://api.deepgram.com/v1/listen?'+new URLSearchParams(options),{headers:{Authorization:`Token ${env.DEEPGRAM_API_KEY}`},handshakeTimeout:10000});
    socket.on('message',bytes=>{const event=JSON.parse(bytes.toString());const t=audioStartedAt===null?null:Math.round(performance.now()-audioStartedAt);row.events.push({t,event});if(event.type==='Results'){const transcript=event.channel?.alternatives?.[0]?.transcript||'';if(transcript.trim().length>=12&&transcript.trim().split(/\s+/).length>=3&&row.firstThreeWordsMs===undefined)row.firstThreeWordsMs=t-speechOnsetMs;if(event.is_final&&transcript)finalPieces.push(transcript);}if(event.type==='Error')row.errors.push(clean(event.description||event.message));});
    socket.on('error',error=>row.errors.push(clean(error.message)));
    socket.on('close',(code,reason)=>{closed=true;row.close={code,reason:clean(reason.toString())};});
    await new Promise((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
    row.setupMs=Math.round(performance.now()-setupStart);audioStartedAt=performance.now();
    for(let offset=0;offset<pcm.length;offset+=4800){if(closed)throw Error('Provider closed before audio completed');socket.send(pcm.subarray(offset,Math.min(offset+4800,pcm.length)));row.sentPcmBytes=(row.sentPcmBytes||0)+Math.min(4800,pcm.length-offset);const until=(offset+4800)/48-(performance.now()-audioStartedAt);if(until>0)await sleep(until);}
    for(let i=0;i<15;i++){socket.send(Buffer.alloc(4800));await sleep(100);}
    socket.send(JSON.stringify({type:'Finalize'}));await sleep(2500);
    socket.send(JSON.stringify({type:'CloseStream'}));await sleep(500);
    row.finalText=finalPieces.join(' ').trim();row.elapsedMs=Math.round(performance.now()-audioStartedAt);
  }catch(error){row.errors.push(clean(error.message));}finally{if(socket&&socket.readyState!==WebSocket.CLOSED){socket.close();await sleep(200);if(socket.readyState!==WebSocket.CLOSED)socket.terminate();}}
  row.finalText??=finalPieces.join(' ').trim();save();console.log(JSON.stringify({id:row.id,firstThreeWordsMs:row.firstThreeWordsMs,finalText:row.finalText,errors:row.errors}));
}
