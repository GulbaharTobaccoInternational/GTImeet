import {readFileSync,writeFileSync,mkdirSync,copyFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {readEnv} from './env.mjs';
const root=process.cwd(),out=path.join(root,'.local/refinement-2026-11-29-secret-audit');mkdirSync(out,{recursive:true});
rmSync(path.join(out,'source'),{recursive:true,force:true});
const git=(args)=>{const p=spawnSync('git',args,{encoding:'utf8',maxBuffer:100*1024*1024});if(p.status!==0)throw Error('Git audit command failed');return p.stdout;};
const files=[...new Set(git(['ls-files','--cached','--others','--exclude-standard','-z']).split('\0').filter(Boolean))];
const config={...readEnv('.dev.vars'),...readEnv('.setup.env')};
const secrets=Object.entries(config).filter(([key,value])=>/KEY|SECRET|TOKEN|PASSWORD/.test(key)&&typeof value==='string'&&value.length>12);
const literalFindings=[];
const inspect=(content,location)=>{for(const [name,value]of secrets)if(content.includes(value))literalFindings.push({location,credentialName:name});};
for(const file of files){let bytes;try{bytes=readFileSync(path.join(root,file));}catch{continue;}inspect(bytes.toString('utf8'),'working-tree:'+file);const dest=path.join(out,'source',file);mkdirSync(path.dirname(dest),{recursive:true});copyFileSync(path.join(root,file),dest);}
const objects=git(['rev-list','--objects','--all','--reflog']).trim().split('\n').map(line=>line.split(' ')[0]);
const batch=spawnSync('git',['cat-file','--batch'],{input:objects.join('\n')+'\n',maxBuffer:256*1024*1024});if(batch.status!==0)throw Error('Historical object scan failed');
let offset=0,scannedObjects=0;while(offset<batch.stdout.length){const end=batch.stdout.indexOf(10,offset);if(end<0)break;const [oid,type,sizeText]=batch.stdout.subarray(offset,end).toString().split(' '),size=Number(sizeText);offset=end+1;if(!Number.isFinite(size))break;const bytes=batch.stdout.subarray(offset,offset+size);if(['blob','commit','tag'].includes(type)){inspect(bytes.toString('utf8'),type+':'+oid);scannedObjects++;}offset+=size+1;}
const scanner=path.join(root,'.local/tools/gitleaks/gitleaks');
const scans=[];for(const [kind,args]of [['source',['dir',path.join(out,'source')]],['history',['git',root,'--log-opts=--all --full-history --reflog']]]){
 const report=path.join(out,kind+'.json');const result=spawnSync(scanner,[...args,'--redact=100','--ignore-gitleaks-allow','--no-banner','--report-format','json','--report-path',report],{encoding:'utf8',timeout:120000});
 writeFileSync(path.join(out,kind+'.log'),result.stderr||'',{mode:0o600});
 let findings=[];try{findings=JSON.parse(readFileSync(report,'utf8'));}catch{}
 scans.push({kind,exitCode:result.status,findings:findings.map(f=>({rule:f.RuleID,file:f.File,line:f.StartLine,commit:f.Commit}))});
}
const summary={at:new Date().toISOString(),commit:git(['rev-parse','HEAD']).trim(),workingTreeFiles:files.length,scannedGitObjects:scannedObjects,knownCredentialTypesChecked:secrets.length,literalFindings,scans,passed:!literalFindings.length&&scans.every(s=>s.exitCode===0&&s.findings.length===0)};
writeFileSync(path.join(out,'summary.json'),JSON.stringify(summary,null,2),{mode:0o600});console.log(JSON.stringify(summary,null,2));if(!summary.passed)process.exitCode=1;
