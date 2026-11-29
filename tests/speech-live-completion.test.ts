import {expect,it,vi} from 'vitest';
import {SpeechSession,type SpeechUpdate} from '../src/translation/speech';
import {SpeechTurns,type Recognition} from '../src/audio/speech-turns';
import type {Session} from '../shared/types';

it('publishes complete live recognition before a slow canonical correction without persisting it as final',async()=>{
 let correct!:(value:Recognition)=>void;
 const correction=new Promise<Recognition>(resolve=>{correct=resolve;});
 const updates:SpeechUpdate[]=[],session=new SpeechSession({participant:{id:'speaker'}} as Session,{} as MediaStreamTrack,update=>{updates.push(update);},()=>{},'ru');
 const turns=new SpeechTurns('connection');const turn=turns.open(1000);turns.commit(correction);turns.item('provider',true);
 const slot={id:'connection',activated:true,turns};
 (session as any).receive(slot,{type:'conversation.item.input_audio_transcription.completed',item_id:'provider',transcript:'Do not approve this order'});
 expect(updates).toHaveLength(1);expect(updates[0]).toMatchObject({id:turn.id,text:'Do not approve this order',final:false,utteranceComplete:true});
 expect(updates[0].timing?.transcriptionCompletedAt).toBeGreaterThan(0);
 correct({text:'Do not approve this order.',language:'ru'});
 await vi.waitFor(()=>expect(updates).toHaveLength(2));
 expect(updates[1]).toMatchObject({id:turn.id,text:'Do not approve this order.',final:true});
 expect(turns.pending).toHaveLength(0);
});
