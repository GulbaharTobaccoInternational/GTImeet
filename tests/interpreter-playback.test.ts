import {afterEach,expect,it,vi} from 'vitest';
const fake=vi.hoisted(()=>({remote:{id:'provider-silent-track'},destination:{id:'translated-speech'},stops:vi.fn(),close:vi.fn(),resume:vi.fn(),capture:vi.fn(),play:vi.fn(),onAudio:undefined as undefined|((s:MediaStream)=>void)}));
vi.mock('../src/audio/realtime',()=>({voiceCapture:()=>({}),RealtimeConnection:class{ready=true;constructor(_track:unknown,_event:unknown,_error:unknown,onAudio:(s:MediaStream)=>void){fake.onAudio=onAudio;}async connect(){fake.onAudio?.(fake.remote as MediaStream);}send(){}close=fake.close;}}));
vi.mock('../src/translation/latency',()=>({latency:vi.fn()}));
import {InterpreterSession} from '../src/interpreter/session';
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
it('keeps translated PCM attached when transcription WebRTC announces a silent remote audio track, and releases capture on stop',async()=>{
 const track={stop:fake.stops};const stream={getAudioTracks:()=>[track],getTracks:()=>[track]};
 const node:any={connect:()=>node,gain:{value:0},port:{}};
 vi.stubGlobal('navigator',{mediaDevices:{getUserMedia:async()=>stream}});
 vi.stubGlobal('AudioContext',class{audioWorklet={addModule:async()=>{}};destination={};resume=fake.resume;close=async()=>{};createMediaStreamDestination(){return{stream:fake.destination}}createMediaStreamSource(){return node}createGain(){return node}});
 vi.stubGlobal('AudioWorkletNode',class{port={};connect(){return node}});
 vi.stubGlobal('fetch',vi.fn(async()=>Response.json({value:'ephemeral',token:'session',pipeline:'transcribe'})));
 const output={srcObject:null,play:async()=>fake.play(),pause:vi.fn()} as unknown as HTMLAudioElement;const error=vi.fn();const session=new InterpreterSession('en','auto',output,vi.fn(),vi.fn(),error);
 await session.start();expect(output.srcObject).toBe(fake.destination);expect(error).not.toHaveBeenCalled();expect(fake.play).toHaveBeenCalled();
 fake.onAudio?.(fake.remote as MediaStream);expect(output.srcObject).toBe(fake.destination);
 session.stop();session.stop();expect(output.srcObject).toBeNull();expect(fake.stops).toHaveBeenCalledTimes(1);expect(fake.close).toHaveBeenCalledTimes(1);
});
