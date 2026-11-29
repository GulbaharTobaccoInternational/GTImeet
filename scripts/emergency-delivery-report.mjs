import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {readEnv} from './env.mjs';
const root='.local/emergency-2026-11-29';
const read=name=>existsSync(`${root}/${name}`)?JSON.parse(readFileSync(`${root}/${name}`)):null;
const old=JSON.parse(readFileSync('docs/refinement-2026-11-29.json'));
const paired=read('integrated-comparison.json');
const report={
 date:'2026-11-29',status:'Partial engineering improvement; mandatory natural-conversation acceptance NOT achieved.',
 productionUrl:'https://gti-meet.gti-global.workers.dev',repository:'https://github.com/GulbaharTobaccoInternational/GTImeet',
 acceptance:{fullProductAcceptancePassed:false,pashtoAccuracyPassed:false,captionP90TargetPassed:false,voiceTargetPassed:false,physicalDevicesVerified:false,nativeSpeakerReviewCompleted:false},
 rootCauses:[
  'Whole-prefix translation was serialized per speaker and spaced 650ms apart. Complete new source words waited behind old requests. Bounded overlap removes that avoidable queue; unfinished-word filtering and the existing display stability guard remain.',
  'The first provider fragment is frequently an incomplete action, not meaningful translated speech. Earlier three-word thresholds counted incorrect or incomplete text and cannot certify useful latency.',
  'Native Russian production traces sometimes contained no interim transcription deltas despite connected WebRTC and increasing outbound RTP. This upstream/capture starvation is distinct from caption rendering; it was not reproduced by one language switch, gain normalization or noise-reduction changes. Root cause remains unresolved.',
  'Native Pashto recognition corrupts essential meaning before translation. Accurate human reference text preserved the checked facts in 4/5 cases; ASR-derived text in 0/5. Text translation also sometimes changes negative imperatives into statements of status.',
  'Meeting voice waits for stable/completed translated clauses after ASR and caption scheduling. The observed synthesis leg is much shorter than the accumulated upstream wait. Direct speech translation sometimes speaks sooner but failed essential meaning checks.'
 ],
 selectedArchitecture:{captions:'Existing streaming ASR → bounded overlapping whole-word text revisions → immediate streaming captions; independent canonical final path.',modelsUnchanged:true,liveASR:'gpt-live-transcribe',interimText:'gpt-5.4-mini',finalASR:'gpt-transcribe',finalText:'gpt-5.6-sol',voice:'Retained behind EXPERIMENTAL_MEETING_VOICE runtime flag, default false. UI labels it experimental; ticket and WebSocket endpoints both reject when disabled. Canonical original transcription and standalone Interpreter remain independent.',scope:'No conference, document, layout, persistence or infrastructure redesign.'},
 checkpoint:read('checkpoint.json'),
 engine:read('engine-delivery-summary.json'),
 identicalRecordedASRReplay:read('caption-replay-review.json'),
 pairedBrowserComparison:paired,
 releaseRationale:'Ship only the bounded scheduler/correctness improvement after focused regression passes. Recorded-ASR replay isolates an avoidable queue, and four common real-audio cases improve; this is not a general end-to-end performance pass. ASR/model selection is unchanged. Pashto and Malayalam failures remain explicit.',
 textAlternatives:read('text-alternative-summary.json'),
 asrDelayDiagnostics:read('asr-low-analysis.json'),
 pashtoHumanTextIsolation:read('pashto-text-isolation.json')?.semanticReview,
 directSpeechTranslation:read('direct-browser-summary.json'),
 providerResearch:read('provider-research.json'),
 cloudflareAIProbe:read('cloudflare-ai-access.json'),
 priorProduction:{qualification:'Preserved prior failed results. Caption thresholds were word-count proxies, not semantic acceptance; cohorts/voice/history differ from this round.',captionControl:old.matchedCaptionOnlyControl,nativeAccuracy:old.productionNativeAccuracy,measurements:old.finalMeasurementTable},
 voiceBeforeAfter:{before:old.finalMeasurementTable.rows.filter(r=>JSON.stringify(r).includes('voice')),after:'No accepted new meeting voice architecture. Experimental feature disabled by default; direct alternative measured separately and rejected for meaning failures.'},
 regression:read('regression-summary.json'),
 independentReview:read('independent-review.json'),
 candidateSmoke:read('candidate-smoke.json'),
 retainedHarnessAttempts:['candidate-smoke-harness-attempt1.json','candidate-smoke-harness-attempt2.json','candidate-smoke-harness-attempt3.json','smoke-production-attempt1.json'].map(name=>({file:name,result:read(name)})).filter(x=>x.result),
 secretExceptionReview:read('secret-exception-review.json'),
 productionSmoke:read('smoke-production.json'),
 productionSmokeReview:read('smoke-production-review.json'),
 productionCaptions:read('captions-production.json'),
 runtimeVerification:read('runtime-verification.json'),
 interpreter:read('interpreter-production.json'),
 deployment:read('deployment.json'),verification:read('final-production-verification.json'),
 productionLogs:read('production-log-summary.json'),
 secretAuditQualification:'This is the latest retained scan, with its exact commit and timestamp. A clean current-commit scan is required again before any push.',
 lastRecordedSecretAudit:existsSync('.local/refinement-2026-11-29-secret-audit/summary.json')?JSON.parse(readFileSync('.local/refinement-2026-11-29-secret-audit/summary.json')):null,
 limitations:[
  'Synthetic and public native recordings were replayed through actual browser media APIs; no physical microphone/headset or international participant validation.',
  'English semantic anchors are explicit reference fact checks, not independent native-language review. Missing/incorrect outputs remain failures; successful-output latency statistics exclude missing values and report the denominator.',
  'Production baseline versus local candidate audio runs differ in frontend/Worker transport location; recorded-ASR replay isolates client scheduling but is not end-to-end audio.',
  'Alternative authenticated streaming Pashto providers could not be benchmarked without their credentials. Azure Speech key+region or Deepgram API key remain actionable independent-recognizer options.',
  'Receiver translation requests increased81→109 (+34.6%) in the 8-case pair. Work remains bounded to 3 live / 2 final globally and 2 live per speaker, with latest-input coalescing.',
  'No long soak test or claim of full continuous-call reliability is made.'
 ],
 physicalAcceptanceSteps:['Open the unchanged production URL on two devices and create/join a new meeting.','Turn Speech translation ON for the listener and select English. Speak a short Pashto or Russian sentence with a quantity and an explicit approval/rejection.','Compare the displayed meaning with what was spoken; record onset-to-useful-caption delay and any changed number or negation.','Test physical microphone/headset playback in standalone Live Interpreter separately. Meeting translated voice remains experimental and disabled.'],
 evidence:[]
};
for(const name of ['caption-forensics.json','caption-replay-review.json','asr-low-analysis.json','pashto-text-isolation.json','direct-browser-summary.json','provider-research.json','text-transports.json','text-fast-tier.json','text-critical-facts.json','text-failed-meaning.json','integrated-comparison.json','smoke-production.json','interpreter-production.json'])if(existsSync(`${root}/${name}`))report.evidence.push({file:`${root}/${name}`,sha256:createHash('sha256').update(readFileSync(`${root}/${name}`)).digest('hex')});
const secrets=Object.entries({...readEnv('.dev.vars'),...readEnv('.setup.env')}).filter(([key,value])=>/KEY|SECRET|TOKEN|PASSWORD/.test(key)&&value?.length>12).map(([,value])=>value);
let serialized=JSON.stringify(report,(key,value)=>{
 if(key==='key'&&typeof value==='string')return '[Telemetry reference omitted]';
 if(/^(authorization|token|ticket|client_secret|api_key|access_token|refresh_token|password)$/i.test(key))return '[REDACTED]';
 if(key==='console'||key==='logs'||key==='events')return '[Raw telemetry/logs omitted; retained privately]';
 if(typeof value!=='string')return value;
 return value.replace(/eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g,'[REDACTED JWT]').replace(/([?&](?:ticket|token|access_token|key)=)[^&\s"']+/gi,'$1[REDACTED]');
},2);
for(const secret of secrets)serialized=serialized.split(secret).join('[REDACTED]');
writeFileSync('docs/emergency-translation-2026-11-29.json',serialized+'\n');
console.log(JSON.stringify({written:'docs/emergency-translation-2026-11-29.json',pairedReady:!!paired,deployed:!!report.deployment,fullProductAcceptancePassed:false}));
