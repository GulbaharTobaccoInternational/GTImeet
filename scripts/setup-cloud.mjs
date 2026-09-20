import {readFileSync,readdirSync} from 'node:fs';
import {env as e,request} from './env.mjs';
const {status,data}=await request(`https://api.supabase.com/v1/projects/${e.SUPABASE_PROJECT_REF}/database/query`,{method:'POST',headers:{Authorization:`Bearer ${e.SUPABASE_ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({query:readdirSync('migrations').filter(f=>f.endsWith('.sql')).sort().map(f=>readFileSync(`migrations/${f}`,'utf8')).join('\n')})});
if(status>=300)throw new Error(`Migration failed: ${status} ${JSON.stringify(data)}`);
console.log('Database migration applied.');
for(const [name,mimes] of [['meeting-files',['application/pdf','image/png','image/jpeg','image/webp']],['meeting-snapshots',['image/png','image/jpeg']]]){
 const r=await request(`${e.SUPABASE_URL}/storage/v1/bucket`,{method:'POST',headers:{apikey:e.SUPABASE_SECRET_KEY,Authorization:`Bearer ${e.SUPABASE_SECRET_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({id:name,name,public:false,file_size_limit:20971520,allowed_mime_types:mimes})});
 if(r.status>=300 && !JSON.stringify(r.data).includes('already exists')) throw new Error(`Bucket setup failed: ${r.status} ${JSON.stringify(r.data)}`);
 console.log(`Private ${name} bucket ready.`);
}
