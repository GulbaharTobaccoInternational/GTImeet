import {useEffect,useRef,useState} from 'react';
import {GestureGate,type Gesture,type GestureAction} from './gate';
export function useCameraGestures(track:MediaStreamTrack|undefined,enabled:boolean,onAction:(action:GestureAction)=>void){
 const [status,setStatus]=useState('Off');const callback=useRef(onAction);callback.current=onAction;const gate=useRef(new GestureGate());
 useEffect(()=>{
  if(!enabled||!track||!track.enabled||track.readyState!=='live'){setStatus(enabled?'Waiting for camera':'Off');return;}
  if(typeof Worker==='undefined'||typeof createImageBitmap==='undefined'){setStatus('Unavailable on this device · use the buttons');return;}
  let stopped=false,busy=false,ready=false,interval=200,average=0,timer:ReturnType<typeof setTimeout>|undefined;const worker=new Worker(new URL('./gesture.worker.ts',import.meta.url),{type:'module'});const video=document.createElement('video');video.muted=true;video.playsInline=true;video.srcObject=new MediaStream([track]);gate.current=new GestureGate();
  setStatus('Loading camera gestures…');
  async function capture(){if(stopped)return;if(!document.hidden&&ready&&!busy&&video.readyState>=2){busy=true;try{const width=Math.min(480,video.videoWidth);const frame=await createImageBitmap(video,{resizeWidth:width,resizeHeight:Math.round(width*video.videoHeight/video.videoWidth)});if(stopped){frame.close();return;}worker.postMessage({type:'frame',frame,timestamp:performance.now()},[frame]);}catch{busy=false;}}
   timer=setTimeout(capture,interval);
  }
  worker.onmessage=event=>{if(stopped)return;const result=event.data;if(result.type==='ready'){ready=true;setStatus('On · processed on this device');}else if(result.type==='result'){busy=false;average=average?average*.8+result.inferenceMs*.2:result.inferenceMs;interval=average>100?500:average>55?333:200;for(const action of gate.current.update(result.pose as Gesture,result.score,result.timestamp))callback.current(action);if(sessionStorage.getItem('gti.measureGestures')==='on')window.dispatchEvent(new CustomEvent('gti:gesture',{detail:{...result,interval}}));}else if(result.type==='error'){ready=false;busy=false;setStatus('Unavailable on this device · use the buttons');worker.terminate();}};
  worker.onerror=()=>{ready=false;setStatus('Unavailable on this device · use the buttons');worker.terminate();};
  void video.play().then(()=>{if(!stopped){worker.postMessage({type:'init'});void capture();}}).catch(()=>setStatus('Waiting for camera'));
  return()=>{stopped=true;clearTimeout(timer);worker.terminate();video.pause();video.srcObject=null;};
 },[track,enabled]);
 return {status,manualLower:()=>gate.current.manualLower()};
}
