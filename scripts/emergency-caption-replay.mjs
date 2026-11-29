import {chromium} from '@playwright/test';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';

const directory='.local/emergency-2026-11-29',origin=process.env.LAB_ORIGIN||'http://127.0.0.1:8791',model=process.env.REPLAY_MODEL||'gpt-5.4-mini';
const saved=JSON.parse(readFileSync('.local/refinement-2026-11-29/browser-production-caption-control.json'));
const forensic=JSON.parse(readFileSync(directory+'/caption-forensics.json')).runs['production-caption-control'].cases;
const fixtures=(process.env.REPLAY_FIXTURES||'ru-00,ps-00,ps-01').split(','),adapters=(process.env.REPLAY_ADAPTERS||'baseline,boundary-overlap,settled400-overlap,raw-overlap').split(',');
const report={at:new Date().toISOString(),model,kind:'Isolated recorded-ASR text replay; NO live audio, ASR, voice, LiveKit or physical-device validation.',scope:'Same captured raw ASR strings, whitespace, receiver arrival times and final originals across all adapters. Sparse DOM snapshots omit intermediate deltas coalesced within a frame. Historical conversation context is empty for every adapter. Provider outputs are real new calls. One run per fixture/adapter is exploratory, not a repeated latency acceptance distribution.',runs:[],errors:[]};
mkdirSync(directory,{recursive:true});const path=process.env.REPLAY_OUTPUT||directory+'/caption-replay-'+model+'.json',save=()=>writeFileSync(path,JSON.stringify(report,null,2));
const anchor=id=>id==='ps-01'?"(?:do not|don't|must not|should not|never)\\s+(?:yet\\s+)?approv[\\s\\S]*\\b(?:blue|packag)":"(?:enlarge|increase|bigger|larger|expand|scale up)[\\s\\S]*\\blogo\\b|\\blogo\\b[\\s\\S]*(?:enlarge|increase|bigger|larger|expand)";
function revisionsFor(id){
 const raw=saved.cases.find(c=>c.id===id),data=forensic.find(c=>c.id===id);if(!raw||!data)throw Error('Unknown recorded fixture '+id);
 const revisions=data.sources.map(s=>{const event=raw.events.find(e=>e.stage==='speech_received'&&e.key===s.key&&Math.abs(Math.round(e.at-raw.onsetAt)-s.atMs)<=1);return {atMs:s.atMs,text:s.raw,id:s.key.split(':').slice(1).join(':'),participantId:'recorded-speaker',final:!!s.final,utteranceComplete:!s.final&&!!event?.transcriptionCompletedAt,language:raw.code};});
 // Completion changes may not alter any DOM text. Preserve the last observed raw
 // snapshot in that case, without inventing an unobserved completed transcript.
 for(const event of raw.events.filter(e=>e.stage==='speech_received'&&e.transcriptionCompletedAt&&!e.final)){
  const atMs=Math.round(event.at-raw.onsetAt),id=event.key.split(':').slice(1).join(':');
  if(revisions.some(r=>r.id===id&&r.atMs===atMs))continue;
  const previous=revisions.filter(r=>r.id===id&&r.atMs<=atMs&&!r.final).at(-1);
  if(previous)revisions.push({...previous,atMs,utteranceComplete:true});
 }
 revisions.sort((a,b)=>a.atMs-b.atMs);const deduplicated=revisions.filter((r,i)=>!i||r.text!==revisions[i-1].text||r.id!==revisions[i-1].id||r.final!==revisions[i-1].final||r.utteranceComplete!==revisions[i-1].utteranceComplete);
 if(!deduplicated.some(r=>r.final))throw Error('No canonical final in replay '+id);
 return {revisions:deduplicated,source:{id,code:raw.code,inputText:raw.inputText,reference:raw.reference,originalArtifact:'.local/refinement-2026-11-29/browser-production-caption-control.json',capturedSpeechUpdates:raw.events.filter(e=>e.stage==='speech_received').length,replayedSnapshots:deduplicated.length,sha256:createHash('sha256').update(JSON.stringify(deduplicated)).digest('hex'),speechDurationMs:raw.speechEndAt-raw.onsetAt}};
}
function review(result,id){
 const paints=result.events.filter(e=>e.stage==='translation_rendered'),at=e=>e?Math.round(e.at-result.onsetAt):null;
 const action=paints.find(e=>new RegExp(anchor(id),'iu').test(e.text));
 const twoWordAction=paints.find(e=>id==='ps-01'?/\b(?:do not|don't|must not|never)\s+approv/i.test(e.text):/\b(?:please\s+)?(?:increase|enlarge|expand)\b/i.test(e.text));
 const negationAlerts=id==='ps-01'?paints.filter(e=>/\bapprov(?:e|ed|al|ing)/i.test(e.text)&&!/(?:\bnot\b|don['’]t|haven['’]t|never|unapproved|unapprov)/i.test(e.text)):[];
 const firstCorrectQuantity=id==='ps-01'?paints.find(e=>/\b(?:three|3)\s+samples\b/i.test(e.text)):paints.find(e=>/\b(?:fifteen|15)\s*(?:percent|%)/i.test(e.text));
 const changed=paints.filter(e=>e.changedPrefix),retractions=paints.filter(e=>e.previous&&e.text.length<e.previous.length*.75);
 return {meaningfulAnchor:anchor(id),firstMeaningfulAnchorMs:at(action),firstMeaningfulAnchorText:action?.text||null,firstPartialActionMs:at(twoWordAction),partialActionDefinition:'Action cue only; incomplete object/quantity is NOT counted as complete meaning.',firstCorrectQuantityMs:at(firstCorrectQuantity),finalVisibleText:paints.at(-1)?.text||null,changedPrefixCount:changed.length,largeRetractions:retractions.map(e=>({atMs:at(e),previous:e.previous,text:e.text})),possibleAffirmativeApproval:negationAlerts.map(e=>({atMs:at(e),text:e.text})),semanticRevisions:paints.map(e=>({atMs:at(e),text:e.text,previous:e.previous,changedPrefix:e.changedPrefix})),paidTranslationRequests:result.requests.length,completedRequests:result.requests.filter(r=>r.outcome==='completed').length,abortedRequests:result.requests.filter(r=>r.outcome==='aborted').length,failedRequests:result.requests.filter(r=>r.outcome==='failed').length,fullSemanticReviewPending:true};
}
let browser,page;
async function cleanup(){if(page)await page.evaluate(()=>window.emergencyLab.stop()).catch(()=>{});await browser?.close();}
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{report.interrupted=true;save();void cleanup().finally(()=>process.exit(130));});
try{
 browser=await chromium.launch();
 for(const [index,id] of fixtures.entries()){
  const {revisions,source}=revisionsFor(id);writeFileSync(`${directory}/replay-source-${id}.json`,JSON.stringify({source,revisions},null,2));
  // Rotate order across fixtures so baseline is not always the cold first call.
  const order=adapters.map((_,i)=>adapters[(i+index)%adapters.length]);
  for(const adapter of order){
   const context=await browser.newContext({viewport:{width:1200,height:1000}});page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin);await page.waitForFunction(()=>typeof window.emergencyLab?.runReplay==='function');
   const result=await page.evaluate(({config,revisions})=>window.emergencyLab.runReplay(config,revisions),{config:{adapter,sourceLanguage:source.code,targetLanguage:'en',translationModel:model,tailMs:4500,usefulPattern:anchor(id)},revisions});
   const row={fixture:id,adapter,source,review:review(result,id),browserErrors:errors,result};report.runs.push(row);report.paidTranslationRequests=report.runs.reduce((n,r)=>n+r.review.paidTranslationRequests,0);save();
   console.log(JSON.stringify({fixture:id,adapter,status:result.status,meaningfulMs:row.review.firstMeaningfulAnchorMs,partialActionMs:row.review.firstPartialActionMs,quantityMs:row.review.firstCorrectQuantityMs,requests:row.review.paidTranslationRequests,negationAlerts:row.review.possibleAffirmativeApproval.length,final:row.review.finalVisibleText,errors}));
   await context.close();page=undefined;
  }
 }
}catch(error){report.errors.push(error.message);process.exitCode=1;}finally{await cleanup();report.finishedAt=new Date().toISOString();save();console.log(JSON.stringify({finished:report.finishedAt,runs:report.runs.length,paidTranslationRequests:report.paidTranslationRequests,errors:report.errors}));}
