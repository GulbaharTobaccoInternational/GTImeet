import {readFileSync,readdirSync,statSync} from 'node:fs';import {env} from './env.mjs';
const keys=Object.keys(env).filter(k=>/^(OPENAI_API_KEY|LIVEKIT_API_KEY|LIVEKIT_API_SECRET|SUPABASE_SECRET_KEY|SUPABASE_ACCESS_TOKEN|CLOUDFLARE_API_TOKEN|MEETING_TOKEN_SECRET)$/.test(k));
const list=dir=>readdirSync(dir).flatMap(n=>{const p=dir+'/'+n;return statSync(p).isDirectory()?list(p):[p]});
let failed=false;for(const root of ['dist','src','server','shared','scripts','migrations']){let hits=0;for(const p of list(root)){const data=readFileSync(p);for(const k of keys)if(env[k]&&data.includes(Buffer.from(env[k])))hits++;}console.log(`${root}: ${hits===0?'PASS — no privileged values':'FAIL — privileged value found'}`);failed||=hits>0;}if(failed)process.exitCode=1;
