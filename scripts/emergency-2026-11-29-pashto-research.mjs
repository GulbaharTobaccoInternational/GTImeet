import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {env} from './env.mjs';

// Deliberately isolates text translation from recognition using identical native recordings.
// No meetings, persisted application data, prompt changes, or new audio generation.
const root='.local/emergency-2026-11-29';
mkdirSync(root,{recursive:true});
const references=JSON.parse(readFileSync(root+'/native-parallel-references.json','utf8'));
const recognized=JSON.parse(readFileSync('.local/refinement-2026-11-29/production-native-accuracy.json','utf8')).rows;
const source=readFileSync('shared/translation.ts','utf8');
const template=source.slice(source.indexOf('return `')+7,source.indexOf('`;}')+1);
const instructions=new Function('name','final','return '+template)('English',true);
const model='gpt-5.4-mini-2026-03-17';
const report={at:new Date().toISOString(),model,scope:'Five human-recorded FLEURS Pashto examples, paired exact corpus transcript versus the previously persisted fresh per-segment production ASR transcript. English parallel corpus references are human translations matched by sourceId. Text-only streamed provider measurements exclude ASR/audio/UI, not end-to-end timing. No native human review.',referenceSource:'https://huggingface.co/datasets/google/fleurs',referenceLicense:'CC-BY-4.0',instructions,rows:[]};
async function translate(sample,kind,input){
  const start=performance.now(),row={id:sample.id,sourceId:sample.sourceId,kind,input,englishReference:sample.englishReference};
  let output='',first=null,useful=null;
  try{
    const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${env.OPENAI_API_KEY}`,'OpenAI-Project':env.OPENAI_PROJECT_ID,'Content-Type':'application/json'},body:JSON.stringify({model,stream:true,store:false,reasoning:{effort:'none'},instructions,input:JSON.stringify({SOURCE_LANGUAGE:'Pashto',CONTEXT:[],CURRENT:input})}),signal:AbortSignal.timeout(20000)});
    row.status=response.status;
    if(!response.ok){const error=await response.json();throw Error(error.error?.message||'Provider rejected request');}
    const decoder=new TextDecoder();let buffer='';
    for await(const chunk of response.body){buffer+=decoder.decode(chunk,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines){if(!line.startsWith('data: ')||line==='data: [DONE]')continue;const event=JSON.parse(line.slice(6));if(event.response?.model)row.actualModel=event.response.model;if(event.type==='response.output_text.delta'){first??=performance.now()-start;output+=event.delta;if(output.trim().length>=12&&output.trim().split(/\s+/).length>=3)useful??=performance.now()-start;}if(event.type==='response.completed')row.usage=event.response?.usage;}}
    Object.assign(row,{output,firstDeltaMs:Math.round(first),firstThreeWordsMs:Math.round(useful),totalMs:Math.round(performance.now()-start)});
  }catch(error){row.error=String(error.message).replace(/sk-[\w-]+/g,'[REDACTED]');}
  return row;
}
for(const sample of references.filter(x=>x.code==='ps')){
  const asr=recognized.find(x=>x.id===sample.id);if(!asr||!sample.englishReference)throw Error('Missing paired reference');
  for(const [kind,input]of [['human_reference',sample.reference],['production_asr',asr.freshPersistedSource]]){
    const result=await translate(sample,kind,input);report.rows.push(result);
    writeFileSync(root+'/pashto-text-isolation.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify({id:result.id,kind:result.kind,firstThreeWordsMs:result.firstThreeWordsMs,totalMs:result.totalMs,output:result.output,error:result.error}));
  }
}
