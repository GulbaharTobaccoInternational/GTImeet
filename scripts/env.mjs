import { readFileSync } from 'node:fs';
export function readEnv(path) { try { return Object.fromEntries(readFileSync(path, 'utf8').split('\n').filter(x=>x && !x.startsWith('#')).map(line=>{const i=line.indexOf('=');let v=line.slice(i+1);try{v=JSON.parse(v)}catch{}return [line.slice(0,i),v]})); }catch{return {}} }
export const env={...readEnv('.dev.vars'),...readEnv('.setup.env'),...process.env};
export async function request(url, init={}){const r=await fetch(url,{...init,signal:AbortSignal.timeout(20000)});const data=await r.json().catch(()=>({}));return {status:r.status,data};}
