import {env as e,readEnv,request} from './env.mjs';
import {writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const account=e.CLOUDFLARE_ACCOUNT_ID;
const endpoint=`https://api.cloudflare.com/client/v4/accounts/${account}/workers/subdomain`;
let r=await request(endpoint,{headers:{Authorization:`Bearer ${e.CLOUDFLARE_API_TOKEN}`}});
if(!r.data.result?.subdomain){r=await request(endpoint,{method:'PUT',headers:{Authorization:`Bearer ${e.CLOUDFLARE_API_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({subdomain:`gti-${account.slice(0,8)}`})});}
if(!r.data.success||!r.data.result?.subdomain)throw new Error(`Cloudflare subdomain setup failed: HTTP ${r.status}`);
const url=`https://gti-meet.${r.data.result.subdomain}.workers.dev`;
const runtime=readEnv('.dev.vars');delete runtime.AI_TOTAL_BUDGET_USD;runtime.APP_URL=url;runtime.ALLOWED_ORIGINS=url;
writeFileSync('.local/deployment-secrets.json',JSON.stringify(runtime),{mode:0o600});
const deploy=spawnSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','deploy','--secrets-file','.local/deployment-secrets.json'],{stdio:'inherit',env:{...process.env,CLOUDFLARE_ACCOUNT_ID:account,CLOUDFLARE_API_TOKEN:e.CLOUDFLARE_API_TOKEN},timeout:180000});
if(deploy.status!==0)process.exit(deploy.status||1);
writeFileSync('.local/deployment.json',JSON.stringify({url,deployedAt:new Date().toISOString()},null,2));console.log(`DEPLOYED_URL=${url}`);
