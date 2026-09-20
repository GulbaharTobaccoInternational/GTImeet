import {FilesetResolver,GestureRecognizer} from '@mediapipe/tasks-vision';
let recognizer:GestureRecognizer|undefined;
self.onmessage=async(event:MessageEvent)=>{
 const message=event.data;
 try{
  if(message.type==='init'){
   const files=await FilesetResolver.forVisionTasks('/gestures/wasm',true);
   recognizer=await GestureRecognizer.createFromOptions(files,{baseOptions:{modelAssetPath:'/gestures/gesture_recognizer.task',delegate:'CPU'},runningMode:'VIDEO',numHands:1,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.5,cannedGesturesClassifierOptions:{scoreThreshold:.6,categoryAllowlist:['Thumb_Up','Thumb_Down','Open_Palm']}});
   self.postMessage({type:'ready'});
  }else if(message.type==='frame'&&recognizer){
   const start=performance.now();try{const result=recognizer.recognizeForVideo(message.frame,message.timestamp);const gesture=result.gestures[0]?.[0],hand=result.landmarks[0];const upright=!!hand&&hand[0].y-hand[12].y>.12&&[8,12,16,20].every(tip=>hand[tip-2].y-hand[tip].y>.035);
    self.postMessage({type:'result',pose:gesture?.categoryName==='Open_Palm'&&!upright?'None':gesture?.categoryName||'None',score:gesture?.score||0,inferenceMs:performance.now()-start,timestamp:message.timestamp});
   }finally{message.frame.close();}
  }
 }catch(error){message.frame?.close();self.postMessage({type:'error',message:error instanceof Error?error.message:'Camera gestures are unavailable on this device.'});}
};
