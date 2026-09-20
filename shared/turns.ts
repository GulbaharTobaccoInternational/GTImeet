import type {Caption,Segment} from './types';
/** Turns are contiguous runs in the canonical chronological stream, never all speech by one person. */
export function speakerRuns<T>(items:T[],speaker:(item:T)=>string):T[][]{const runs:T[][]=[];for(const item of items){const last=runs.at(-1);if(last&&speaker(last[0])===speaker(item))last.push(item);else runs.push([item]);}return runs;}
export type CaptionTurn=Caption&{chunks:Caption[];closed:boolean};
export function captionTurns(items:Caption[]):CaptionTurn[]{const runs=speakerRuns(items,x=>x.participantId);return runs.map((chunks,index)=>({...chunks[0],last_id:chunks.at(-1)!.id,original:chunks.map(x=>x.original).join('\n'),text:chunks.map(x=>x.text).filter(Boolean).join('\n'),final:chunks.every(x=>x.final),pending:chunks.some(x=>x.pending||!x.final),updatedAt:Math.max(...chunks.map(x=>x.updatedAt)),chunks,closed:index<runs.length-1}));}
export function transcriptTurns(items:Segment[]):(Segment&{last_id:string})[]{return speakerRuns(items,x=>x.participant_id).map(chunks=>({...chunks[0],last_id:chunks.at(-1)!.id,original:chunks.map(x=>x.original).join('\n'),translations:Object.fromEntries([...new Set(chunks.flatMap(x=>Object.keys(x.translations)))].map(lang=>[lang,chunks.map(x=>x.translations[lang]||'').filter(Boolean).join('\n')]))}));}
export type TurnTranslation={first_id:string;last_id:string;language:string;text:string};
