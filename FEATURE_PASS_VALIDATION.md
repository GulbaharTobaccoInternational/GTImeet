# Conversation and participation feature pass

Baseline: `f149490`, tagged `baseline-feature-pass-2026-09-20` before changes.
Production: https://gti-meet.vinuvinayanofficial.workers.dev/
Deployed version: `3b36d079-3e38-4d88-9982-ad121557aa21` (20 September 2026).

Status: the requested features are implemented and their functional acceptance checks pass. Complete production sign-off is **blocked by the Cloudflare Workers Free CPU limit**; the sustained speech test below failed. This report does not claim that long calls are reliable on the current plan.

## Implementation

- Camera gestures use self-hosted MediaPipe Tasks Vision 1.0.1 and its Gesture Recognizer model in a dedicated module worker. The existing camera track is sampled locally; frames are not sent to OpenAI or any vision service. Gestures default OFF and can be enabled in More options. Manual thumbs up/down and Raise/Lower hand are available there independently of camera access.
- Stable poses require 800 ms. Thumb confidence must reach 0.7; an open hand requires 0.6 plus four extended fingers and an upright wrist/finger relationship. Reaction cooldown is 2.5 seconds, with a neutral release latch. A brief loss of detection does not lower a hand; stable lowering takes 1.8 seconds. Manual lowering suppresses the still-held palm until release.
- Sampling is capped at 5 fps, reduced to 3 or 2 fps when average inference cost increases. One frame is in flight at a time. Camera OFF, gesture OFF, unsupported browsers, and hidden pages suspend inference. Calling and speech processing do not wait on recognition.
- Conversation contains spoken turns and typed messages. Originals appear locally immediately, are persisted through an idempotent backend endpoint, and are announced to other participants after saving. Pending originals survive a reload; failures expose Retry. The recipient’s optional typed translation is a separate asynchronous request using the existing `gpt-4.1-mini` text capability.
- Migration 007 adds `message_type` to the existing transcript table and `hand_raised` to participants. Typed original, detected source language, translated text indexed by target language, author, and server timestamp remain in the canonical transcript. Source language is `auto` until a translation detects it. Typed content is included in transcript exports, history, and MOM evidence.
- Panel visibility, personal speech translation, typed translation, and preferred language are independent. Speech OFF aborts personal caption/turn translation requests and hides compact subtitles. Shared microphone transcription remains available to other participants and the meeting record. Previously translated history remains readable.
- Identity uses the requested blue, sage, amber, violet, and coral palette with additional separated hues. Conversation blocks have a 3 px accent line, 8% surface, tinted near-white text, name, and initial. Only the latest active spoken block changes to 13% surface and a 4 px line. Video avatars/speaker borders, participant lists, hand/reaction badges and notices, annotation-author labels, transcript history, and PDF speaker attribution use matching hues. Light pages use darker readable tokens.
- Contiguous speech chunks remain grouped as one turn. Typed messages form separate turns so speech cleanup never rewrites typed originals. Four or more video participants receive a count-aware grid.
- Short sheets expose a compact settings dialog and expand for message composition. Existing 40% and 80% sheet positions remain available. A fresh-read queue prevents annotation Redo from losing its optimistic copy while an older details request is completing.

## Verification

Reports and screenshots under `.local/` contain private QA meeting records and are intentionally not committed. The feature and document suites passed on production; the last UI change was verified in the deployed WebKit scroll and mobile composition runs.

| Check | Production result |
| --- | --- |
| A: speech ON, open and close Conversation | Passed; speech stays ON. |
| B: speech OFF, open Conversation | Passed; speech stays OFF, history and chat remain available. |
| C: speech OFF, typed translation ON | English original reaches the Russian recipient and receives a persisted Russian translation. Reverse Russian → English also passed. |
| D: typed translation OFF | Original is delivered and saved. |
| E/F: hold thumbs up, continue holding | Actual MediaPipe inference produces exactly one remote notice throughout the hold. Thumbs down also passed. |
| G: upright palm | Persistent named hand indicator appears on the remote tile and participant list. Manual lowering suppresses the still-held palm. |
| H: camera OFF | Inference pauses without browser error; manual thumbs and Raise/Lower still work. |
| I: video performance | Remote video measured 20.16 fps before gestures and 19.99 fps after. 66 inference samples: median 20.1 ms, p95 24.1 ms; sampling capped at 5 fps. |
| Identity and grouping | Four isolated participants alternate turns with stable blue/sage/amber/violet identities. All four video tiles fit in desktop and phone layouts. Contiguous speech remains grouped; only the latest active spoken block has a 13% surface and 4 px line. |
| Genuine send failure | Taking the sender offline exposes Retry; reconnect delivers exactly one original and one canonical record. |
| Meeting record | Ten typed originals and translations persist with source language, author and time; MOM completes using the conversation. TXT and PDF downloads pass, including Russian characters and speaker attribution. PDF page one was rendered and visually inspected. |
| Mobile composition | Chromium and WebKit pass 390×844, 390×554 and 667×375. Composer, feed and call controls remain visible; real messages reach the host. |
| Mobile reading | WebKit passes 40%/80% sheet dragging, scrolling to older speech, close/reopen position preservation, New messages follow, viewport contraction, live remote captions and shared PDF zoom. |
| Speech regression | Russian microphone → interim/final English captions and English microphone → Polish captions pass while the sender’s personal speech translation is OFF. Selected Russian language and independent speech preference survive reload. |
| Documents and calling | Two-participant video, PNG/JPG/multipage PDF upload, page/zoom/pan synchronization, comparison modes, swap, coupled/independent zoom, annotations, inline note edits/removal, undo/redo, snapshots, presenter handover, leave/end, history and MOM pass. |

Speech latency on the same recorded English microphone / Polish recipient fixture was a 5.31 s median and 5.71 s p95 across five first-render samples. The existing baseline runs varied between approximately 4.8–5.4 s median; this small sample does not establish a speed improvement. Echo cancellation, noise suppression and automatic gain control remain enabled. Camera gestures do not change the speech path.

The final production build and all 44 unit checks passed, as did the privileged-value scan. Deployed diagnostics verified every required runtime setting, accessible `gpt-live-transcribe`, `gpt-transcribe` and `gpt-4.1-mini` models, and both private storage buckets. Migration 007 was applied to production.

### Extended speech verification

The final log audit found CPU-limit termination in longer-lived speech sockets under the account’s Workers Free plan. Cloudflare explicitly rejected a configurable CPU allowance with error 100328: “CPU limits are not supported for the Free plan.” No paid subscription was purchased and the rejected configuration was removed.

The deployed compatible audio optimization uses native `Buffer` base64 encoding instead of a JavaScript byte spread and intermediate string; a local six-minute-equivalent chunk benchmark produced identical output and reduced encoding CPU from 334 ms to 4 ms. This benchmark is not a production CPU measurement.

`scripts/test-conversation-endurance.mjs` ran against the final deployed version with two isolated participants. The first 200 seconds retained one speech socket per participant. Twenty finalized English segments and more than 100 recipient translation completions were observed before the English socket closed abnormally at about 207 seconds (detected by the 220-second check). Worker logs independently report `exceededCpu` for `/api/speech-stream` and `/translate/live`, followed by load shedding. The test correctly failed and closed its browser sessions. The six-minute uninterrupted-call assertion, subsequent reverse-direction check and sustained-call MOM check therefore remain unpassed. Shorter reverse-direction and MOM checks passed in the separate functional suites above.

Evidence: `.local/conversation-endurance-report.json` and `.local/conversation-endurance-log-summary.json`. The user has been asked to enable Workers Paid. After confirmation, set the supported `limits.cpu_ms` allowance, deploy, verify the deployed setting and rerun the sustained test. Existing `.env` values and OpenAI funding do not change this Cloudflare plan limit.

- Unit checks cover gesture hold/release/cancellation, independent caption processing, typed/spoken turn boundaries, access controls, responsive sheet behavior, and annotation proportions.
- Browser tests use isolated sessions, recorded speech through microphone capture, public hand-image camera fixtures, actual MediaPipe inference, and real Cloudflare/LiveKit/OpenAI/Supabase services. Provider outputs and persistence are not mocked.
- Physical phone cameras, battery drain, and hardware-specific thermal behavior are not measured by desktop browser emulation.

## Primary references

- [MediaPipe Gesture Recognizer for web](https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer/web_js)
- [Official MediaPipe gesture example and image fixtures](https://github.com/google-ai-edge/mediapipe-samples/blob/main/examples/gesture_recognizer/python/gesture_recognizer.ipynb)
- [OpenAI structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [Cloudflare Workers CPU limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)
