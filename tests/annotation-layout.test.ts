import {describe,it,expect} from 'vitest';
import {layoutNote,noteStyle} from '../src/presentation/annotation-layout';
import {participantColors} from '../src/translation/participant-colors';
import type {Participant} from '../shared/types';
describe('annotation wrapping',()=>{
 const measure=(text:string)=>[...text].reduce((w,c)=>w+(c==='i'?4:c==='W'?20:12),0);
 it('sizes short text by font metrics and wraps long text without losing words',()=>{
  const hello=layoutNote('Hello',measure);
  expect(hello.lines).toEqual(['Hello']);expect(hello.width).toBe(measure('Hello')+2*noteStyle.paddingX);
  const text='Please move the logo slightly upward and keep the product size unchanged.';
  const long=layoutNote(text,measure);expect(long.lines.length).toBeGreaterThan(1);expect(long.lines.join(' ')).toBe(text);
  expect(long.lines.every(l=>measure(l)<=noteStyle.maxWidth-2*noteStyle.paddingX)).toBe(true);
 });
 it('preserves paragraphs and wraps an unbroken word instead of compressing it',()=>{
  const text='W'.repeat(80);const box=layoutNote(`${text}\nHello`,measure);expect(box.lines.slice(0,-1).join('')).toBe(text);expect(box.lines.at(-1)).toBe('Hello');expect(box.width).toBeLessThanOrEqual(noteStyle.maxWidth);
 });
});
it('speaker colors survive roster response reordering, departure and later joins',()=>{
 const a={id:'a',joined_at:'2026-09-20T10:00:00Z'} as Participant,b={id:'b',joined_at:'2026-09-20T10:01:00Z'} as Participant,c={id:'c',joined_at:'2026-09-20T10:02:00Z'} as Participant;
 const initial=participantColors([b,a]);expect(initial.a).not.toEqual(initial.b);expect(participantColors([c,b,a]).a).toEqual(initial.a);expect(participantColors([a,b,c]).b).toEqual(initial.b);
});
