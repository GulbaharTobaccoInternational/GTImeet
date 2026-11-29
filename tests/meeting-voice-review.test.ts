import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {Session} from '../shared/types';
import type {CompletedCaption} from '../src/translation/useCaptions';
const fake=vi.hoisted(()=>({players:[] as any[],sockets:[] as any[],delayFirstPrepare:false}));
vi.mock('../src/audio/meeting-voice-player',()=>({MeetingVoicePlayer:class{activate=vi.fn(async()=>{});write=vi.fn(async()=>{});drain=vi.fn(async()=>{});stop=vi.fn();close=vi.fn();constructor(){fake.players.push(this)}}}));
vi.mock('../src/audio/meeting-voice-socket',()=>({MeetingVoiceSocket:class{pending:any[]=[];prepare=vi.fn(()=>fake.delayFirstPrepare&&fake.sockets[0]===this?new Promise<void>((_resolve,reject)=>this.signal.addEventListener('abort',()=>reject(new DOMException('Stopped','AbortError')),{once:true})):Promise.resolve());close=vi.fn();speak=vi.fn((text:string,id:string,push:(bytes:Uint8Array)=>Promise<void>)=>new Promise<void>(resolve=>this.pending.push({text,id,push,resolve})));constructor(public session:Session,public language:string,public signal:AbortSignal){fake.sockets.push(this)}}}));
vi.mock('../src/translation/latency',()=>({latency:vi.fn()}));
import {MeetingVoice} from '../src/audio/meeting-voice';
const sample=(id='one',language='en'):CompletedCaption=>({id,key:'remote:'+id,participantId:'remote',speaker:'Remote',source:'Approved.',text:'Approved.',sourceLanguage:'pl',sourceFinal:true,language,at:Date.now(),timing:{audioCapturedAt:Date.now()-1000}});
const settle=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
function setup(){const participant={identity:'remote',getTrackPublication:()=>({audioTrack:{}}),getVolume:()=>.7,setVolume:vi.fn()},voice=new MeetingVoice({participant:{id:'self'}} as Session,{remoteParticipants:new Map([['remote',participant]])} as any,vi.fn());voice.setConnected(true);return {voice,participant};}
beforeEach(()=>{fake.players.length=0;fake.sockets.length=0;fake.delayFirstPrepare=false;});afterEach(()=>vi.clearAllMocks());
describe('Voice startup and replacement generations',()=>{
 for(const change of ['speaker selection','reconnection'])it(`can produce audio after ${change} interrupts socket startup`,async()=>{
  fake.delayFirstPrepare=true;const {voice}=setup();const enabling=voice.enable('en');await settle();
  if(change==='speaker selection')voice.setSpeakers(['remote']);else{voice.setConnected(false);voice.setConnected(true);}
  await enabling;await settle();voice.observe('remote:one','remote');voice.receive(sample());await settle();
  expect(fake.sockets.at(-1).speak).toHaveBeenCalledTimes(1);voice.stop();
 });
 it('does not restore original volume when an obsolete playback drain finishes',async()=>{
  const {voice,participant}=setup();await voice.enable('en');const old=fake.sockets[0],oldPlayer=fake.players[0];let finishDrain!:()=>void;oldPlayer.drain.mockImplementation(()=>new Promise<void>(resolve=>finishDrain=resolve));
  voice.observe('remote:one','remote');voice.receive(sample());await settle();await old.pending[0].push(new Uint8Array([1,1]));old.pending[0].resolve();await settle();
  voice.stop();await voice.enable('hi');const current=fake.sockets.at(-1);voice.observe('remote:two','remote');voice.receive(sample('two','hi'));await settle();await current.pending[0].push(new Uint8Array([1,1]));expect(participant.setVolume).toHaveBeenLastCalledWith(.18,'microphone');
  finishDrain();await settle();expect(participant.setVolume).toHaveBeenLastCalledWith(.18,'microphone');voice.stop();
 });
});
