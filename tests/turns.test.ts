import {describe,it,expect} from 'vitest';
import {captionTurns,transcriptTurns} from '../shared/turns';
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
