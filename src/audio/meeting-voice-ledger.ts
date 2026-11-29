import {phraseBoundary} from '../interpreter/phrases';
import type {CompletedCaption} from '../translation/useCaptions';

/** Already-translated text may be divided for synthesis without translating or revising it again. */
export function synthesisChunks(text:string,maxCharacters=240){
 const chunks:string[]=[];let rest=text.trim();while(rest){if(rest.length<=maxCharacters){chunks.push(rest);break;}const prefix=rest.slice(0,maxCharacters);const sentence=phraseBoundary(prefix,false,0);const end=sentence>maxCharacters/3?sentence:Math.max(prefix.lastIndexOf(' '),prefix.lastIndexOf('\n'));const boundary=end>0?end:maxCharacters;chunks.push(rest.slice(0,boundary).trim());rest=rest.slice(boundary).trim();}return chunks;
}

/** Only complete translated clauses can be spoken; already audible words cannot be revised. */
export class VoiceLedger {
 private rows=new Map<string,{source:string;text:string;units:number;final:boolean}>();
 take(event:CompletedCaption):{text:string;source?:string;revision:boolean}|null{
  const source=event.source.trim(),text=event.text.trim();if(!source||!text)return null;
  const boundary=phraseBoundary(source,event.sourceFinal||!!event.sourceComplete,0);if(!boundary)return null;
  const complete=source.slice(0,boundary).trim();const units:string[]=[];let offset=0;
  for(const match of complete.matchAll(/[.!?۔؟।。](?=\s|$)/gu)){if(match[0]==='.'&&/\d/.test(complete[(match.index||0)-1]||''))continue;const end=match.index!+1;units.push(complete.slice(offset,end).trim());offset=end;}
  if(complete.slice(offset).trim())units.push(complete.slice(offset).trim());
  const previous=this.rows.get(event.key);
  if(previous?.final||previous?.source===complete)return null;
  this.rows.set(event.key,{source:complete,text:complete===source?text:'',units:units.length,final:event.sourceFinal});
  if(previous){
   if(units.length<=previous.units)return {text:'',revision:true};
   if(complete===source&&complete.startsWith(previous.source)&&previous.text&&text.startsWith(previous.text)){const remainder=text.slice(previous.text.length).trim();return remainder?{text:remainder,revision:false}:null;}
   // Rephrasing a previous sentence must not silently discard a new approval/negation.
   // Re-translate only the new complete source clauses when no exact translated append exists.
   return {text:'',source:units.slice(previous.units).join(' '),revision:!complete.startsWith(previous.source)};
  }
  if(this.rows.size>300)this.rows.delete(this.rows.keys().next().value!);
  return complete===source?{text,revision:false}:{text:'',source:complete,revision:false};
 }
 clear(){this.rows.clear();}
}
