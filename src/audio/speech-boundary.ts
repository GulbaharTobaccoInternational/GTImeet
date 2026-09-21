/** Interim words stream independently; slightly longer final boundaries preserve short phrases. */
export class SpeechBoundary {
 private began:number|null=null;private lastVoice=0;private voicedMs=0;
 constructor(private pauseMs=650,private shortPauseMs=1200,private maxMs=10000){}
 update(voiced:boolean,now:number,frameMs:number){if(voiced){if(this.began===null)this.began=now;this.lastVoice=now;this.voicedMs+=frameMs;}
  if(this.began===null)return false;const pause=this.voicedMs<700?this.shortPauseMs:this.pauseMs;
  return now-this.lastVoice>=pause||now-this.began>=this.maxMs;
 }
 reset(){this.began=null;this.lastVoice=0;this.voicedMs=0;}
}
