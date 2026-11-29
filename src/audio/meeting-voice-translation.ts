import type {Session} from '../../shared/types';
import type {CompletedCaption} from '../translation/useCaptions';
import {endpoint} from '../lib/api';
import {latency} from '../translation/latency';

/** Used only when a revisable caption cannot safely provide the next unspoken clause. */
export async function translateVoiceClause(session:Session,event:CompletedCaption,source:string,signal:AbortSignal){
 latency('meeting_voice_clause_translation',event.key,{...event.timing,language:event.language});
 const response=await fetch(`/api${endpoint(session,'/translate/live')}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.token}`},body:JSON.stringify({text:source,target:event.language,sourceLanguage:event.sourceLanguage,final:false,segmentId:event.key+':voice',context:[]}),signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])});
 if(!response.ok)throw Error('This translated voice phrase could not be prepared. Follow the captions.');
 const reader=response.body?.getReader();if(!reader)throw Error('Translated voice text is unavailable.');
 const decoder=new TextDecoder();let buffer='',text='',completed=false;
 try{while(!signal.aborted){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines){if(!line.startsWith('data: '))continue;const data=JSON.parse(line.slice(6));if(data.type==='translation.delta')text+=data.delta||'';else if(data.type==='translation.completed'){text=data.text||text;completed=true;}else if(data.type==='translation.error')throw Error('This voice phrase could not be translated. Follow the captions.');}}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(signal.aborted)throw new DOMException('Voice stopped','AbortError');if(!completed||!text.trim())throw Error('Translated voice returned an incomplete phrase.');return text.trim();
}
