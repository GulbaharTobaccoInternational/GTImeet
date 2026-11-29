import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import WebSocket from 'ws';
import {env} from './env.mjs';

// Provider-only comparison. Browser rendering and speech onset are measured by
// the separate isolated lab; these timings must never be reported as E2E.
const root='.local/emergency-2026-11-29';mkdirSync(root,{recursive:true});
const source=readFileSync('shared/translation.ts','utf8');
const template=source.slice(source.indexOf('return `')+7,source.indexOf('`;}')+1);
const instructions=new Function('name','final','return '+template)('English',false);
const manifest=JSON.parse(readFileSync('.local/refinement-2026-11-29/fixtures.json'));
const count=Math.min(20,Number(process.env.EMERGENCY_TEXT_COUNT||2));
const ids=process.env.EMERGENCY_TEXT_IDS?.split(',');
const samples=['ru','ps','ml'].flatMap(code=>manifest.samples.filter(x=>x.code===code&&(ids?ids.includes(x.id):x.index<count)).map(s=>({id:s.id,source:s.language,text:s.text,reference:s.reference})));
const variants=process.env.EMERGENCY_TEXT_VARIANTS?JSON.parse(process.env.EMERGENCY_TEXT_VARIANTS):['gpt-5.4-mini','gpt-5.4-nano','gpt-4.1-mini'].map(model=>({model}));
const transports=(process.env.EMERGENCY_TEXT_TRANSPORTS||'http,websocket').split(',');
const output=process.env.EMERGENCY_TEXT_OUTPUT||'text-transports';if(!/^[a-z0-9-]+$/.test(output))throw Error('Invalid output label');
const headers={Authorization:`Bearer ${env.OPENAI_API_KEY}`,'OpenAI-Project':env.OPENAI_PROJECT_ID};
const sockets=new Map();
const report={at:new Date().toISOString(),scope:'Provider-only HTTP versus persistent Responses WebSocket comparison. Identical written business inputs; no speech/audio/browser/physical-device claims. Transport order and model order alternate. Every failure retained.',rows:[],connections:[]};
const save=()=>writeFileSync(`${root}/${output}.json`,JSON.stringify(report,null,2)+'\n',{mode:0o600});
const body=({model,serviceTier},sample)=>({model,store:false,instructions,input:JSON.stringify({SOURCE_LANGUAGE:sample.source,CONTEXT:[],CURRENT:sample.text}),max_output_tokens:300,...(model.startsWith('gpt-5.')||model==='gpt-6-luna'?{reasoning:{effort:'none'}}:{}),...(serviceTier?{service_tier:serviceTier}:{})});
async function connection(model){
 if(sockets.has(model))return sockets.get(model);
 const start=performance.now();const socket=new WebSocket('wss://api.openai.com/v1/responses',{headers});
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{socket.terminate();reject(Error('Socket connection timeout'));},15000);socket.once('open',()=>{clearTimeout(timer);resolve();});socket.once('error',()=>{clearTimeout(timer);reject(Error('Socket connection failed'));});});
 sockets.set(model,socket);report.connections.push({model,setupMs:Math.round(performance.now()-start)});return socket;
}
async function run(variant,sample,transport){
 const {model,serviceTier}=variant;
 const row={model,requestedTier:serviceTier||'default',id:sample.id,source:sample.source,input:sample.text,reference:sample.reference,transport,deltas:[]};let started;
 const receive=e=>{const elapsed=Math.round(performance.now()-started);if(e.response?.model)row.actualModel=e.response.model;if(e.response?.service_tier)row.actualTier=e.response.service_tier;if(e.type==='response.output_text.delta'){row.firstDeltaMs??=elapsed;row.output=(row.output||'')+(e.delta||'');row.deltas.push({ms:elapsed,text:e.delta});if(row.output.trim().length>=12&&row.output.trim().split(/\s+/).length>=3)row.threeWordProxyMs??=elapsed;}if(e.type==='response.completed'){row.completed=true;row.totalMs=elapsed;row.usage=e.response?.usage;}if(['response.failed','response.incomplete','error'].includes(e.type))throw Error(e.error?.code||e.response?.error?.code||e.type);};
 try{
  if(transport==='websocket'){
   const socket=await connection(model);started=performance.now();
   await new Promise((resolve,reject)=>{const finish=error=>{clearTimeout(timer);socket.off('message',onMessage);socket.off('close',onClose);error?reject(error):resolve();};const onClose=()=>finish(Error('Socket closed during response'));const onMessage=bytes=>{try{const e=JSON.parse(bytes.toString());receive(e);if(e.type==='response.completed')finish();}catch(error){finish(error);}};const timer=setTimeout(()=>{socket.terminate();sockets.delete(model);finish(Error('Response timeout'));},20000);socket.on('message',onMessage);socket.once('close',onClose);socket.send(JSON.stringify({type:'response.create',...body(variant,sample)}));});
  }else{
   started=performance.now();const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({...body(variant,sample),stream:true}),signal:AbortSignal.timeout(20000)});
   if(!response.ok){const error=await response.json().catch(()=>({}));throw Error(`HTTP ${response.status} ${error.error?.code||''}`);}
   const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
   try{while(true){const next=await reader.read();if(next.done)break;buffer+=decoder.decode(next.value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines)if(line.startsWith('data: ')&&line.slice(6)!=='[DONE]')receive(JSON.parse(line.slice(6)));}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  }
  if(!row.completed)throw Error('Missing completion');
 }catch(error){row.error=error.message;}
 report.rows.push(row);save();console.log(JSON.stringify({id:row.id,model,transport,firstDeltaMs:row.firstDeltaMs,threeWordProxyMs:row.threeWordProxyMs,totalMs:row.totalMs,output:row.output,error:row.error}));
}
try{for(let i=0;i<samples.length;i++){const order=i%2?[...variants].reverse():variants;for(const variant of order)for(const transport of i%2?[...transports].reverse():transports)await run(variant,samples[i],transport);}}finally{for(const socket of sockets.values())socket.close();save();}
