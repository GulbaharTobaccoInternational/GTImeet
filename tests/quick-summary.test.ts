import{expect,it}from'vitest';
import{quickSummary}from'../shared/quick-summary';
import type{Minutes}from'../shared/types';
const m={summary:'Review remains open.',decisions:['Blue is approved.','Quantity is not approved.'],actions:[{task:'Send 3 samples',owner:'Sara',deadline:'October 12'}]} as Minutes;
it('preserves the exact confirmed action, owner and deadline from detailed minutes',()=>{const quick=quickSummary({...m,quick:{outcome:'Blue approved; quantity unresolved.',decisionIndexes:[1,0],actionIndexes:[0]}});expect(quick.actions).toEqual(m.actions);expect(quick.decisions).toEqual([...m.decisions].reverse());expect(m.summary).toBe('Review remains open.');});
it('cannot select nonexistent commitments, duplicate an action, or exceed three decisions',()=>{const result=quickSummary({...m,quick:{outcome:m.summary,decisionIndexes:[0,99,-1,0],actionIndexes:[0,3,0]}});expect(result.actions).toEqual(m.actions);expect(result.decisions).toEqual([m.decisions[0]]);});
it('keeps old saved minutes readable without regenerating or altering their contents',()=>{const before=structuredClone(m);expect(quickSummary(m)).toEqual({outcome:m.summary,decisions:m.decisions,actions:m.actions});expect(m).toEqual(before);});
it('does not create actions or decisions for a discussion with no commitments',()=>expect(quickSummary({...m,decisions:[],actions:[]})).toEqual({outcome:m.summary,decisions:[],actions:[]}));
