import type {Participant} from '../../shared/types';
const accents=[
 {accent:'#abc7e8',tint:'#abc7e81a'}, // muted blue
 {accent:'#b2cbb6',tint:'#b2cbb61a'}, // sage
 {accent:'#dbc397',tint:'#dbc3971a'}, // amber
 {accent:'#c8b8dd',tint:'#c8b8dd1a'}, // lavender
 {accent:'#d9b2b3',tint:'#d9b2b31a'}, // rose
 {accent:'#a4cdcd',tint:'#a4cdcd1a'}, // teal
 {accent:'#d9bfae',tint:'#d9bfae1a'}, // clay
 {accent:'#bbc2e5',tint:'#bbc2e51a'}, // periwinkle
];
export function participantColors(participants:Participant[]){
 // Retained meeting members, including those who have left, keep their join order.
 const ordered=[...participants].sort((a,b)=>a.joined_at.localeCompare(b.joined_at)||a.id.localeCompare(b.id));
 return Object.fromEntries(ordered.map((p,i)=>[p.id,accents[i%accents.length]]));
}
export const neutralParticipantColor={accent:'#b9c3d2',tint:'#b9c3d21a'};
