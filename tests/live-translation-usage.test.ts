import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const mocks=vi.hoisted(()=>({openai:vi.fn(),db:vi.fn(()=>({})),ensure:vi.fn()}));
vi.mock('../server/services',()=>mocks);
vi.mock('../server/inference',()=>({translateInferred:vi.fn()}));
import {liveTranslation} from '../server/live-translation';
import type {Env} from '../server/services';
const env={OPENAI_TEXT_TRANSLATION_MODEL:'final-model',OPENAI_INTERIM_TRANSLATION_MODEL:'interim-model'} as Env;
const body={text:'Private source speech must not be logged.',target:'en',sourceLanguage:'pl',final:false,segmentId:'p:segment',context:[]};
const request=(signal?:AbortSignal)=>new Request('https://meeting.example/api/translate/live',{method:'POST',body:JSON.stringify(body),signal});
let logs:ReturnType<typeof vi.spyOn>;
beforeEach(()=>{vi.clearAllMocks();logs=vi.spyOn(console,'log').mockImplementation(()=>{});});afterEach(()=>vi.restoreAllMocks());
describe('Translation usage and cancellation',()=>{
 it('records actual response model and token counts without speech contents',async()=>{
  const events=[{type:'response.created',response:{model:'actual-model-snapshot'}},{type:'response.output_text.delta',delta:'Private translated content.'},{type:'response.completed',response:{model:'actual-model-snapshot',usage:{input_tokens:31,output_tokens:7,total_tokens:38,input_tokens_details:{cached_tokens:12},output_tokens_details:{reasoning_tokens:0}}}}];
  mocks.openai.mockResolvedValue(new Response(events.map(event=>'data: '+JSON.stringify(event)+'\n\n').join('')));
  const tasks:Promise<unknown>[]=[],response=await liveTranslation(request(),env,'meeting','viewer',{waitUntil:task=>tasks.push(task)},Date.now());
  expect(await response.text()).toContain('translation.completed');await Promise.all(tasks);
  const usage=JSON.parse(logs.mock.calls.find(call=>call[0]==='translation_usage')![1]);expect(usage).toMatchObject({model:'actual-model-snapshot',providerStarted:true,providerCompleted:true,outcome:'completed',usage:{inputTokens:31,outputTokens:7,totalTokens:38,cachedInputTokens:12}});
  expect(JSON.stringify(logs.mock.calls)).not.toContain('Private');
 });
 it('aborts the provider when the receiving stream is canceled and labels unknown usage honestly',async()=>{
  let upstreamSignal:AbortSignal|undefined;
  mocks.openai.mockImplementation(async(_env,_path,_body,signal:AbortSignal)=>{upstreamSignal=signal;return new Response(new ReadableStream({start(controller){signal.addEventListener('abort',()=>controller.error(new DOMException('Aborted','AbortError')),{once:true});}}));});
  const tasks:Promise<unknown>[]=[],response=await liveTranslation(request(),env,'meeting','viewer',{waitUntil:task=>tasks.push(task)},Date.now());
  await Promise.resolve();await response.body!.cancel();await Promise.all(tasks);expect(upstreamSignal?.aborted).toBe(true);
  const usage=JSON.parse(logs.mock.calls.find(call=>call[0]==='translation_usage')![1]);expect(usage).toMatchObject({providerStarted:true,providerCompleted:false,outcome:'aborted',usage:null});
 });
 it('does not start AI work for an already canceled request',async()=>{
  const controller=new AbortController();controller.abort();const tasks:Promise<unknown>[]=[];
  const response=await liveTranslation(request(controller.signal),env,'meeting','viewer',{waitUntil:task=>tasks.push(task)},Date.now());await response.text();await Promise.all(tasks);
  expect(mocks.openai).not.toHaveBeenCalled();expect(JSON.parse(logs.mock.calls.find(call=>call[0]==='translation_usage')![1])).toMatchObject({providerStarted:false,outcome:'aborted',usage:null});
 });
});
