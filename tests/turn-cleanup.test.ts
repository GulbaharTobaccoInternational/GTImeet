import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {TurnCleanupQueue,type CleanupCandidate} from '../src/translation/useTurns';
const candidate=(key:string,source=key):CleanupCandidate=>({key,source,body:{firstId:key+'-first',lastId:key+'-last',target:'en'}});
const queues=new Set<TurnCleanupQueue>();
function harness(){const calls:{signal:AbortSignal;resolve:(text:string)=>void;reject:(error:Error)=>void;firstId:string}[]=[],completed=vi.fn();const queue=new TurnCleanupQueue((body,signal)=>new Promise((resolve,reject)=>calls.push({signal,resolve,reject,firstId:body.firstId})),completed);queues.add(queue);return {queue,calls,completed};}
beforeEach(()=>vi.useFakeTimers());afterEach(()=>{for(const queue of queues)queue.dispose();queues.clear();vi.useRealTimers();});
describe('Bounded optional turn cleanup',()=>{
 it('uses one background slot for many eligible historical turns',async()=>{
  const {queue,calls,completed}=harness(),jobs=Array.from({length:30},(_,i)=>candidate(String(i)));
  queue.configure(jobs);await vi.advanceTimersByTimeAsync(0);expect(calls).toHaveLength(1);
  queue.configure(jobs);await vi.advanceTimersByTimeAsync(0);expect(calls).toHaveLength(1);
  calls[0].resolve('Cleaned first turn.');await vi.advanceTimersByTimeAsync(0);expect(calls).toHaveLength(2);expect(completed).toHaveBeenCalledWith(expect.objectContaining(jobs[0]),'Cleaned first turn.');
 });
 it('OFF aborts pending work, ignores late output and leaves no retry timers',async()=>{
  const {queue,calls,completed}=harness();queue.configure([candidate('a'),candidate('b')]);await vi.advanceTimersByTimeAsync(0);
  queue.cancel();calls[0].resolve('Late output');await vi.advanceTimersByTimeAsync(0);expect(calls[0].signal.aborted).toBe(true);expect(completed).not.toHaveBeenCalled();expect(vi.getTimerCount()).toBe(0);
  await vi.advanceTimersByTimeAsync(60000);expect(calls).toHaveLength(1);
 });
 it('retries a failure without preventing other eligible turns from completing',async()=>{
  const {queue,calls}=harness();queue.configure([candidate('a'),candidate('b')]);await vi.advanceTimersByTimeAsync(0);
  calls[0].reject(new Error('temporary network error'));await vi.advanceTimersByTimeAsync(0);expect(calls[1].firstId).toBe('b-first');
  calls[1].resolve('B');await vi.advanceTimersByTimeAsync(4999);expect(calls).toHaveLength(2);await vi.advanceTimersByTimeAsync(1);expect(calls[2].firstId).toBe('a-first');
 });
 it('does not let a canceled old generation change the newer request or cooldown',async()=>{
  const {queue,calls,completed}=harness();queue.configure([candidate('a','old source')]);await vi.advanceTimersByTimeAsync(0);
  queue.cancel();queue.configure([candidate('a','new source')]);await vi.advanceTimersByTimeAsync(0);expect(calls).toHaveLength(2);
  calls[0].reject(new Error('old late rejection'));calls[1].resolve('New translation');await vi.advanceTimersByTimeAsync(0);
  expect(completed).toHaveBeenCalledTimes(1);expect(completed.mock.calls[0][0].source).toBe('new source');expect(vi.getTimerCount()).toBe(0);
 });
 it('invalidates in-flight cleanup when canonical source changes',async()=>{
  const {queue,calls,completed}=harness();queue.configure([candidate('a','first source')]);await vi.advanceTimersByTimeAsync(0);
  queue.configure([candidate('a','corrected source')]);await vi.advanceTimersByTimeAsync(0);expect(calls[0].signal.aborted).toBe(true);expect(calls).toHaveLength(2);
  calls[0].resolve('Old');calls[1].resolve('Corrected');await vi.advanceTimersByTimeAsync(0);expect(completed).toHaveBeenCalledTimes(1);expect(completed.mock.calls[0][0].source).toBe('corrected source');
 });
 it('releases a hung transport after timeout and cancels its retry on disposal',async()=>{
  const {queue,calls}=harness();queue.configure([candidate('a'),candidate('b')]);await vi.advanceTimersByTimeAsync(15000);
  expect(calls[0].signal.aborted).toBe(true);expect(calls[1].firstId).toBe('b-first');queue.dispose();await vi.advanceTimersByTimeAsync(0);expect(vi.getTimerCount()).toBe(0);
 });
});
