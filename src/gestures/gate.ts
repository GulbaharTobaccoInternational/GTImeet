export type Gesture='Thumb_Up'|'Thumb_Down'|'Open_Palm'|'None';
export type GestureAction='up'|'down'|'raise'|'lower';
/** A held pose is latched until a deliberate release, even after the cooldown expires. */
export class GestureGate {
 private pose:Gesture='None';private since=0;private lastAt=0;private latched=false;private releasedAt=0;private lastFire=-Infinity;private raised=false;private suppressPalm=false;private lastTrusted=-Infinity;
 manualLower(){this.raised=false;this.suppressPalm=true;}
 update(pose:Gesture,score:number,at:number):GestureAction[]{
  const actions:GestureAction[]=[];const threshold=pose==='Open_Palm'?.6:.7;if(pose!=='None'&&score<threshold){if(at-this.lastTrusted<=300)return actions;pose='None';}else if(pose!=='None')this.lastTrusted=at;
  if(at-this.lastAt>650){this.pose='None';this.since=at;}this.lastAt=at;
  if(pose!==this.pose){this.pose=pose;this.since=at;}
  if(pose==='None'){
   if(!this.releasedAt)this.releasedAt=at;
   if(at-this.releasedAt>=700){this.latched=false;this.suppressPalm=false;}
   if(this.raised&&at-this.releasedAt>=1800){this.raised=false;actions.push('lower');}
   return actions;
  }
  this.releasedAt=0;
  if(at-this.since<800)return actions;
  if(pose==='Open_Palm'){if(!this.raised&&!this.suppressPalm){this.raised=true;actions.push('raise');}return actions;}
  if(this.raised){this.raised=false;actions.push('lower');}
  if(!this.latched&&at-this.lastFire>=2500){this.latched=true;this.lastFire=at;actions.push(pose==='Thumb_Up'?'up':'down');}
  return actions;
 }
}
