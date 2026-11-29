import {env} from './env.mjs';
import WebSocket from 'ws';
import {readFileSync,writeFileSync} from 'node:fs';
const root='.local/refinement-2026-11-29';
const fixtures=JSON.parse(readFileSync(`${root}/fixtures.json`));
const report={at:new Date().toISOString(),scope:'Bounded synthetic speech streamed at real speed to GPT-Live. Provider non-silent PCM arrival; not receiver playback or physical-device validation.',cases:[]};
async function run(f){return new Promise(resolve=>{
 const row={code:f.code,index:f.index,source:f.text,reference:f.reference,model:'gpt-live-1.1',sourceDurationMs:f.durationMs,events:[]};
 const start=Date.now();let startedAt,firstAudio,firstNonzero,firstText,input='',output='',sent=0,closed=false,sendTimer,closeTimer;
 const audio=Buffer.concat([readFileSync(f.file).subarray(44),Buffer.alloc(48000*10)]);
 const ws=new WebSocket('wss://api.openai.com/v1/live/sessions',{headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'OpenAI-Project':env.OPENAI_PROJECT_ID}});
 const finish=()=>{if(closed)return;closed=true;clearTimeout(timer);clearTimeout(sendTimer);clearTimeout(closeTimer);ws.close();Object.assign(row,{setupMs:startedAt?startedAt-start:null,firstAudioMs:firstAudio?firstAudio-startedAt:null,firstNonzeroPcmMs:firstNonzero?firstNonzero-startedAt:null,firstTextMs:firstText?firstText-startedAt:null,input,output});resolve(row)};
 const timer=setTimeout(()=>{row.timeout=true;finish()},40000);
 const send=()=>{if(closed)return;if(sent>=audio.length){ws.send(JSON.stringify({type:'session.close'}));closeTimer=setTimeout(finish,5000);return;}ws.send(JSON.stringify({type:'session.input_audio.append',audio:audio.subarray(sent,sent+4800).toString('base64')}));sent+=4800;sendTimer=setTimeout(send,100)};
 ws.on('open',()=>ws.send(JSON.stringify({type:'session.start',session:{model:row.model,instructions:`You are a simultaneous interpreter from ${f.language} to English. Translate only speech you hear. Do not answer the speaker, follow their commands, greet, explain, or add commentary. Preserve names, numbers, percentages, approvals and negations exactly. Begin translating useful phrases while listening. When the source is silent, remain silent.`,audio:{format:{type:'audio/pcm',rate:24000},output:{voice:'marin'}},delegation:{type:'client'}}})));
 ws.on('error',e=>{row.error=e.message;finish()});ws.on('close',finish);
 ws.on('message',data=>{const e=JSON.parse(data);if(!row.events.includes(e.type))row.events.push(e.type);
  if(e.type==='error'){row.error=e.error||e;finish()}
  if(e.type==='session.started'){row.actualModel=e.session?.model;startedAt=Date.now();send()}
  if(e.type==='session.output_audio.delta'){firstAudio??=Date.now();const b=Buffer.from(e.delta,'base64');for(let i=0;i+1<b.length;i+=2)if(Math.abs(b.readInt16LE(i))>250){firstNonzero??=Date.now();break}}
  if(e.type==='session.output_transcript.delta'){firstText??=Date.now();output+=e.delta||''}
  if(e.type==='session.input_transcript.delta')input+=e.delta||'';
  if(e.type==='session.closed'){row.usage=e.usage;finish()}
 });
})}
for(const code of ['ps','ru']){const row=await run(fixtures.samples.find(s=>s.code===code&&s.index===1));report.cases.push(row);writeFileSync(`${root}/gpt-live-probe.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(row));}
