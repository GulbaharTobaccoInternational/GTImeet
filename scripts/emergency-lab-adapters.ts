import {CaptionEngine,type Translator,type SpeechEvent,type CompletedCaption} from '../.local/emergency-2026-11-29/baseline/src/translation/caption-engine';
import {CaptionEngine as IntegratedCaptionEngine} from '../src/translation/caption-engine';
export type LabAdapterContext={targetLanguage:string;translate:Translator;render:(rows:{id:string;text:string;original?:string;requestId?:string}[])=>void;event:(stage:string,detail?:Record<string,unknown>)=>void;completed:(caption:CompletedCaption)=>void};
export type LabAdapter={receive:(speech:SpeechEvent)=>void;stop:()=>void};
export type LabAdapterFactory=(context:LabAdapterContext)=>LabAdapter;
/** Register isolated candidates here or through window.emergencyLab.registerAdapter. */
export const adapters:Record<string,LabAdapterFactory>={baseline:context=>{const engine=new CaptionEngine(context.targetLanguage,context.translate,(rows,error)=>{context.render(rows);if(error)context.event('caption_error',{error});},true,context.completed);return {receive:speech=>engine.receive(speech),stop:()=>engine.dispose()};}};
adapters['integrated-boundary']=context=>{const engine=new IntegratedCaptionEngine(context.targetLanguage,context.translate,(rows,error)=>{context.render(rows);if(error)context.event('caption_error',{error});},true,context.completed);return {receive:speech=>engine.receive(speech),stop:()=>engine.dispose()};};
