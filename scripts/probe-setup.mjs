import {env as e,request} from './env.mjs';
const checks=[
 ['Supabase SQL',()=>request(`https://api.supabase.com/v1/projects/${e.SUPABASE_PROJECT_REF}/database/query`,{method:'POST',headers:{Authorization:`Bearer ${e.SUPABASE_ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({query:'select current_database() as database, current_user as role;'})})],
 ['Realtime transcription',()=>request('https://api.openai.com/v1/realtime/client_secrets',{method:'POST',headers:{Authorization:`Bearer ${e.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({expires_after:{anchor:'created_at',seconds:60},session:{type:'transcription',audio:{input:{transcription:{model:'gpt-live-transcribe',delay:'low'},turn_detection:null}}}})})]
];
await Promise.all(checks.map(async([service,fn])=>{try{const {status,data}=await fn();console.log(JSON.stringify({service,status,success:status<300,error:data.error?{code:data.error.code,message:data.error.message}:data.message}));}catch(err){console.log({service,error:err.name})}}));
