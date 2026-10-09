import {deltaBatcher} from './delta-batcher';
import {z} from 'zod';
import {HTTPException} from 'hono/http-exception';
import {db,ensure,openai,type Env} from './services';
import {languages,type Segment,type InferredSpan} from '../shared/types';
import {translateInferred} from './inference';
import {plainTranslation,translationInstructions,sourceLanguageLabel} from '../shared/translation';
const schema=z.object({text:z.string().min(1).max(3000),target:z.string().max(10),sourceLanguage:z.string().max(40).optional(),final:z.boolean(),segmentId:z.string().min(1).max(220),context:z.array(z.object({speaker:z.string().max(80),text:z.string().max(500)})).max(3).default([])});
export async function liveTranslation(request:Request,e:Env,mid:string,pid:string,ctx:Pick<ExecutionContext,'waitUntil'>,receivedAt:number){
 const raw=await request.text();if(raw.length>24000)throw new HTTPException(413,{message:'This speech segment is too large.'});let input:z.infer<typeof schema>;try{input=schema.parse(JSON.parse(raw))}catch{throw new HTTPException(400,{message:'The translation request is invalid.'})}
 const language=languages.find(x=>x.code===input.target);if(!language)throw new HTTPException(400,{message:'Choose a supported caption language.'});
 const d=db(e);let segment:Segment|null=null;
 if(input.final){const result=await d.from('transcript_segments').select('*').eq('id',input.segmentId).eq('meeting_id',mid).maybeSingle();if(result.error)ensure(null,result.error);segment=result.data;if(segment)input.text=segment.display_original||segment.original;}
 const cached=segment?.translations[input.target];
 const encoder=new TextEncoder();const event=(data:unknown)=>encoder.encode(`data: ${JSON.stringify(data)}\n\n`);
 if(cached)return new Response(event({type:'translation.completed',text:plainTranslation(cached),spans:segment?.translation_spans?.[input.target]||[],final:true,persisted:true,language:input.target,sourceLanguage:input.sourceLanguage,timing:{requestReceivedAt:receivedAt,cached:true}}),{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
 const abort=new AbortController();request.signal.addEventListener('abort',()=>abort.abort(),{once:true});let connected=true;const stream=new ReadableStream<Uint8Array>({start(controller){const send=(data:unknown)=>{if(connected)controller.enqueue(event(data))};ctx.waitUntil((async()=>{const timing:{requestReceivedAt:number;providerRequestedAt?:number;providerFirstDeltaAt?:number;providerCompletedAt?:number}={requestReceivedAt:receivedAt};let text='',spans:InferredSpan[]=[];const deltas=deltaBatcher((delta,first)=>send({type:'translation.delta',delta,...(first?{timing}:{})}));try{
 timing.providerRequestedAt=Date.now();send({type:'translation.started',timing});
 if(segment?.inferred_spans?.length){const translated=await translateInferred(e,input.text,segment.inferred_spans,input.target,input.context,abort.signal);text=translated.text;spans=translated.spans;timing.providerCompletedAt=Date.now();}else{
 const model=input.final?e.OPENAI_TEXT_TRANSLATION_MODEL:(e.OPENAI_INTERIM_TRANSLATION_MODEL||e.OPENAI_TEXT_TRANSLATION_MODEL);const response=await openai(e,'responses',{model,instructions:translationInstructions(language.name,input.final),input:JSON.stringify({SOURCE_LANGUAGE:sourceLanguageLabel(segment?.language||input.sourceLanguage),CONTEXT:input.context,CURRENT:input.text}),stream:true,store:false},abort.signal);
 const reader=response.body!.getReader(),decoder=new TextDecoder();let buffer='',completed=false;
 try{while(true){const chunk=await reader.read();if(chunk.done)break;buffer+=decoder.decode(chunk.value,{stream:true});const lines=buffer.split('\n');buffer=lines.pop()||'';for(const line of lines){if(!line.startsWith('data: '))continue;const payload=line.slice(6);if(payload==='[DONE]')continue;const data=JSON.parse(payload);if(data.type==='response.created')send({type:'translation.model',model:data.response?.model||model});if(data.type==='response.output_text.delta'){timing.providerFirstDeltaAt??=Date.now();text+=data.delta||'';deltas.push(data.delta||'');}else if(data.type==='response.completed'){completed=true;timing.providerCompletedAt=Date.now();}else if(data.type==='response.failed'||data.type==='error'||data.type==='response.incomplete')throw new Error('The translation provider did not complete this segment.');}}
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 deltas.flush();text=plainTranslation(text);
 if(!completed||!text.trim())throw new Error('The translation provider returned incomplete text.');
 }
 if(input.final){for(let attempt=0;!segment&&attempt<5;attempt++){const found=await d.from('transcript_segments').select('*').eq('id',input.segmentId).eq('meeting_id',mid).maybeSingle();if(found.error)ensure(null,found.error);segment=found.data;if(!segment)await new Promise(resolve=>setTimeout(resolve,250));}if(!segment)throw new Error('This transcript line is still saving. Translation will retry.');const saved=await d.rpc('gti_save_translation_checked',{segment:segment.id,lang:input.target,translated:text,spans,source_text:input.text});ensure(saved.error?null:true,saved.error);if(!saved.data)throw new Error('This transcript was clarified while translating. Retrying with the saved source.');}
 send({type:'translation.completed',text,spans,language:input.target,sourceLanguage:input.sourceLanguage,final:input.final,persisted:input.final,timing});
 console.log('translation_timing',JSON.stringify({segmentId:input.segmentId,final:input.final,setupMs:timing.providerRequestedAt-receivedAt,firstTokenMs:timing.providerFirstDeltaAt?timing.providerFirstDeltaAt-timing.providerRequestedAt:null,totalMs:Date.now()-receivedAt}));
 }catch(error){if(abort.signal.aborted)return;console.error('live_translation_error',error instanceof Error?error.message:'Translation failed');send({type:'translation.error',message:error instanceof Error?error.message:'Translation is catching up.'});}finally{deltas.cancel();if(connected)controller.close();}})());},cancel(){connected=false;abort.abort();}});
 return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'}});
}
