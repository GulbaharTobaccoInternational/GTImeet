import {afterEach,it,expect,vi} from 'vitest';
import {translateVoiceClause} from '../src/audio/meeting-voice-translation';
import type {CompletedCaption} from '../src/translation/useCaptions';
import type {Session} from '../shared/types';
vi.mock('../src/translation/latency',()=>({latency:vi.fn()}));
const session={meeting:{id:'meeting'},participant:{id:'listener'},token:'test-only'} as Session;
const event={key:'speaker:segment',language:'en',sourceLanguage:'ru'} as CompletedCaption;
afterEach(()=>vi.unstubAllGlobals());
it('aborts a pending isolated-clause translation when the voice session is disabled',async()=>{
 let requestSignal:AbortSignal|undefined;
 vi.stubGlobal('fetch',vi.fn(async(_url,init)=>{requestSignal=init.signal;return new Response(new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('data: {"type":"translation.delta","delta":"The blue"}\n\n'));init.signal.addEventListener('abort',()=>controller.error(new DOMException('Aborted','AbortError')),{once:true});}}));}));
 const controller=new AbortController(),pending=translateVoiceClause(session,event,'Синий цвет одобрен.',controller.signal);const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'});await Promise.resolve();controller.abort();await rejected;expect(requestSignal?.aborted).toBe(true);
});
it('translates only the new source clause with the live model and never requests canonical persistence',async()=>{
 const fetch=vi.fn(async()=>new Response('data: {"type":"translation.completed","text":"The blue colour is approved."}\n\n'));vi.stubGlobal('fetch',fetch);
 expect(await translateVoiceClause(session,event,'Синий цвет одобрен.',new AbortController().signal)).toBe('The blue colour is approved.');
 const input=JSON.parse((fetch.mock.calls[0] as any)[1].body);expect(input).toMatchObject({text:'Синий цвет одобрен.',target:'en',sourceLanguage:'ru',final:false,context:[]});
});
