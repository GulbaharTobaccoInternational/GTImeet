import {expect,it} from 'vitest';
import {phraseBoundary} from '../src/interpreter/phrases';
it('releases complete short sentences without a length threshold',()=>expect(phraseBoundary('No.',false,50)).toBe(3));
it('does not mistake a decimal for a finished phrase',()=>expect(phraseBoundary('The increase is 15.5',false,100)).toBe(0));
it('holds incomplete grammar even after a delay because a later negation cannot retract spoken audio',()=>{expect(phraseBoundary('The blue colour is',false,5000)).toBe(0);expect(phraseBoundary('Please increase the logo by fifteen',false,5000)).toBe(0);});
it('drains the final short remainder and preserves negation',()=>{const text='is not approved.';expect(text.slice(0,phraseBoundary(text,true,0))).toBe(text);});
