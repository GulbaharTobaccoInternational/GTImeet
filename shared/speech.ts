import {languages} from './types';
export function speechOptions(code='auto'){const label=languages.find(l=>l.code===code)?.name;const hint=code==='fa-AF'?'fa':code;return {prompt:`A marketing and design review${label?` spoken in ${label}`:''}, discussing logos, packaging artwork, print colours and suppliers. Transcribe only words actually spoken. If words cannot be heard clearly, use [unclear] rather than guessing.`,...(!['auto','ps','uz'].includes(hint)?{languages:[hint]}:{})};}
/** File-accuracy hints are restricted to the meeting vocabulary verified against a spoken-people control. */
export function finalSpeechOptions(code='auto'){return {...speechOptions(code),keywords:code==='hi'?['लोगो','logo','packaging']:[]};}
/** Keep declared variants that the provider cannot distinguish; never turn a useful hint into auto. */
export function canonicalSpeechLanguage(declared:string,detected?:string){return ['ps','fa-AF'].includes(declared)||!detected||detected==='auto'?declared:detected;}
export function wavFromSamples(chunks:Float32Array[],rate:number):ArrayBuffer{const count=chunks.reduce((n,c)=>n+c.length,0);const buffer=new ArrayBuffer(44+count*2);const view=new DataView(buffer);const text=(at:number,value:string)=>{for(let i=0;i<value.length;i++)view.setUint8(at+i,value.charCodeAt(i))};text(0,'RIFF');view.setUint32(4,36+count*2,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);text(36,'data');view.setUint32(40,count*2,true);let i=44;for(const chunk of chunks)for(const sample of chunk){const s=Math.max(-1,Math.min(1,sample));view.setInt16(i,s<0?s*32768:s*32767,true);i+=2;}return buffer;}
/** Provider billing failures require account action, not a reconnect loop. */
export function speechFailure(error:{type?:string;code?:string;message?:string}){
 const exhausted=error.type==='insufficient_quota'||['credit_balance_exhausted','insufficient_quota'].includes(error.code||'');
 return {retryable:!exhausted,message:exhausted?'Live translation is paused: the translation service is out of API credits. Add credits, then rejoin.':error.message||'The speech provider reported an error.'};
}
