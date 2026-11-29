import {readFileSync,writeFileSync} from 'node:fs';
const root='.local/refinement-2026-11-29';
const label=process.env.TEST_LABEL||'baseline';
const raw=JSON.parse(readFileSync(`${root}/browser-${label}.json`));
const fixtures=['fixtures.json','native-fixtures.json'].flatMap(name=>JSON.parse(readFileSync(`${root}/${name}`)).samples);
const stats=values=>{const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);return{n:sorted.length,medianMs:sorted.length?Math.round((sorted[Math.floor((sorted.length-1)/2)]+sorted[Math.ceil((sorted.length-1)/2)])/2):null,p90Ms:sorted[Math.ceil(.9*sorted.length)-1]??null,worstMs:sorted.at(-1)??null};};
function waveform(id){const fixture=fixtures.find(f=>f.id===id);if(!fixture)throw Error('Missing known waveform '+id);const pcm=readFileSync(fixture.file);let first=null,last=0;for(let i=44;i+480<=pcm.length;i+=480){let energy=0;for(let j=i;j<i+480;j+=2)energy+=(pcm.readInt16LE(j)/32768)**2;if(Math.sqrt(energy/240)>.001){first??=(i-44)/48;last=(i-44+480)/48;}}return{durationMs:(pcm.length-44)/48,firstMs:first??0,lastMs:last};}
const seen=new Set();
const cases=raw.cases.map(r=>{
 const wave=waveform(r.id),playbackStart=r.sourceEndAt-wave.durationMs,onset=playbackStart+wave.firstMs,end=playbackStart+wave.lastMs;
 const events=r.events||[],source=r.sourceEvents||[];
 const fresh=new Set([...events,...source].filter(e=>e.key&&!seen.has(e.key)&&(
  (e.stage==='audio_captured'&&e.at>=playbackStart-100&&e.at<=r.sourceEndAt+500)||
  (e.stage==='speech_received'&&e.audioCapturedAt>=playbackStart-100&&e.audioCapturedAt<=r.sourceEndAt+500)
 )).map(e=>e.key));
 const isFresh=e=>fresh.has(e.key);
 const useful=e=>e.stage==='client_rendered'&&isFresh(e)&&e.characters>=12&&e.words>=3;
 const original=source.find(useful),translated=events.find(useful),available=source.find(e=>isFresh(e)&&e.transcriptionUsableAt>=onset);
 const request=events.find(e=>e.stage==='translation_request'&&isFresh(e)),response=events.find(e=>e.stage==='translation_response'&&isFresh(e));
 const finalPaint=events.filter(e=>e.stage==='client_rendered'&&e.final&&isFresh(e)&&e.characters>=12).at(-1);
 const sourceState=r.sourceOriginalRenders?.at(-1)?.final??null,receiverState=r.rendered?.at(-1)?.final??null;
 const sourceCertified=sourceState===null?null:sourceState===true;
 const canonical=(raw.persistedSegments||[]).filter(segment=>fresh.has(segment.id)).sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(segment=>segment.original).join(' ');const normalize=text=>(text||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}_]+/gu)?.join(' ')||'';const timestampOnlyWaitFailure=!!r.finalTimeout&&sourceState===true&&receiverState===true&&!!finalPaint&&r.sourceOriginalRenders?.at(-1)?.at<r.speechEndAt&&!!canonical&&normalize(canonical)===normalize(r.inputText);const finalized=!!finalPaint&&receiverState===true&&sourceCertified!==false&&(!r.finalTimeout||timestampOnlyWaitFailure);
 const scheduled=events.find(e=>e.stage==='meeting_voice_nonzero_scheduled'&&isFresh(e));
 const frame=scheduled?(r.outputFrames||[]).find(f=>f.playing&&f.time>0&&f.rms>.003&&f.at>=scheduled.playAt):undefined;
 const priorOverlap=scheduled&&events.some(e=>e.stage==='meeting_voice_audio_scheduled'&&!isFresh(e)&&e.samples&&e.playAt+e.samples/24>scheduled.playAt);
 const heard=priorOverlap?undefined:frame;
 const row={id:r.id,code:r.code,target:r.target||(r.code==='en'?'hi':'en'),pace:r.pace,attempted:true,voiceEnabled:r.voiceEnabled??raw.voice??false,observed:!!r.events,reference:r.reference,inputText:r.inputText,finalText:r.finalText??null,sourceFinalText:r.sourceFinalText??null,
  playbackStartAt:playbackStart,sourceOnsetAt:onset,sourceEndAt:end,rawOnsetCorrectionMs:Math.round(onset-r.onsetAt),freshSegmentCount:fresh.size,freshSegmentKeys:[...fresh],persistedCanonicalText:canonical||null,
  sourceFinalState:sourceState,receiverFinalState:receiverState,finalTimeout:!!r.finalTimeout,finalWaitClassification:timestampOnlyWaitFailure?'Harness timestamp assertion false negative: fresh source canonical equals full reference, both current cards final; source final paint preceded last low-energy source frame. Raw timeout retained.':r.finalTimeout?'Unresolved finalization wait timeout':null,technicalDelivery:!!translated&&finalized,sourceFinalCertified:sourceCertified,
  receiverSpeechEvents:events.filter(e=>e.stage==='speech_received'&&isFresh(e)).length,
  originalAvailableMs:available?Math.round(available.transcriptionUsableAt-onset):null,
  originalCaptionDisplayMs:original?Math.round(original.at-onset):null,
  translationRequestedMs:request?Math.round(request.at-onset):null,firstTranslationDeltaMs:response?Math.round(response.at-onset):null,
  firstUsefulTranslatedPaintMs:translated?Math.round(translated.at-onset):null,
  finalAfterSpeechMs:finalized?Math.round(finalPaint.at-end):null,observedFreshFinalTailMs:finalPaint?Math.round(finalPaint.at-end):null,
  firstPlayingNonzeroMs:heard?Math.round(heard.at-onset):null,voiceMatchedFreshKey:scheduled?.key??null,voiceMeteredAt:heard?.at??null,voicePriorOverlap:!!priorOverlap,
  voiceSkipped:events.filter(e=>e.stage==='meeting_voice_skipped'&&isFresh(e)),
  rawWholeCard:{originalMs:r.originalCaptionMs??null,translatedMs:r.translatedCaptionMs??null,finalAfterSpeechMs:r.finalAfterSpeechMs??null,voiceMs:r.firstPlayingNonzeroMs??null}};
 for(const e of [...events,...source])if(e.key&&['speech_received','audio_captured'].includes(e.stage))seen.add(e.key);
 return row;
});
const summary=Object.fromEntries([...new Set(cases.map(c=>c.code))].map(code=>{const rows=cases.filter(c=>c.code===code);return[code,{samples:rows.length,attemptedSamples:rows.length,observedSamples:rows.filter(r=>r.observed).length,voiceAttemptedSamples:rows.filter(r=>r.voiceEnabled).length,technicalPassed:rows.filter(r=>r.technicalDelivery).length,sourceFinalCertified:rows.filter(r=>r.sourceFinalCertified===true).length,
 originalAvailable:stats(rows.map(r=>r.originalAvailableMs)),originalCaptionDisplay:stats(rows.map(r=>r.originalCaptionDisplayMs)),firstTranslationDelta:stats(rows.map(r=>r.firstTranslationDeltaMs)),usefulTranslatedCaption:stats(rows.map(r=>r.firstUsefulTranslatedPaintMs)),finalAfterSpeech:stats(rows.map(r=>r.finalAfterSpeechMs)),playingTranslatedVoice:stats(rows.map(r=>r.firstPlayingNonzeroMs)),missingCaptionCases:rows.filter(r=>r.firstUsefulTranslatedPaintMs===null).map(r=>r.id),missingVoiceCases:rows.filter(r=>r.voiceEnabled&&r.firstPlayingNonzeroMs===null).map(r=>r.id)}];}));
const report={at:new Date().toISOString(),origin:raw.origin,label,input:raw.input,voiceEnabled:raw.voice??false,
 definitions:{clocks:'Both browser contexts share one host clock. WebAudio output timestamp maps onto that host clock; DOM and playback metrics use host timestamps. Cloudflare/OpenAI provider phase timestamps may have a server clock offset; only within-server differences can be compared without additional calibration.',sourceFinalCertified:'Source final-state flag observed in the UI; this does not certify semantic accuracy, full source coverage, native pronunciation or physical devices.',onset:'Uniform first 10ms source PCM frame with RMS>0.001, both synthetic and native. Recomputed from cached original WAV and exact AudioContext fixture playback timestamp, including quiet initial phonemes; raw earlier RMS>.01 timestamps retained unchanged.',freshness:'Source fixture playback interval, observed audio_captured or received source capture timestamp, and exclusion of every prior sample segment ID. Avoids treating old card updates or quiet initial capture as another sample.',useful:'Actual requestAnimationFrame client_rendered event with >=3words and >=12characters from a fresh segment. Conservative text usefulness proxy, not human semantic review.',final:'Latest fresh-segment finalized paint minus final nonsilent source frame, requiring latest receiver final and latest source final when recorded. Legacy baseline source-final DOM was not captured and is marked uncertified.',voice:'First RMS>0.003 frame from actual playing translated HTML audio stream, at/after nonzero PCM scheduling of the same fresh key, excluding measured prior-job overlap. This is not a physical headset measurement.',denominator:'All attempted source samples, including interrupted or missing outputs. Missing observations are listed and excluded only from numeric quantiles, never counted as successful.',comparison:'Baseline is captions-only; primary new20 cohorts have translated voice ON. Caption-only5-sample controls are separate, so workload differences are not presented as a controlled speedup.'},summary,cases,endings:raw.endings,errors:raw.errors,error:raw.error,console:raw.console,interrupted:raw.interrupted,validation:raw.validation,networkProfile:raw.networkProfile,simulation:raw.simulation,audioNoise:raw.audioNoise,physicalDeviceVerified:false,nativeTranslationReviewed:false,internationalUsersVerified:false};
writeFileSync(`${root}/summary-${label}.json`,JSON.stringify(report,null,2));
console.log(JSON.stringify({label,summary,endings:raw.endings,errors:raw.errors,error:raw.error,validation:raw.validation},null,2));
