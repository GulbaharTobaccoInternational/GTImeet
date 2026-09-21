import type {InferredSpan} from './types';
import {plainTranslation} from './translation';
export type RepairCandidate={markerIndex:number;replacement:string;evidence:string};
export type TranslationPart={text:string;sourceIndex:number|null};
export const unclearMarkers=(text:string)=>[...text.matchAll(/\[(?:unclear|inaudible|unintelligible|неразборчиво|نامفهوم|ناڅرګند|अस्पष्ट)\]|\((?:unclear|inaudible)\)/gi)].map(m=>({start:m.index!,end:m.index!+m[0].length,text:m[0]}));
const normalized=(text:string)=>text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
export function inferFromEvidence(original:string,candidates:RepairCandidate[],evidence:string[]){
 const markers=unclearMarkers(original);const accepted=new Map<number,RepairCandidate>();
 for(const candidate of candidates){if(!Number.isInteger(candidate.markerIndex)||!markers[candidate.markerIndex]||accepted.has(candidate.markerIndex))continue;const replacement=candidate.replacement.trim(),quote=candidate.evidence.trim();if(!replacement||replacement.length>120||/[<>\[\]\n]/.test(replacement)||!quote||!evidence.some(e=>normalized(e).includes(normalized(quote)))||!normalized(quote).includes(normalized(replacement)))continue;accepted.set(candidate.markerIndex,{...candidate,replacement,evidence:quote});}
 let text='',position=0;const spans:InferredSpan[]=[];
 markers.forEach((marker,index)=>{const candidate=accepted.get(index);if(!candidate)return;text+=original.slice(position,marker.start);const start=text.length;text+=candidate.replacement;spans.push({start,end:text.length,original:marker.text,evidence:candidate.evidence});position=marker.end;});text+=original.slice(position);return {text,spans};
}
export function alignedTranslation(parts:TranslationPart[],source:InferredSpan[]){
 let text='';const spans:InferredSpan[]=[],seen=new Set<number>();
 for(const part of parts){const value=plainTranslation(part.text);if(!value)continue;const prefix=text&& !/^[,.;:!?،。؟।]/.test(value)?' ':'';text+=prefix;const start=text.length;text+=value;if(part.sourceIndex!==null){if(!Number.isInteger(part.sourceIndex)||!source[part.sourceIndex]||seen.has(part.sourceIndex))throw new Error('Inferred translation alignment was incomplete.');seen.add(part.sourceIndex);spans.push({...source[part.sourceIndex],start,end:text.length});}}
 if(seen.size!==source.length)throw new Error('Inferred translation alignment was incomplete.');return {text,spans};
}
export function joinedSpans(items:{text:string;spans?:InferredSpan[]}[],separator='\n'){let offset=0;return items.flatMap((item,index)=>{const spans=(item.spans||[]).map(span=>({...span,start:span.start+offset,end:span.end+offset}));offset+=item.text.length+(index<items.length-1?separator.length:0);return spans;});}
