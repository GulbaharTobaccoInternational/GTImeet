import {useMemo} from 'react';
import type {Annotation,Point} from '../../shared/types';
import {pathData} from './document';
import {annotationWidth,measureNote,noteStyle} from './annotation-layout';
function TextNote({annotation:a,x,y}:{annotation:Annotation;x:number;y:number}) {
  const box=useMemo(()=>measureNote(a.text||''),[a.text]);
  return <><rect x={x} y={y} width={box.width} height={box.height} rx={noteStyle.radius} fill="#fffdf7" stroke={a.color} strokeWidth="1.5"/>
    <text x={x+noteStyle.paddingX} y={y+noteStyle.paddingY} fontFamily={noteStyle.fontFamily} fontSize={noteStyle.fontSize} fontWeight="400" fill="#26314b" stroke="none" direction="auto" aria-label={a.text}>
      {box.lines.map((line,i)=><tspan key={i} x={x+noteStyle.paddingX} y={y+noteStyle.paddingY+noteStyle.fontSize+i*noteStyle.lineHeight}>{line}{i<box.lines.length-1?' ':''}</tspan>)}
    </text></>;
}
export function AnnotationLayer({annotations,pointer,selected,onSelect,aspectRatio}:{annotations:Annotation[];pointer:Point|null;selected:string|null;onSelect:(id:string)=>void;aspectRatio:number}) {
  const w=annotationWidth,h=w/aspectRatio;
  // Match the document's aspect ratio so every glyph and marker scales uniformly.
  return <svg className="annotation-layer" viewBox={`0 0 ${w} ${h}`} aria-label="Shared annotations">
    {annotations.map((a,index)=>{const first=a.points[0],last=a.points.at(-1)!,x=first.x*w,y=first.y*h;return <g key={a.id} data-annotation-id={a.id} data-kind={a.kind} onClick={e=>{e.stopPropagation();onSelect(a.id)}} stroke={a.color} fill="none" strokeWidth={selected===a.id?5:3} strokeLinecap="round" strokeLinejoin="round" className={selected===a.id?'annotation-selected':''}>
      {a.kind==='draw'?<path d={pathData(a.points,w,h)} vectorEffect="non-scaling-stroke"/>:
      a.kind==='ellipse'?<ellipse cx={(first.x+last.x)*w/2} cy={(first.y+last.y)*h/2} rx={Math.abs(last.x-first.x)*w/2} ry={Math.abs(last.y-first.y)*h/2} vectorEffect="non-scaling-stroke"/>:
      a.kind==='arrow'?<><defs><marker id={`arrow-${a.id}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M 0 0 L 10 5 L 0 10" fill={a.color} stroke="none"/></marker></defs><path d={pathData([first,last],w,h)} markerEnd={`url(#arrow-${a.id})`} vectorEffect="non-scaling-stroke"/></>:
      a.kind==='pin'?<><circle cx={x} cy={y} r="15" fill={a.color} stroke="white" strokeWidth="2"/><text x={x} y={y+6} textAnchor="middle" fontFamily={noteStyle.fontFamily} fontSize="21" stroke="none" fill="white">{index+1}</text></>:
      <TextNote annotation={a} x={x} y={y}/>}</g>})}
    {pointer&&<g className="laser-pointer"><circle cx={pointer.x*w} cy={pointer.y*h} r="14" fill="#ff405c33"/><circle cx={pointer.x*w} cy={pointer.y*h} r="5" fill="#ff405c" stroke="white" strokeWidth="2"/></g>}
  </svg>;
}
