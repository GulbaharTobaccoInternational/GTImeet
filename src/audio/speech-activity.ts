/** Energy confirms local audio boundaries; recognition remains the authority for words. */
export class AdaptiveSpeechActivity {
 private frames:{rms:number;at:number}[]=[];
 private levels:number[]=[];
 private cursor=0;
 private floor=.0001;
 private above=0;
 private count=0;
 update(rms:number,at:number,active:boolean){
  if(!Number.isFinite(rms)||rms<0)rms=0;
  this.frames.push({rms,at});while(this.frames.length&&at-this.frames[0].at>2600)this.frames.shift();
  if(this.levels.length<128)this.levels.push(rms);else{this.levels[this.cursor]=rms;this.cursor=(this.cursor+1)%128;}
  this.count++;
  if(this.levels.length<=8||this.count%8===0){const sorted=this.levels.slice().sort((a,b)=>a-b);this.floor=Math.max(.00003,sorted[Math.floor((sorted.length-1)*.1)]);}
  const threshold=Math.max(active ? .00025 : .0005,this.floor*(active?1.8:2.8));
  this.above=rms>threshold?this.above+1:0;
  return {voiced:this.levels.length>=4&&(active?rms>threshold:this.above>=2),rms,threshold,noiseFloor:this.floor};
 }
 /** ASR alone cannot turn digital silence or stationary hiss into local speech. */
 evidence(){
  const levels=this.frames.map(frame=>frame.rms),peak=Math.max(0,...levels);if(peak<.0002||levels.length<4)return null;
  const sorted=levels.slice().sort((a,b)=>a-b),low=sorted[Math.floor((sorted.length-1)*.2)];if(peak<Math.max(.0002,low*2.2))return null;
  const threshold=Math.max(.00008,low*1.5),supported=this.frames.filter(frame=>frame.rms>threshold);if(supported.length<3)return null;return supported[0].at;
 }
 reset(){this.frames=[];this.levels=[];this.cursor=0;this.floor=.0001;this.above=0;this.count=0;}
}
