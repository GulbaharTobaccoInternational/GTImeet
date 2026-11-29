import http from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {env} from './env.mjs';

const port=Number(process.env.DIRECT_PORT||8793);
const ids=['ru-00','ru-01','ml-00','ml-01','ru-native-02'];
const all=['fixtures.json','native-fixtures.json'].flatMap(name=>JSON.parse(readFileSync('.local/refinement-2026-11-29/'+name)).samples);
const parallel=JSON.parse(readFileSync('.local/emergency-2026-11-29/native-parallel-references.json'));
const fixtures=ids.map(id=>{const f=all.find(x=>x.id===id);return {...f,englishReference:parallel.find(x=>x.id===id)?.englishReference||f.reference,sha256:createHash('sha256').update(readFileSync(f.file)).digest('hex')};});
let sessions=0;
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
const server=http.createServer(async(req,res)=>{try{
  if(req.headers.host!==`127.0.0.1:${port}`)return json(res,403,{error:'Local host only'});
  if(req.headers.origin&&req.headers.origin!==`http://127.0.0.1:${port}`)return json(res,403,{error:'Same origin required'});
  const path=new URL(req.url,`http://127.0.0.1:${port}`).pathname;
  if(path==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});return res.end(readFileSync('scripts/emergency-direct.html'));}
  if(path==='/client.js'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});return res.end(readFileSync('scripts/emergency-direct-client.js'));}
  if(path==='/pcm-capture.js'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(readFileSync('public/pcm-capture.js'));}
  if(path==='/fixtures'&&req.method==='GET')return json(res,200,fixtures.map(({file,...f})=>f));
  if(path.startsWith('/audio/')&&req.method==='GET'){const f=fixtures.find(x=>x.id===path.slice(7));if(!f)return json(res,404,{error:'Unknown fixture'});res.writeHead(200,{'Content-Type':'audio/wav'});return res.end(readFileSync(f.file));}
  if(path==='/session'&&req.method==='POST'){
    if(++sessions>8)return json(res,429,{error:'Bounded probe session limit reached'});
    const response=await fetch('https://api.openai.com/v1/realtime/translations/client_secrets',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'OpenAI-Project':env.OPENAI_PROJECT_ID,'Content-Type':'application/json','OpenAI-Safety-Identifier':'gti-isolated-architecture-probe'},body:JSON.stringify({session:{model:'gpt-realtime-translate',audio:{output:{language:'en'}}}}),signal:AbortSignal.timeout(20000)});
    const data=await response.json();return json(res,response.status,data);
  }
  json(res,404,{error:'Not found'});
 }catch(error){json(res,500,{error:String(error.message).replace(/sk-[\w-]+/g,'[redacted]')});}});
server.listen(port,'127.0.0.1',()=>console.log(`Direct translation lab listening at http://127.0.0.1:${port}; five cached fixtures; no application or storage routes.`));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>server.close(()=>process.exit()));
