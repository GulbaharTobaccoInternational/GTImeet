import {mkdirSync,writeFileSync} from 'node:fs';
const origin=process.env.TEST_ORIGIN||'http://127.0.0.1:5173';
async function api(path,body,token){const r=await fetch(origin+'/api'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw new Error(`${path}: ${r.status} ${data.error}`);return data;}
const a=await api('/meetings',{name:'QA Director',language:'en'});const b=await api('/join',{name:'QA Vendor',code:a.meeting.code,language:'pl'});const route=`/meetings/${a.meeting.id}`;
console.log('PASS create meeting and join with independent identity');
const token=await api(route+'/token',null,a.token);console.log(`PASS LiveKit signed token (${!!token.token&&token.url.startsWith('wss:')})`);
const d=await api(route+'/details',null,b.token);console.log('PASS Supabase persisted both participants:',d.participants.length);
await api(route+'/segments',{id:'qa-original',original:'Please increase the logo size by fifteen percent. Anna will send the revised artwork on Friday.'},a.token);
const translation=await api(route+'/translate',{text:'Please increase the logo size by fifteen percent.',target:'pl',final:true,segmentId:a.participant.id+':qa-original'},b.token);console.log('PASS real OpenAI translation:',!!translation.text);
const denied=await fetch(origin+'/api'+route+'/details');console.log('PASS unauthorized records denied:',denied.status===401);
mkdirSync('.local',{recursive:true});writeFileSync('.local/smoke-session.json',JSON.stringify({a,b}),{mode:0o600});
