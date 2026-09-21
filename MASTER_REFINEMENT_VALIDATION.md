# GTI Meet master refinement — verification record

## Release and stable baseline

Stable checkpoint: commit `f73b85a`, tag `baseline-master-refinement-2026-09-21`, Cloudflare version `18cc0651-94ec-4473-9290-90eaf148b86e`.

Refinement branch: `codex/master-refinement`. Final deployed version: `6dd29707-1d53-465e-b5f5-a929fa2afd10` on 2026-09-21 at 19:32:11 UTC. Production: https://gti-meet.gti-global.workers.dev/ . The production acceptance checks, including the final sustained-call CPU gate, passed. Completed production and local checks and their limits are identified below. The broad feature suites ran on refinement version `14807e5d-87d6-4560-b8fb-039273879621`; the final release adds only the backend CPU optimizations described below, with the same frontend bundle.

The original call, document review, participant identity, gesture, chat and history components remain in place. No package/provider replacement, raw-audio storage, AI spending ceiling, or public storage bucket was introduced.

## Model and transport audit

| Role | Previous | Selected |
| --- | --- | --- |
| Live meeting recognition | gpt-live-transcribe via Worker PCM WebSocket relay | gpt-live-transcribe via direct browser WebRTC |
| Final short audio accuracy pass | gpt-transcribe | gpt-transcribe |
| Interim translation | gpt-4.1-mini | gpt-5.4-mini, reasoning none |
| Final captions, turns, typed messages, context repair | gpt-4.1-mini | gpt-5.6-sol, reasoning none |
| MOM/title | gpt-4.1-mini | gpt-4.1-mini |
| Standalone Interpreter | Absent | gpt-live-transcribe → gpt-5.4-mini → streamed gpt-4o-mini-tts |

Protected production diagnostics returned HTTP 200, confirmed all required runtime bindings, and verified project access to the models. The separately audited `gpt-realtime-translate` remains an available configured model, but is not selected by the Interpreter pipeline. Its direct output omitted or reassigned details in the controlled Russian sentence. Its API also rejected Pashto/Dari target codes and explicit source-language settings. The explicit streaming pipeline supports automatic and manual source selection consistently across the product's language menu.

The controlled text comparison found a changed subject/name with 4.1-mini on the Pashto sample. 5.4-mini/5.6-sol preserved it. Fragment testing supported 5.6-sol for finals; it retained incomplete phrases without importing a quantity or commitment from prior context. Comparative first-token ranges were 616–1355 ms (4.1-mini), 667–1169 ms (5.4-mini), and 1074–1873 ms (5.6-sol). These are small controlled samples, not accuracy scores.

Noisy Hindi/Pashto/Dari comparison favored gpt-transcribe over gpt-4o-transcribe in this corpus. The APIs rejected explicit `ps` language hints on gpt-transcribe, gpt-4o-transcribe and whisper-1. Pashto therefore uses a language-name hint with automatic recognition. Dari uses `fa` plus Dari context. Declared Pashto/Dari labels survive provider auto-detection and inform text translation.

The previous deployed PCM relay hit a Cloudflare CPU termination at about 207 seconds in a sustained test. The new transport sends a clone of the actual LiveKit microphone directly to OpenAI using short-lived server-issued client credentials. Privileged keys remain server-side. Browser audio processing supplies short in-memory accuracy checks; continuous PCM no longer traverses the Worker. A local 360-second run kept one speech connection per participant and delivered 33 finalized chunks / 189 recipient translations. The final production run delivered 34 finalized chunks / 231 recipient translations, with one uninterrupted speech connection per participant and no CPU-limit events in the captured release window.

Sources inspected: [Realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription), [Realtime translation](https://developers.openai.com/api/docs/guides/realtime-translation), [file transcription](https://developers.openai.com/api/docs/guides/speech-to-text), [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc?api=realtime), [LiveKit permissions](https://docs.livekit.io/frontends/reference/tokens-grants/).

## Six-language technical matrix

Real provider calls and isolated browser microphones used synthesized speech fixtures. The corpus covers slow, normal, fast, five repeated paragraphs without large pauses, and deterministic broadband noise. A separate test repeats speech after an approximately 11-second silent gap while changing target language twice through English → Pashto → Dari → Russian → Polish → Hindi → English. No human/native-speaker accuracy percentages are claimed.

| Source | Five-condition delivery/finalization | Silence recovery and repeated switching | Recognition observations |
| --- | --- | --- | --- |
| English | 5/5 | Passed | Checked sentence details retained |
| Polish | 5/5 | Passed | Checked sentence details retained |
| Russian | 5/5 | Passed | Checked sentence details retained |
| Hindi | 5/5; slow/fast/noise retest passed | Passed | Verified narrow logo hints corrected noisy “people” misrecognition |
| Pashto | 5/5; slow/fast/noise delivery retest passed | Passed | Fast/noisy retests retained quantity and approval; slow sample still has recognition omissions |
| Dari | 5/5 | Passed | Whole-file audit found only the first clause in the initial fast TTS fixture; complete two-clause production control passed with quantity, color and approval retained |

“Delivery” means real interim recognition, receiver rendering, finalized persistent source, and clean leave. It does **not** mean every word was recognized accurately. No native semantic review has occurred. The original 30-case matrix used the verified selected models before the final 650 ms phrase-boundary adjustment; the affected Hindi/Pashto conditions and fast Dari were retested afterward. First visible captions in the original matrix ranged from 1.85 to 6.38 seconds; the final Hindi/Pashto retest ranged from 2.28 to 3.28 seconds.

Final boundaries use 650 ms ordinary silence, 1200 ms for very short voiced fragments, and a 10-second continuous-speech ceiling. Interim recognition streams independently. This preserved the fifteen-percent phrase in the fast Pashto retest. Hindi file-transcription keywords were verified against both the misheard logo clip and a separate genuine “people” control, which remained unchanged. No text substitution was added.

Standard echo cancellation, noise suppression and automatic gain control are enabled in both call and Interpreter capture. Optional browser `voiceIsolation` is requested only when supported. Broadband-noise delivery was tested; isolation of competing human voices from one microphone is not established.

## Language switching and conversation behavior

Before changes, regression tests demonstrated uncanceled old targets, indefinitely held queue slots, history taking priority over new speech, and literal model markup. A baseline production loop also encountered a turn-cleanup 409 as the canonical speaker run grew. That particular baseline run did not reproduce a permanent freeze; the report does not claim it did.

Changing target now cancels and releases the previous generation immediately, rejects stale callbacks, preserves originals, restores per-language caches, and prioritizes live/recent/visible history. A 15-second translation task timeout retries stalled work. Finalized chunks receive scheduling time during continuous interims. Turn cleanup tolerates newer canonical fragments. Translations render as plain text rather than interpreted or literal HTML markup. Database requests and general browser API calls also have bounded waits, preserving caller cancellation and pending durable originals.

Personal colored speaker selection affects only that viewer's translated/displayed speech. A four-participant real-audio test (A/B English, C Russian, D Pashto) passed selection of C+D, another viewer's independent selection, and persistence/MOM access to all four speakers. Grouping retains the original speaker boundaries. Speech capture remains active independently of panel visibility and personal speech translation toggles.

Focus defaults to approximately 70% desktop conversation width, remains resizable, and restores the prior layout. Chromium and WebKit tests passed at 390×844, 390×554 and 667×375: visible videos, readable feed, usable composer/call controls, no horizontal overflow, and restored sheet/history. An initial restoration assertion incorrectly compared different viewport heights; the corrected test fixes the initial viewport and waits for the existing resize animation.

## Solo Speaker and context repair

Solo Speaker uses server-enforced LiveKit publish-source permissions, revisioned database updates, and prior microphone intentions. The host and selected speaker can end the mode; others receive 403. Blocked participants cannot open speech sessions or insert newly captured speech. Only selected-speaker audio entered the canonical transcript in the isolated edge test. An unexpected selected-browser disconnect cleared the floor after the grace period; the host microphone restored and a previously muted listener stayed muted. Explicit selected leave and host/selected exit passed the four-participant test.

Additive migrations 008 and 009 are applied. Their privileged functions are restricted to the service role. Original transcript text is immutable. Only explicit unclear markers with strong verbatim preceding evidence can receive separate display text and inferred spans. Unsupported or competing dates stay unclear. Checked cache writes prevent stale unmarked translations overwriting repaired displays.

Real-model tests passed English/Polish/Russian span alignment, exact accessible explanation, raw source preservation, export flags, and MOM without invented deadlines. Only inferred words receive muted red styling and the tooltip/tap text: “Inferred from conversation context — audio was unclear.” Whole sentences are not marked. MOM consumes all canonical spoken and typed originals, with speaker/time/type, plus existing review evidence; inferred display text is not authoritative. The previous fixed transcript-character truncation was removed.

## Interpreter

The isolated Home action and `/interpreter` route create no meeting. Scoped Interpreter credentials cannot open meeting records, and meeting credentials cannot call Interpreter endpoints. Automatic/manual source selection, English target default, headphones guidance, output-device selection where supported, streamed text and real translated audio are implemented.

The final selected pipeline passed automatic Russian→English, manual Russian→English, automatic Russian→Pashto and automatic Russian→Dari, five additional starts/stops including interrupted setup, mobile layout, and return to Home. STOP cancels requests, microphone tracks, peer connections, queued audio sources and playback. Translation requests retry a transient network/server failure once; failures remain visible.

Local observed first translated audio from detected speech onset was 6.7–7.4 seconds on the final complete-phrase settings. Shorter experimental chunks reached about 5.8 seconds but split a number from its unit; the final setting favors meaning. This is streaming, not instantaneous interpretation. Network/model load and the amount of context needed affect latency.

## Regression and production gates

- Stable baseline: 44 existing unit tests and the deployed two-browser calling/captions/PDF/MOM smoke test passed before changes.
- Current build: 74 tests across 9 files passed, TypeScript and production build passed, and privileged-value scans of source/server/scripts/migrations/dist found no keys.
- Local document regression: all 12 checks passed, covering PNG/JPG/PDF, page/zoom/pan, annotations, comments, comparison modes, snapshot persistence, panel resizing, history and MOM.
- Production runtime: all required bindings present; model access verified; `meeting-files` and `meeting-snapshots` are private with 20 MB limits. Actual meeting/Interpreter pipeline selection is included in protected diagnostics.
- Production two-browser smoke: all 10 checks passed, including copied current-host link, LiveKit audio/video, Russian→English and English→Polish speech, repeated switching during speech/silence, fresh final captions, no raw markup, desktop Focus, PDF page/zoom, transcript and MOM. No old-host requests or browser/API errors.
- Production four-participant selection/Solo suite: all 9 checks passed; all four canonical originals and MOM source retained.
- Production inference suite: all 4 checks passed, including precise English/Polish/Russian inferred-word spans, raw preservation, export flags and no invented deadlines.
- Production Interpreter suite: all 7 checks passed. Observed first translated audio from speech onset was 6.86–8.37 seconds (text 5.95–8.01 seconds).
- Production chat/gesture regression: all 15 checks passed, including personal speech/typed switches, bidirectional typed translation, offline retry without duplicates, real local gesture inference, manual reactions/hands, camera-off behavior, four participant colors, mobile sheet, PDF sharing, transcript/history and MOM.
- Production mobile Focus: Chromium and WebKit passed phone, keyboard-height and landscape geometry, with prior sheet/history restoration.
- Production targeted call/presenter controls: all 9 checks passed, including speech OFF still publishing to other viewers, remembered personal settings, camera recovery, presenter handover/exploration and clean leave/history/MOM.
- Production Solo disconnect edge: passed selected-only canonical audio, blocked session/insertion/token enforcement, grace recovery and restoration of prior mic choices.
- Additional production fast-source checks: Hindi, Polish and the complete Dari control passed with quantity, logo, blue and approval retained. English/Russian/Pashto sources were exercised in production calling and four-participant tests.
- Final production endurance: all 5 checks passed after the backend CPU fixes. Six minutes of continuous microphone speech, Polish/Russian/English target switching, reverse Russian speech, typed chat, private PDF upload, synchronized zoom, clean end, and completed MOM. The saved record contains 40 canonical segments, one typed message and one file. Production tail and Cloudflare analytics reported no CPU-limit or server failures in the captured final-release window.

## Audit qualifications and remaining limits

Earlier local browser runs retained the old 4.1-mini startup binding despite edits to `.dev.vars`. These were identified, archived and excluded from claims about the new model. The server was restarted, diagnostics verified the new bindings, and the 30-case matrix was rerun. Direct API benchmark model labels were unaffected.

Integration tests use real services and synthetic media. They do not establish native speech quality, physical-phone permission behavior, acoustic echo performance, background-speaker isolation or battery consumption. Pashto recognition remains imperfect, particularly the slow sample's quantity/approval. Fluent misrecognitions without explicit uncertainty are not silently rewritten. Native semantic review pending for all six languages.

A Supabase internal error and an OpenAI request timeout occurred in local stress runs; subsequent requests recovered. Heavy QA also exhausted the existing loopback meeting/join counters. Only those local QA counters were cleared; production visitor counters and rate-limit rules were unchanged. Private `.local` reports retain results and failed-run evidence. No production audio is stored by these tests or by the application; audio fixtures are synthetic.

### Sustained-call CPU gate — passed after profiling and correction

The first deployed six-minute browser test passed with one speech connection per participant, 34 finalized chunks, 161 recipient translations, successful reverse speech and typed chat, and completed MOM (40 canonical segments). Delayed production logs nevertheless recorded 28 CPU-limit invocations late in the call, primarily on `/translate/live`, plus one details request. Browser recovery prevented visible failure; that run failed the CPU gate. Its browser report and logs were preserved separately.

Cloudflare GraphQL metrics for that first test window showed a 10.256 ms median and 39.455 ms p99 among successful requests. The documented Free request limit is 10 ms with temporary headroom; sustained request processing can exhaust that headroom. Local request profiling identified repeated service-client initialization. The final release caches the fixed Supabase service client and native HMAC signing key, keyed by the exact runtime credentials. No participant session, request headers or participant tokens are cached. Secret rotation is covered by a test. Translation sends the first token immediately and coalesces subsequent stream writes over at most 40 ms; tests verify exact text/order, final flush and cancellation.

The repeated isolated production call then passed the complete 360-second test without a speech reconnect. It delivered 34 finalized chunks and 231 recipient translation events, followed by successful reverse speech, typed chat, PDF sharing/zoom and transcript/MOM finalization. The final log review at 19:43:51 UTC covered 908 tail invocations from deployment onward with zero CPU-limit, exception or HTTP 5xx failures. Cloudflare analytics for the same release window reported 872 successful requests, zero errors, 6.959 ms median CPU and 21.442 ms p99. The tail and analytics use different collection mechanisms/counts; these are bounded observations, not a guarantee for arbitrary future load. No billing, provider or subscription changes were made.

Sources: [Cloudflare CPU limits](https://developers.cloudflare.com/workers/platform/limits/), [CPU profiling](https://developers.cloudflare.com/workers/observability/dev-tools/cpu-usage/), [Workers metrics](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/).
