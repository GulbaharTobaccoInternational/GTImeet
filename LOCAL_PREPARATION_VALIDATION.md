# Long-call rotation and screen sharing — local preparation only

Production is frozen until the user's exact instruction `PUSH`. No push, merge, deployment, production Worker/configuration/hostname changes or production migrations are authorized in this preparation pass.

## Baseline

- Commit: `988fc19`, clean tree before changes.
- Local tag: `baseline-long-call-screen-share-2026-09-23`.
- Working branch: `feature/long-call-screen-share` (local only).
- Read-only Cloudflare inspection on 2026-09-23 confirmed Worker `gti-meet` serves version `6dd29707-1d53-465e-b5f5-a929fa2afd10` at 100%, deployment `de254a59-786a-4b2d-a7ea-6edefb136c7c`.
- Baseline automated suite: 74 tests / 9 files passed.

## Current official API constraints

[OpenAI Realtime lifecycle documentation](https://developers.openai.com/api/docs/guides/realtime-conversations) states a maximum Realtime session duration of 60 minutes. The [transcription guide](https://developers.openai.com/api/docs/guides/realtime-transcription) selects `gpt-live-transcribe`, supports browser WebRTC, requires client turn detection/manual commits, and warns that final events can arrive out of order. It does not specify a different transcription-only lifetime; this implementation conservatively rotates at 55 minutes. The 60-second ephemeral credential expiry concerns connection authorization, not the active session lifetime. No model changes are included.

The lifecycle manager prepares a silent replacement, authenticates and waits for configuration acknowledgement, switches on a local audio boundary, then drains and closes the old connection. Each audio turn has a stable local ID; provider events and file-transcription recovery finalize the same ID once. LiveKit and UI state are independent. Failed replacement creation keeps the healthy connection and retries. `REALTIME_SESSION_ROTATION=false` disables proactive rotation. Only a development build on loopback accepts `sessionStorage['gti.test.rotationMs']` from 60000 through 120000, or the development-only `gti:test:rotate-speech` event.

[LiveKit screen sharing](https://docs.livekit.io/transport/media/screenshare/) uses native browser capture as separate participant tracks. Audio depends on the browser/OS and the native picker selection. A per-room Cloudflare Durable Object coordinates one presenter and explicit takeover; its binding/migration is prepared locally and has not been deployed. No Supabase schema migration is required. Existing document presentation state stays separate and mounted. Layout choices remain local to each viewer.

## Local validation

- Final automated suite: **91 tests / 12 files passed**, including replacement failure, readiness loss before handover, six consecutive rotations, retirement/leave cleanup, disabled feature flag, production override rejection, stable turn identity, simultaneous presenter claims, takeover and permissions.
- TypeScript and optimized production build passed. The current production meeting bundle contains neither development rotation event nor session-storage override. Existing content-hashed assets remain retained by the unchanged build configuration.
- Native Chromium capture returned the actual browser-tab, application-window and entire-display surface types. Tracks were stopped after each capability check. Window/display contents were not persisted or sent to another participant during that capability check.
- Native tab capture passed four application checks: video plus measured non-silent tab audio to another LiveKit participant; source replacement with microphone/camera preserved; closing the shared tab; restart and GTI Stop with every capture track released.
- Existing document-review regression passed 12 checks: PNG/JPG/PDF, compare, shared page/zoom/pan, text notes, comment pins, drawing/shapes, undo/redo, snapshots, persistence, history and minutes.
- Existing Interpreter regression passed seven checks including automatic/manual Russian recognition, English/Pashto/Dari text and spoken output, repeated start/stop and mobile layout. An earlier run recovered from one temporary service error through its existing retry; the final rerun had no browser or API errors. Interpreter implementation is unchanged.
- Existing Conversation Focus passed on Chromium and WebKit at 390×844, 390×554 and 667×375. A local copy of the existing test uses a 20-second assertion timeout, covering the existing 12-second synchronization interval; no application timing was changed.
- Existing calling/language-switch regression passed 10 checks: creation and copied invitation link, isolated join, bidirectional microphone/video, Russian-to-English and English-to-Polish finalized captions, switching through all priority language choices, desktop Focus, PDF/page/zoom, both-speaker transcript/MOM and no browser/API errors.
- Combined three-participant regression passed **15 checks**: independent Screen/Conversation/Balanced layouts; native API simulation for start/change/stop/restart; cancellation; full screen; live Polish captions; personal filters and typed chat; 60-second rotation; injected credential failure and recovery; Solo Speaker; signaling reconnection; document page/zoom/pan/annotation restoration; explicit takeover; mobile portrait/keyboard/landscape; track-ended cleanup; transcript/MOM and peer cleanup. Final result: **six committed host turns, zero missing, zero duplicate finals, eight persisted segments, MOM ready, zero browser/API errors**.
- A focused layout regression passed four additional checks at 320×568, 390×844, 390×554 and 667×375. All three viewing modes, readable Focus, nonoverlapping language/header controls, visible Leave control and no horizontal overflow were verified after the final CSS adjustment. Screenshots were visually reviewed.
- **Total: 91 automated tests plus 57 browser/capture checks = 148 passed; no failures in the final runs.** Earlier test-harness failures and corrected layout/end-state issues were rerun; no claim is made that every exploratory run passed.

All browser application tests target loopback and create isolated QA meetings using the existing services. Synthetic speech/camera fixtures exercise real OpenAI and LiveKit transport. Simulated display capture in the combined regression is separate from native capture validation. No existing user meeting was edited.

## Reproducing focused checks

Run the local development server with the existing private test credentials, then `npm test` and the localhost-only scripts `scripts/test-long-call-screen-share.mjs`, `scripts/test-native-capture.mjs`, `scripts/test-native-screen-share.mjs`, and `scripts/test-screen-share-layout.mjs`. The combined test uses the existing ignored audio/PDF fixtures under `.local/fixtures`. Native tests require the available desktop Chromium capture permission. Run `npm run build` separately from active browser tests because Vite/Wrangler reload local assets during a build. Private detailed reports and screenshots remain ignored under `.local`.

## Short performance sample

Native capture requested 1920×1080 at 15 fps and returned a 1920×1010 tab surface. Adaptive LiveKit video rendered at 960×505 in the receiver's current layout. In the five-second sample: two LiveKit peer connections before/after; zero dropped receiver frames out of 58; approximately 0.63 Mbps across the two outgoing screen layers; browser main-thread task time increased 0.183 seconds; JS heap decreased from 20.2 MB to 18.8 MB. These are a short functional sanity check, not a multi-hour performance guarantee.

## Boundaries and remaining validation

The requested 70-minute, 130-minute and three-hour soak tests are deliberately deferred. Physical mobile devices and every browser/OS audio combination are not covered; native tab audio was verified on the available Chromium/macOS setup. Window and whole-display selection were verified as native capture capabilities; full two-participant native application transport was tested with a browser tab.

Before a later authorized deployment, the prepared Durable Object binding/migration must accompany the Worker. No production environment variable or schema was changed in this pass. The existing runtime flag can disable proactive rotation with `REALTIME_SESSION_ROTATION=false`; default behavior is enabled with a 55-minute interval. No additional paid service, recording, or remote-control feature was introduced.

## Production freeze

Read-only Cloudflare checks before and after implementation identify the same deployment `de254a59-786a-4b2d-a7ea-6edefb136c7c` and version `6dd29707-1d53-465e-b5f5-a929fa2afd10` at 100%. Production remains at https://gti-meet.gti-global.workers.dev. Nothing has been pushed, merged or deployed.
