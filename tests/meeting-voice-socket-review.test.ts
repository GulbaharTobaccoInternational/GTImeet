import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {MeetingVoiceSocket} from '../src/audio/meeting-voice-socket';
import type {Session} from '../shared/types';
class Socket {
 static OPEN=1;static CONNECTING=0;static CLOSING=2;static CLOSED=3;static instances:Socket[]=[];
 readyState=0;onmessage?:((event:{data:string})=>void);onclose?:(()=>void);onerror?:(()=>void);sent:any[]=[];
 constructor(_url:URL){Socket.instances.push(this);}
 send(value:string){this.sent.push(JSON.parse(value));}
 close(){this.readyState=3;this.onclose?.();}
 event(value:unknown){this.onmessage?.({data:JSON.stringify(value)});}
 ready(){this.readyState=1;this.event({type:'ready',model:'test-model'});}
}
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
const clients:MeetingVoiceSocket[]=[];
function client(){const value=new MeetingVoiceSocket({token:'test-only-token',meeting:{id:'meeting'}} as Session,'en',new AbortController().signal);clients.push(value);return value;}
beforeEach(()=>{vi.useFakeTimers();Socket.instances=[];vi.stubGlobal('WebSocket',Socket);vi.stubGlobal('location',{origin:'https://meet.example'});vi.stubGlobal('fetch',vi.fn(async()=>Response.json({ticket:'unit-test-ticket'})));});afterEach(()=>{for(const value of clients)value.close();clients.length=0;vi.useRealTimers();vi.unstubAllGlobals();});
describe('Persistent voice socket races',()=>{
 it('waits for protocol readiness when transport opens before session configuration completes',async()=>{
  const voice=client();const opening=voice.prepare();void opening.catch(()=>{});await settle();const socket=Socket.instances[0];socket.readyState=Socket.OPEN;
  const speaking=voice.speak('First phrase after enabling.','early-id',async()=>{});void speaking.catch(()=>{});await settle();expect(socket.sent).toHaveLength(0);
  socket.ready();await opening;await settle();expect(socket.sent).toHaveLength(1);socket.event({type:'done',id:'early-id'});await speaking;
 });
 it('ignores delayed close from a replaced connection',async()=>{
  const voice=client();const opening=voice.prepare();await settle();const old=Socket.instances[0];old.ready();await opening;
  old.readyState=Socket.CLOSING;let result='pending';const speaking=voice.speak('New connection phrase.','new-id',async()=>{}).then(()=>result='done',()=>result='error');await settle();
  const current=Socket.instances[1];current.ready();await settle();expect(current.sent).toHaveLength(1);
  old.close();await settle();expect(result).toBe('pending');current.event({type:'done',id:'new-id'});await speaking;expect(result).toBe('done');
 });
 it('fails a silent stalled phrase after the inactivity deadline',async()=>{
  const voice=client();const opening=voice.prepare();await settle();const socket=Socket.instances[0];socket.ready();await opening;
  let result='pending';void voice.speak('A stalled phrase.','stall-id',async()=>{}).then(()=>result='done',()=>result='error');await settle();expect(socket.sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(12001);expect(result).toBe('error');expect(socket.readyState).not.toBe(Socket.OPEN);
 });
});
