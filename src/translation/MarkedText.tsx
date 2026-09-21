import {Fragment,useState} from 'react';
import type {InferredSpan} from '../../shared/types';
export const inferenceNotice='Inferred from conversation context — audio was unclear.';
/** Render text nodes only. The highlight is precisely the validated inferred range. */
export function MarkedText({text,spans=[]}:{text:string;spans?:InferredSpan[]}){
 const [open,setOpen]=useState<number|null>(null);let at=0;
 return <>{spans.filter(s=>Number.isInteger(s.start)&&Number.isInteger(s.end)&&s.start>=0&&s.end>s.start&&s.end<=text.length).sort((a,b)=>a.start-b.start).map((span,i)=>{if(span.start<at)return null;const before=text.slice(at,span.start);at=span.end;return <Fragment key={`${span.start}:${span.end}`} >{before}<span className="inferred-word" role="button" tabIndex={0} title={inferenceNotice} aria-label={`${text.slice(span.start,span.end)}. ${inferenceNotice}`} aria-expanded={open===i} onClick={()=>setOpen(open===i?null:i)} onBlur={()=>setOpen(null)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setOpen(open===i?null:i)}else if(e.key==='Escape')setOpen(null)}}>{text.slice(span.start,span.end)}{open===i&&<span className="inference-tooltip" role="tooltip">{inferenceNotice}</span>}</span></Fragment>})}{text.slice(at)}</>;
}
