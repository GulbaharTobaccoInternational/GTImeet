import type {SpeechTiming} from '../../shared/types';
export type Recognition={text:string;language?:string}|null;
export type AudioTurn={id:string;providerId?:string;partial:string;timing:SpeechTiming;correction?:Promise<Recognition>;committed:boolean;finalized:boolean;completion?:Promise<void>};
/** Local audio owns identity; late provider events and recovery refer to that same turn. */
export class SpeechTurns {
 current?:AudioTurn;readonly turns=new Set<AudioTurn>();private byProvider=new Map<string,AudioTurn>();private awaiting:AudioTurn[]=[];
 constructor(private sessionId:string){}
 open(at=Date.now()){if(!this.current){this.current={id:`${this.sessionId}:${crypto.randomUUID()}`,partial:'',timing:{audioCapturedAt:at,audioReceivedAt:at},committed:false,finalized:false};this.turns.add(this.current);}return this.current;}
 commit(correction:Promise<Recognition>){const turn=this.open();turn.correction=correction;turn.committed=true;this.awaiting.push(turn);this.current=undefined;return turn;}
 item(providerId:string,committed=false){let turn=this.byProvider.get(providerId);if(!turn){turn=this.awaiting.find(t=>!t.providerId)||this.open();turn.providerId=providerId;this.byProvider.set(providerId,turn);}if(committed)this.awaiting=this.awaiting.filter(t=>t!==turn);return turn;}
 finish(turn:AudioTurn){if(turn.finalized)return false;turn.finalized=true;const finished=[...this.turns].filter(t=>t.finalized);for(const old of finished.slice(0,-256)){this.turns.delete(old);if(old.providerId)this.byProvider.delete(old.providerId);}return true;}
 get pending(){return [...this.turns].filter(t=>t.committed&&!t.finalized);}
}
