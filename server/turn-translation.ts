import {HTTPException} from 'hono/http-exception';
import {db,ensure,openai,outputText,transcriptRows,type Env} from './services';
import {languages} from '../shared/types';
import {speakerRuns} from '../shared/turns';
import {translationInstructions} from '../shared/translation';
export async function translateTurn(e:Env,mid:string,input:{firstId:string;lastId:string;target:string}){
 const language=languages.find(x=>x.code===input.target);if(!language)throw new HTTPException(400,{message:'Choose a supported language.'});
 const d=db(e),cached=await d.from('turn_translations').select('text').eq('meeting_id',mid).eq('first_id',input.firstId).eq('last_id',input.lastId).eq('language',input.target).maybeSingle();ensure(cached.error?null:true,cached.error);if(cached.data)return cached.data;
 const {data}=await transcriptRows(e,mid);const run=speakerRuns(data,x=>`${x.participant_id}:${x.message_type||'spoken'}`).find(rows=>rows[0].id===input.firstId&&rows.at(-1)!.id===input.lastId);if(!run||run[0].message_type==='typed')throw new HTTPException(409,{message:'This speaker turn is still being saved.'});
 const response=await openai(e,'responses',{model:e.OPENAI_TEXT_TRANSLATION_MODEL,instructions:translationInstructions(language.name,true)+' CURRENT contains the consecutive fragments of ONE speaker turn. Join broken fragments naturally and remove only overlapping transcription repetitions. Keep all distinct statements. Separate paragraphs at thought boundaries. Do not summarize.',input:JSON.stringify({CONTEXT:[],CURRENT:run.map(s=>s.original).join('\n')}),store:false});const text=outputText(await response.json()).trim();if(!text)throw new Error('Turn cleanup returned no text.');
 const saved=await d.from('turn_translations').upsert({meeting_id:mid,first_id:input.firstId,last_id:input.lastId,language:input.target,text});ensure(saved.error?null:true,saved.error);return {text};
}
