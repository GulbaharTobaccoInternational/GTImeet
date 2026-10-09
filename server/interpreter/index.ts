import {Hono} from 'hono';
import {HTTPException} from 'hono/http-exception';
import {z} from 'zod';
import {openai,sign,verify,rate,type Env} from '../services';
import {languages} from '../../shared/types';
import {speechOptions} from '../../shared/speech';
import {plainTranslation,translationInstructions,sourceLanguageLabel} from '../../shared/translation';
const language=z.string().refine(code=>languages.some(l=>l.code===code));
type Vars={access:{pid:string;target:string;source:string}};
export const interpreter=new Hono<{Bindings:Env;Variables:Vars}>();
interpreter.post('/session',async c=>{
 const parsed=z.object({target:language.default('en'),source:z.union([z.literal('auto'),language]).default('auto')}).safeParse(await c.req.json());if(!parsed.success)throw new HTTPException(400,{message:'Choose your interpreter languages.'});
 if(c.req.header('X-GTI-Interpreter')!=='1')throw new HTTPException(403,{message:'Open Live Interpreter to start listening.'});
 await rate(c.env,`interpreter-start:${c.req.header('cf-connecting-ip')||'local'}`,40,60);
 const {target,source}=parsed.data,pid=crypto.randomUUID();
 const config={type:'transcription',audio:{input:{transcription:{model:c.env.OPENAI_TRANSCRIPTION_MODEL,delay:'minimal',...speechOptions(source),...(source==='auto'?{prompt:'Multilingual conversation: Pashto (پښتو), Dari / Afghan Persian (دری), Hindi (हिन्दी), Russian, Polish, English or other languages. Detect the language and transcribe in its original script. Never romanize, transliterate into English, or translate. Preserve numbers, names, negations and approvals. Transcribe only audible words.'}:{})},noise_reduction:{type:'near_field'},turn_detection:null}}};
 const response=await openai(c.env,'realtime/client_secrets',{expires_after:{anchor:'created_at',seconds:60},session:config});const credential=await response.json() as {value:string};
 return c.json({value:credential.value,pipeline:'transcribe',models:{transcription:c.env.OPENAI_TRANSCRIPTION_MODEL,translation:c.env.OPENAI_INTERIM_TRANSLATION_MODEL||c.env.OPENAI_TEXT_TRANSLATION_MODEL,speech:c.env.OPENAI_TTS_MODEL||'gpt-4o-mini-tts'},token:await sign(c.env,{kind:'interpreter',pid,target,source},'1h')});
});
interpreter.use('*',async(c,next)=>{const access=await verify(c.env,c.req.header('Authorization')?.replace(/^Bearer /,'')||'');if(access.kind!=='interpreter'||typeof access.pid!=='string'||typeof access.target!=='string'||typeof access.source!=='string')throw new HTTPException(403,{message:'Start Live Interpreter first.'});c.set('access',{pid:access.pid,target:access.target,source:access.source});await next();});
interpreter.post('/translate',async c=>{
 const input=z.object({text:z.string().min(1).max(6000),context:z.string().max(1500).default('')}).safeParse(await c.req.json());if(!input.success)throw new HTTPException(400,{message:'This speech fragment could not be translated.'});
 const target=languages.find(l=>l.code===c.get('access').target)!;const response=await openai(c.env,'responses',{model:c.env.OPENAI_INTERIM_TRANSLATION_MODEL||c.env.OPENAI_TEXT_TRANSLATION_MODEL,instructions:translationInstructions(`${target.name} (${target.native})`,true),input:JSON.stringify({SOURCE_LANGUAGE:sourceLanguageLabel(c.get('access').source),CONTEXT:input.data.context,CURRENT:input.data.text}),store:false,stream:true},c.req.raw.signal);
 return new Response(response.body,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
});
interpreter.post('/speech',async c=>{
 const input=z.object({text:z.string().min(1).max(3000)}).safeParse(await c.req.json());if(!input.success)throw new HTTPException(400,{message:'This translation could not be spoken.'});
 const target=languages.find(l=>l.code===c.get('access').target)!;
 const response=await openai(c.env,'audio/speech',{model:c.env.OPENAI_TTS_MODEL||'gpt-4o-mini-tts',voice:'coral',input:plainTranslation(input.data.text),instructions:`Read this exact translation clearly and naturally in ${target.name} (${target.native}). Do not change or translate any words. Speak at a fluent conversational pace.`,response_format:'pcm'},c.req.raw.signal);
 return new Response(response.body,{headers:{'Content-Type':'audio/pcm','Cache-Control':'no-store'}});
});
