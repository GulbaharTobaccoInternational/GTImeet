import {translateInferred} from './inference';
import {joinedSpans} from '../shared/inference';
import {plainTranslation} from '../shared/translation';
import {HTTPException} from 'hono/http-exception';
import {db,ensure,openai,outputText,transcriptRows,type Env} from './services';
import {languages} from '../shared/types';
import {speakerRuns} from '../shared/turns';
import {translationInstructions,sourceLanguageLabel} from '../shared/translation';
export async function translateTurn(e:Env,mid:string,input:{firstId:string;lastId:string;target:string},signal?:AbortSignal){
 signal?.throwIfAborted();
 const language=languages.find(x=>x.code===input.target);if(!language)throw new HTTPException(400,{message:'Choose a supported language.'});
 const d=db(e),cached=await d.from('turn_translations').select('text').eq('meeting_id',mid).eq('first_id',input.firstId).eq('last_id',input.lastId).eq('language',input.target).maybeSingle();ensure(cached.error?null:true,cached.error);
 signal?.throwIfAborted();
 const {data}=await transcriptRows(e,mid);signal?.throwIfAborted();const run=speakerRuns(data,x=>`${x.participant_id}:${x.message_type||'spoken'}`).map(rows=>{const first=rows.findIndex(s=>s.id===input.firstId),last=rows.findIndex(s=>s.id===input.lastId);return first>=0&&last>=first?rows.slice(first,last+1):null}).find(Boolean);if(!run||run[0].message_type==='typed')throw new HTTPException(409,{message:'This speaker turn is still being saved.'});
 if(run.some(s=>s.inferred_spans?.length)){const pieces=run.map(s=>({text:s.display_original||s.original,spans:s.inferred_spans}));return translateInferred(e,pieces.map(p=>p.text).join('\n'),joinedSpans(pieces),input.target,[],signal);}
 if(cached.data)return {text:plainTranslation(cached.data.text)};
 const response=await openai(e,'responses',{model:e.OPENAI_TEXT_TRANSLATION_MODEL,instructions:translationInstructions(language.name,true)+' CURRENT contains the consecutive fragments of ONE speaker turn. Join broken fragments naturally and remove only overlapping transcription repetitions. Keep all distinct statements. Separate paragraphs at thought boundaries. Do not summarize.',input:JSON.stringify({SOURCE_LANGUAGE:[...new Set(run.map(s=>sourceLanguageLabel(s.language)))].join(", "),CONTEXT:[],CURRENT:run.map(s=>s.original).join('\n')}),store:false},signal);signal?.throwIfAborted();const text=plainTranslation(outputText(await response.json()));if(!text)throw new Error('Turn cleanup returned no text.');
 const saved=await d.from('turn_translations').upsert({meeting_id:mid,first_id:input.firstId,last_id:input.lastId,language:input.target,text});ensure(saved.error?null:true,saved.error);return {text};
}
