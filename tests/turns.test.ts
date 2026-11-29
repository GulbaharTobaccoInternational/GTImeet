import {describe,it,expect} from 'vitest';
import {captionTurns,createCaptionTurnProjector,transcriptTurns} from '../shared/turns';
import type {Caption,Segment} from '../shared/types';
const chunk=(id:string,pid='a',final=true):Caption=>({id,participantId:pid,speaker:pid,original:id,text:id,language:'en',final,at:1,updatedAt:1});
describe('Canonical speaker turns',()=>{
 it('appends consecutive same-speaker chunks and starts a new block after an interruption',()=>{const turns=captionTurns([chunk('1'),chunk('2'),chunk('3','b'),chunk('4')]);expect(turns.map(x=>x.chunks.length)).toEqual([2,1,1]);expect(turns.map(x=>x.closed)).toEqual([true,true,false]);expect(turns[0].text).toBe('1\n2')});
 it('preserves finalized chunks when the live interim grows',()=>{const turns=captionTurns([chunk('stable'),chunk('growing','a',false)]);expect(turns).toHaveLength(1);expect(turns[0]).toMatchObject({text:'stable\ngrowing',pending:true,final:false});expect(turns[0].chunks[0].final).toBe(true)});
 it('groups saved canonical chunks using the same boundaries',()=>{const rows=[['1','a'],['2','a'],['3','b'],['4','a']].map(([id,participant_id])=>({id,participant_id,original:id,translations:{en:id}} as Segment));expect(transcriptTurns(rows).map(x=>x.original)).toEqual(['1\n2','3','4'])});
});
it('separates typed messages from speech without fragmenting continuous speech',()=>{const input=[chunk('1'),chunk('2'),{...chunk('3'),messageType:'typed' as const},chunk('4')];expect(captionTurns(input).map(x=>x.chunks.length)).toEqual([2,1,1]);});

it('keeps OFF speech out of retained history and resumes as a fresh caption turn',()=>{
 const history={...chunk('history'),translationPaused:true,pending:false};
 const off={...chunk('off'),text:'',excluded:true,translationPaused:true,pending:false};
 const fresh=chunk('fresh');const turns=captionTurns([history,off,fresh]);
 expect(turns.filter(t=>!t.excluded).map(t=>t.text)).toEqual(['history','fresh']);
 expect(turns.some(t=>t.pending)).toBe(false);
});

describe('Immutable history projection',()=>{
 it('reuses unchanged turn objects when only the live speaker changes',()=>{
  const project=createCaptionTurnProjector(),input=[chunk('1'),chunk('2'),chunk('3','b'),chunk('4','b',false)];
  const before=project(input),after=project(input.map(row=>({...row,...(row.id==='4'?{text:'growing live words'}:{})})));
  expect(after[0]).toBe(before[0]);expect(after[1]).not.toBe(before[1]);expect(after).toEqual(captionTurns(input.map(row=>({...row,...(row.id==='4'?{text:'growing live words'}:{})}))));
  expect(project(input.map(row=>({...row,...(row.id==='4'?{text:'growing live words'}:{})})))).toBe(after);
 });
 it('does not retain mutable caption, annotation or timing inputs in the cache',()=>{
  const project=createCaptionTurnProjector(),input=[{...chunk('1'),spans:[{start:0,end:1,original:'?',evidence:'first'}],timing:{audioCapturedAt:10}},chunk('2','b')];
  const before=project(input);
  input[0].text='corrected';input[0].spans![0].evidence='second';input[0].timing!.audioCapturedAt=20;
  const after=project(input);expect(after[0]).not.toBe(before[0]);expect(before[0].chunks[0]).toMatchObject({text:'1',spans:[{evidence:'first'}],timing:{audioCapturedAt:10}});expect(after[0].chunks[0]).toMatchObject({text:'corrected',spans:[{evidence:'second'}],timing:{audioCapturedAt:20}});
 });
 it('copies nested data when a caller only shallow-freezes the caption',()=>{
  const project=createCaptionTurnProjector(),timing={audioCapturedAt:10},input=[Object.freeze({...chunk('1'),timing})];const before=project(input);timing.audioCapturedAt=20;const after=project(input);expect(after[0]).not.toBe(before[0]);expect(before[0].timing?.audioCapturedAt).toBe(10);expect(after[0].timing?.audioCapturedAt).toBe(20);
 });
 it('updates closed boundaries and original corrections without erasing history',()=>{
  const project=createCaptionTurnProjector(),first=project([chunk('1'),chunk('2')]);
  const second=project([chunk('1'),{...chunk('2'),original:'corrected original'},chunk('3','b')]);
  expect(first[0].closed).toBe(false);expect(second[0].closed).toBe(true);expect(second[0].original).toBe('1\ncorrected original');expect(second.flatMap(turn=>turn.chunks)).toHaveLength(3);
 });
});
