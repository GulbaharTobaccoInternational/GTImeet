import type {CSSProperties} from 'react';
import type {Participant} from '../../shared/types';
const values=[
 ['#7EA8F8','#D9E5FF','#315da7'],['#87C7A2','#DCF3E5','#286a46'],
 ['#D6AE70','#F5E6CB','#805c25'],['#B19AE8','#E8DFFD','#695094'],
 ['#D9918A','#F7DEDB','#934d47'],['#79C4CA','#D7F0F2','#286b72'],
 ['#CDA086','#F0E0D6','#80583e'],['#A6ADD9','#E0E4F5','#515f95'],
];
const accents=values.map(([accent,text,lightAccent])=>({accent,text,tint:`${accent}14`,activeTint:`${accent}21`,lightAccent,lightText:lightAccent,lightTint:`${accent}14`}));
export type ParticipantColor=typeof accents[number];
export function participantColors(participants:Participant[]){const ordered=[...participants].sort((a,b)=>a.joined_at.localeCompare(b.joined_at)||a.id.localeCompare(b.id));return Object.fromEntries(ordered.map((p,i)=>[p.id,accents[i%accents.length]]));}
export const neutralParticipantColor:ParticipantColor={accent:'#b9c3d2',text:'#e5e9ef',tint:'#b9c3d214',activeTint:'#b9c3d221',lightAccent:'#515f70',lightText:'#394656',lightTint:'#b9c3d214'};
export function participantStyle(color=neutralParticipantColor,light=false):CSSProperties{return {'--speaker-accent':light?color.lightAccent:color.accent,'--speaker-text':light?color.lightText:color.text,'--speaker-tint':light?color.lightTint:color.tint,'--speaker-active-tint':color.activeTint} as CSSProperties;}
