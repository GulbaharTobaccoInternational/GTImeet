import type {Minutes} from './types';
/** References select existing detailed decisions/actions; the short view cannot invent owners or deadlines. */
export const quickSummarySchema={type:'object',additionalProperties:false,properties:{outcome:{type:'string',maxLength:500},decisionIndexes:{type:'array',maxItems:3,items:{type:'integer',minimum:0}},actionIndexes:{type:'array',maxItems:3,items:{type:'integer',minimum:0}}},required:['outcome','decisionIndexes','actionIndexes']};
export function quickSummary(m:Minutes){
 const select=<T>(items:T[],indexes?:number[])=>[...new Set(indexes||items.map((_,i)=>i))].filter(i=>Number.isInteger(i)&&i>=0&&i<items.length).slice(0,3).map(i=>items[i]);
 return {outcome:m.quick?.outcome||m.summary,decisions:select(m.decisions,m.quick?.decisionIndexes),actions:select(m.actions,m.quick?.actionIndexes)};
}
