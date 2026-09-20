import { env as e, request } from './env.mjs';
const checks=[
 ['OpenAI',async()=>{const {status,data}=await request('https://api.openai.com/v1/models',{headers:{Authorization:`Bearer ${e.OPENAI_API_KEY}`}});return {status,models:data.data?.map(x=>x.id).filter(x=>/transcrib|translat|realtime|gpt-4.1-mini|gpt-5-mini/.test(x)),error:data.error?.code}}],
 ['Supabase management',async()=>{const {status,data}=await request('https://api.supabase.com/v1/projects',{headers:{Authorization:`Bearer ${e.SUPABASE_ACCESS_TOKEN}`}});return {status,projects:Array.isArray(data)?data.map(x=>({id:x.id,name:x.name,status:x.status})):undefined,error:data.message}}],
 ['Supabase database',async()=>{const {status,data}=await request(`${e.SUPABASE_URL}/rest/v1/`,{headers:{apikey:e.SUPABASE_SECRET_KEY}});return {status,error:data.message}}],
 ['Cloudflare',async()=>{const {status,data}=await request('https://api.cloudflare.com/client/v4/accounts',{headers:{Authorization:`Bearer ${e.CLOUDFLARE_API_TOKEN}`}});return {status,success:data.success,accounts:data.result?.map(x=>({id:x.id,name:x.name})),errors:data.errors?.map(x=>({code:x.code,message:x.message}))}}]
];
await Promise.all(checks.map(async([name,fn])=>{try{console.log(JSON.stringify({service:name,...await fn()}))}catch(err){console.log(JSON.stringify({service:name,error:err.cause?.code||err.name}))}}));
