import {afterEach,expect,it,vi} from 'vitest';
import {deltaBatcher} from '../server/delta-batcher';
afterEach(()=>vi.useRealTimers());
it('renders the first token immediately and preserves all following words when coalesced',()=>{vi.useFakeTimers();const write=vi.fn(),batch=deltaBatcher(write);batch.push('Increase');expect(write).toHaveBeenCalledWith('Increase',true);batch.push(' the');batch.push(' logo');vi.advanceTimersByTime(39);expect(write).toHaveBeenCalledTimes(1);vi.advanceTimersByTime(1);expect(write).toHaveBeenLastCalledWith(' the logo',false);batch.push(' by fifteen percent.');batch.flush();expect(write.mock.calls.map(c=>c[0]).join('')).toBe('Increase the logo by fifteen percent.');});
it('cancels queued tokens without writing into a closed or replaced stream',()=>{vi.useFakeTimers();const write=vi.fn(),batch=deltaBatcher(write);batch.push('Old');batch.push(' target');batch.cancel();vi.advanceTimersByTime(100);expect(write).toHaveBeenCalledTimes(1);});
