import {describe,it,expect} from 'vitest';
import {GestureGate,type Gesture} from '../src/gestures/gate';
function frames(gate:GestureGate,pose:Gesture,start:number,duration:number,score=.99){const actions=[];for(let at=start;at<=start+duration;at+=200)actions.push(...gate.update(pose,score,at));return actions;}
describe('Deliberate camera participation',()=>{
 it('fires a held thumb once, including well beyond cooldown',()=>{const gate=new GestureGate();expect(frames(gate,'Thumb_Up',1000,10000)).toEqual(['up']);expect(frames(gate,'None',11200,1000)).toEqual([]);expect(frames(gate,'Thumb_Up',12400,1000)).toEqual(['up']);});
 it('ignores low confidence and fleeting poses',()=>{const gate=new GestureGate();expect(frames(gate,'Thumb_Down',1000,600)).toEqual([]);expect(frames(gate,'None',1800,1000)).toEqual([]);expect(frames(gate,'Thumb_Down',3000,2000,.69)).toEqual([]);expect(frames(gate,'Thumb_Down',5200,1000)).toEqual(['down']);});
 it('persists raised hands through brief gaps, then lowers stably',()=>{const gate=new GestureGate();expect(frames(gate,'Open_Palm',1000,2000)).toEqual(['raise']);expect(frames(gate,'None',3200,400)).toEqual([]);expect(frames(gate,'Open_Palm',3800,2000)).toEqual([]);expect(frames(gate,'None',6000,2000)).toEqual(['lower']);});
 it('manual cancellation requires releasing the held palm before raising again',()=>{const gate=new GestureGate();frames(gate,'Open_Palm',1000,1200);gate.manualLower();expect(frames(gate,'Open_Palm',2400,3000)).toEqual([]);frames(gate,'None',5600,1000);expect(frames(gate,'Open_Palm',6800,1000)).toEqual(['raise']);});
});
