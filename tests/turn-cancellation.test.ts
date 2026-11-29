import {beforeEach,expect,it,vi} from 'vitest';
import type {Env} from '../server/services';
const fake=vi.hoisted(()=>({query:vi.fn(),rows:vi.fn(),openai:vi.fn(),save:vi.fn()}));
vi.mock('../server/services',()=>({
 db:()=>({from:()=>{const q:any={maybeSingle:fake.query,upsert:fake.save};for(const key of ['select','eq'])q[key]=()=>q;return q;}}),
 ensure:(value:unknown,error:unknown)=>{if(error)throw Error('database unavailable');return value;},
 transcriptRows:fake.rows,openai:fake.openai,outputText:()=>'',
}));
vi.mock('../server/inference',()=>({translateInferred:vi.fn()}));
import {translateTurn} from '../server/turn-translation';
const input={firstId:'A:1',lastId:'A:2',target:'en'};
const rows=[1,2].map(n=>({id:`A:${n}`,participant_id:'A',language:'ru',original:'Тест',translations:{}}));
beforeEach(()=>{vi.clearAllMocks();fake.query.mockResolvedValue({data:null});fake.rows.mockResolvedValue({data:rows});});
it('does not start persistence reads or AI after the viewer cancels',async()=>{
 const controller=new AbortController();controller.abort();
 await expect(translateTurn({} as Env,'meeting',input,controller.signal)).rejects.toMatchObject({name:'AbortError'});
 expect(fake.query).not.toHaveBeenCalled();expect(fake.openai).not.toHaveBeenCalled();
});
it('does not begin inference if OFF arrives while the transcript is loading',async()=>{
 const controller=new AbortController();fake.rows.mockImplementation(async()=>{controller.abort();return {data:rows};});
 await expect(translateTurn({} as Env,'meeting',input,controller.signal)).rejects.toMatchObject({name:'AbortError'});
 expect(fake.openai).not.toHaveBeenCalled();expect(fake.save).not.toHaveBeenCalled();
});
it('propagates OFF to an already-running provider request',async()=>{
 const controller=new AbortController();fake.openai.mockImplementation((_e,_path,_body,signal:AbortSignal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true})));
 const pending=translateTurn({} as Env,'meeting',input,controller.signal);
 const rejected=expect(pending).rejects.toMatchObject({name:'AbortError'});
 await vi.waitFor(()=>expect(fake.openai).toHaveBeenCalled());controller.abort();await rejected;
 expect(fake.save).not.toHaveBeenCalled();
});
