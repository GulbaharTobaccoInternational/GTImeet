import type {Caption,Segment} from './types';
import {joinedSpans} from './inference';
/** Turns are contiguous runs in the canonical chronological stream, never all speech by one person. */
export function speakerRuns<T>(items:T[],speaker:(item:T)=>string):T[][]{const runs:T[][]=[];for(const item of items){const last=runs.at(-1);if(last&&speaker(last[0])===speaker(item))last.push(item);else runs.push([item]);}return runs;}
export type CaptionTurn=Caption&{last_id:string;chunks:Caption[];closed:boolean};
const captionBoundary=(item:Caption)=>`${item.participantId}:${item.messageType||'spoken'}:${!!item.excluded}:${!!item.translationPaused}`;
function captionTurn(chunks:Caption[],closed:boolean):CaptionTurn{return {...chunks[0],last_id:chunks.at(-1)!.id,original:chunks.map(x=>x.original).join('\n'),text:chunks.map(x=>x.text).filter(Boolean).join('\n'),spans:joinedSpans(chunks.filter(x=>x.text)),final:chunks.every(x=>x.final),pending:chunks.some(x=>x.pending||!x.final),updatedAt:Math.max(...chunks.map(x=>x.updatedAt)),chunks,closed};}
export function captionTurns(items:Caption[]):CaptionTurn[]{const runs=speakerRuns(items,captionBoundary);return runs.map((chunks,index)=>captionTurn(chunks,index<runs.length-1));}
const timingFields=['audioCapturedAt','audioReceivedAt','transcriptionPartialAt','transcriptionCompletedAt','transcriptionFinalAt','transcriptionUsableAt','publishedAt','receivedAt'] as const;
function sameCaption(a:Caption,b:Caption){return a===b||a.id===b.id&&a.participantId===b.participantId&&a.speaker===b.speaker&&a.original===b.original&&a.text===b.text&&a.language===b.language&&a.sourceLanguage===b.sourceLanguage&&a.final===b.final&&a.at===b.at&&a.updatedAt===b.updatedAt&&a.pending===b.pending&&a.requestId===b.requestId&&a.translationPaused===b.translationPaused&&a.excluded===b.excluded&&a.messageType===b.messageType&&a.delivery===b.delivery&&a.translationError===b.translationError&&(a.spans?.length||0)===(b.spans?.length||0)&&(!a.spans||a.spans.every((span,i)=>{const other=b.spans![i];return span.start===other.start&&span.end===other.end&&span.original===other.original&&span.evidence===other.evidence;}))&&(a.timing===b.timing||timingFields.every(key=>a.timing?.[key]===b.timing?.[key]));}
function immutableCaption(chunk:Caption):Caption{
 if(Object.isFrozen(chunk)&&(!chunk.spans||Object.isFrozen(chunk.spans)&&chunk.spans.every(Object.isFrozen))&&(!chunk.timing||Object.isFrozen(chunk.timing)))return chunk;
 const snapshot={...chunk,...(chunk.spans?{spans:chunk.spans.map(span=>Object.freeze({...span}))}:{}),...(chunk.timing?{timing:Object.freeze({...chunk.timing})}:{})};if(snapshot.spans)Object.freeze(snapshot.spans);return Object.freeze(snapshot);
}
/** Closed history keeps its identity across live tokens. Cache owned snapshots, never mutable inputs. */
export function createCaptionTurnProjector(){
 let previous:CaptionTurn[]=[];
 return (items:Caption[]):CaptionTurn[]=>{
  const runs=speakerRuns(items,captionBoundary),byFirst=new Map(previous.map(turn=>[`${turn.participantId}:${turn.id}`,turn]));
  const next=runs.map((chunks,index)=>{const prior=byFirst.get(`${chunks[0].participantId}:${chunks[0].id}`),closed=index<runs.length-1;if(prior&&prior.closed===closed&&prior.chunks.length===chunks.length&&chunks.every((chunk,i)=>sameCaption(chunk,prior.chunks[i])))return prior;const turn=captionTurn(chunks.map(immutableCaption),closed);Object.freeze(turn.chunks);if(turn.spans)Object.freeze(turn.spans);return Object.freeze(turn);});
  if(next.length===previous.length&&next.every((turn,index)=>turn===previous[index]))return previous;
  previous=next;return next;
 };
}
export function transcriptTurns(items:Segment[]):(Segment&{last_id:string})[]{return speakerRuns(items,x=>`${x.participant_id}:${x.message_type||'spoken'}`).map(chunks=>({...chunks[0],last_id:chunks.at(-1)!.id,original:chunks.map(x=>x.original).join('\n'),display_original:chunks.map(x=>x.display_original||x.original).join('\n'),inferred_spans:joinedSpans(chunks.map(x=>({text:x.display_original||x.original,spans:x.inferred_spans}))),translation_spans:Object.fromEntries([...new Set(chunks.flatMap(x=>Object.keys(x.translations)))].map(lang=>[lang,joinedSpans(chunks.filter(x=>x.translations[lang]).map(x=>({text:x.translations[lang],spans:x.translation_spans?.[lang]})))])),translations:Object.fromEntries([...new Set(chunks.flatMap(x=>Object.keys(x.translations)))].map(lang=>[lang,chunks.map(x=>x.translations[lang]||'').filter(Boolean).join('\n')]))}));}
export type TurnTranslation={first_id:string;last_id:string;language:string;text:string};
