export interface ManagedSession {id:string;ready:boolean;close():void}
type Options<T extends ManagedSession>={
 create:(signal:AbortSignal)=>Promise<T>;
 activate:(next:T,previous?:T)=>void;
 retire:(previous:T)=>Promise<void>;
 boundary:()=>boolean;
 enabled:boolean;
 rotateAfterMs:number;
 observe?:(event:string,detail:Record<string,unknown>)=>void;
 unavailable?:(error:unknown)=>void;
};
/** Owns only AI connections. A replacement never closes a healthy active connection. */
export class RealtimeSessionManager<T extends ManagedSession>{
 active?:T;private candidate?:T;private opening?:Promise<void>;private controller=new AbortController();
 private timer?:ReturnType<typeof setTimeout>;private retry?:ReturnType<typeof setTimeout>;private closed=false;private failures=0;
 private retiring=new Set<T>();private retirement=new Set<Promise<void>>();
 constructor(private options:Options<T>){}
 private report(event:string,detail:Record<string,unknown>={}){this.options.observe?.(event,detail);}
 async start(){await this.prepare();}
 rotate(){return this.prepare();}
 configure(visit:(session:T)=>void){if(this.active)visit(this.active);if(this.candidate)visit(this.candidate);}
 private prepare():Promise<void>{
  if(this.closed||this.candidate)return Promise.resolve();if(this.opening)return this.opening;
  clearTimeout(this.retry);this.retry=undefined;this.report('creating',{active:this.active?.id});
  this.opening=(async()=>{let next:T|undefined;try{
   next=await this.options.create(this.controller.signal);
   if(this.closed){next.close();return;}if(!next.ready)throw new Error('Replacement speech session is not ready.');
   this.candidate=next;this.failures=0;this.report('ready',{id:next.id,active:this.active?.id});this.atBoundary();
  }catch(error){next?.close();if(this.closed)return;this.report('replacement_failed',{keptActive:!!this.active?.ready});
   if(!this.active?.ready)this.options.unavailable?.(error);
   this.retry=setTimeout(()=>{this.retry=undefined;void this.prepare();},Math.min(60000,1500*2**this.failures++));
  }finally{this.opening=undefined;}})();return this.opening;
 }
 atBoundary(){
  const next=this.candidate;if(this.closed||!next||this.active&&!this.options.boundary())return;
  // Readiness can be lost while waiting for the speaker to finish a turn.
  if(!next.ready){this.disconnected(next);return;}
  const previous=this.active;this.candidate=undefined;this.active=next;
  this.options.activate(next,previous);this.report('handover',{id:next.id,previous:previous?.id});
  clearTimeout(this.timer);if(this.options.enabled)this.timer=setTimeout(()=>{void this.prepare();},this.options.rotateAfterMs);
  if(previous){this.retiring.add(previous);const task=this.options.retire(previous).catch(()=>{}).finally(()=>{previous.close();this.retiring.delete(previous);this.retirement.delete(task);this.report('retired',{id:previous.id});});this.retirement.add(task);}
 }
 disconnected(session:T){
  if(this.closed||this.retiring.has(session))return;
  if(this.candidate===session){session.close();this.candidate=undefined;void this.prepare();return;}
  if(this.active!==session)return;
  this.report('disconnected',{id:session.id});clearTimeout(this.timer);
  if(this.candidate){this.atBoundary();if(this.active!==session)return;}
  void this.prepare();this.options.unavailable?.(new Error('The speech connection was interrupted.'));
 }
 /** Stops preparation immediately; callers can drain their final audio before closing active. */
 cancelRotation(){this.closed=true;clearTimeout(this.timer);clearTimeout(this.retry);this.controller.abort();this.candidate?.close();this.candidate=undefined;}
 async close(){this.cancelRotation();this.active?.close();this.active=undefined;for(const item of this.retiring)item.close();await Promise.allSettled(this.retirement);}
}

export function rotationDelay(development:boolean,hostname:string,override:string|null){
 const value=Number(override);return development&&['localhost','127.0.0.1','[::1]'].includes(hostname)&&value>=60000&&value<=120000?value:55*60*1000;
}
