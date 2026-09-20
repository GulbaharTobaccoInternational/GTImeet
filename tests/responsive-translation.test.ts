import {describe,expect,it} from 'vitest';
import {captionTail,snapSheet,translationLayout} from '../src/translation/sheet';

describe('Translation layouts and touch gestures',()=>{
 it('uses sheets on portrait phones and a side panel only when width permits',()=>{
  for(const [w,h] of [[390,844],[430,932],[412,915],[667,375],[820,1180]])expect(translationLayout(w,h)).toBe('sheet');
  for(const [w,h] of [[844,390],[932,430],[1024,768],[1440,980]])expect(translationLayout(w,h)).toBe('side');
 });
 it('settles drags at collapsed, 40 percent or 80 percent of the available call area',()=>{
  for(const usable of [240,520,700]){
   expect(snapSheet(usable*.05,usable)).toBe('collapsed');
   expect(snapSheet(usable*.35,usable)).toBe('partial');
   expect(snapSheet(usable*.72,usable)).toBe('expanded');
   expect(snapSheet(usable*.4,usable,1)).toBe('expanded');
   expect(snapSheet(usable*.4,usable,-1)).toBe('collapsed');
  }
 });
 it('shows the most recent speech instead of the beginning of a growing speaker turn',()=>{
  const words='Earlier discussion. '.repeat(30)+'Please move the logo to the right.';
  expect(captionTail(words)).toMatch(/Please move the logo to the right\.$/);
  expect(captionTail(words).length).toBeLessThanOrEqual(111);
  expect(captionTail('  Hello\n\nworld  ')).toBe('Hello world');
  expect(captionTail('这是最新的翻译。'.repeat(30)).length).toBeLessThanOrEqual(111);
 });
});

import {speechFailure} from '../shared/speech';
it('keeps provider credit exhaustion actionable while connection errors remain retryable',()=>{
 expect(speechFailure({type:'insufficient_quota',code:'credit_balance_exhausted'})).toMatchObject({retryable:false,message:expect.stringContaining('out of API credits')});
 expect(speechFailure({code:'rate_limit_exceeded',message:'Try again shortly.'})).toEqual({retryable:true,message:'Try again shortly.'});
});
