import {TrackEvent,type LocalTrack} from 'livekit-client';

/** One capture lifetime. Late events and repeated stop calls cannot affect its successor. */
export class ScreenCapture {
 readonly tracks=new Set<LocalTrack>();
 private listeners=new Map<LocalTrack,()=>void>();
 private cleanup?:Promise<void>;
 stopped=false;
 constructor(private unpublish:(track:LocalTrack)=>Promise<unknown>,private ended:()=>void){}
 add(track:LocalTrack){
  if(this.stopped){track.stop();return;}
  this.tracks.add(track);
  if(track.kind==='video')this.watch(track);
 }
 watch(track:LocalTrack){
  this.unwatch(track);
  const native=track.mediaStreamTrack;
  const ended=()=>{if(!this.stopped)this.ended();};
  native.addEventListener('ended',ended);
  track.on(TrackEvent.Ended,ended);
  this.listeners.set(track,()=>{native.removeEventListener('ended',ended);track.off(TrackEvent.Ended,ended);});
  // Capture may have ended while the browser/SDK was resolving the picker.
  if(native.readyState==='ended')ended();
 }
 unwatch(track:LocalTrack){this.listeners.get(track)?.();this.listeners.delete(track);}
 forget(track:LocalTrack){this.unwatch(track);this.tracks.delete(track);}
 stop(release:()=>Promise<unknown>):Promise<void>{
  if(this.cleanup)return this.cleanup;
  this.stopped=true;
  for(const remove of this.listeners.values())remove();this.listeners.clear();
  const tracks=[...this.tracks];this.tracks.clear();
  // Stop native capture synchronously; await unpublishing before releasing the floor.
  for(const track of tracks)track.stop();
  this.cleanup=Promise.resolve().then(async()=>{await Promise.allSettled(tracks.map(track=>this.unpublish(track)));await release();});
  return this.cleanup;
 }
}
