# Screen-sharing lifecycle repair — local preparation

This pass is local only. Do not push, merge to main, deploy, change production configuration, or apply any production migration until the user explicitly says `PUSH` again.

## Preserved baseline

- Production: https://gti-meet.gti-global.workers.dev
- Stable source and local `main`: `988fc19`.
- Rollback checkpoint: `baseline-long-call-screen-share-2026-09-23`.
- Read-only Cloudflare check at 2026-09-23 07:46 UTC: deployment `e5bcc916-9b54-4876-b662-bcc9864e3e66`, version `f0f83dfa-9f0d-4b65-8f61-df201319db7f`, 100% traffic.
- Existing feature branch: `feature/long-call-screen-share`, starting commit `a390e4b`.
- This record supersedes the deployment status and screen-lifecycle validation in `LOCAL_PREPARATION_VALIDATION.md`, which predates the failed deployment and its completed rollback.

## Root cause and repair

The earlier production native-source-change test closed the replacement tab as soon as the old native track ended. The hook installed its replacement `onended` callback only after asynchronous video replacement and audio publication. Closing the new source during that interval was missed. LiveKit correctly unpublished the ended screen, but the hook only rerendered on `LocalTrackUnpublished`; it left `capturing=true` and its owned-track array populated. Its periodic renewals could keep the stale floor alive. The presenter consequently remained at “Stop sharing” even though every captured native track had ended.

The receiver also used a delayed floor response to decide whether to open takeover confirmation. LiveKit video and ownership polling could arrive in either order. The server did not announce releases and only reconciled missing tracks after lease expiry.

The focused repair introduces one capture lifetime with early native and LiveKit end listeners, publication-specific unpublish cleanup, synchronous native-track shutdown, and one idempotent asynchronous cleanup promise. Requests and cleanup retain their own operation/claim identity. A successor invokes the native picker immediately but serializes its ownership claim behind the predecessor's cleanup. Late claim responses release only their own claim; canceled attempts cannot reopen takeover UI.

The server distinguishes an initial publishing reservation from an established screen. Once published, actual LiveKit screen/participant presence controls recovery, without waiting for a TTL. Releases notify the room. The client coalesces ownership refreshes, discards obsolete responses, and uses the actual visible presenter for immediate takeover confirmation.

Conversation Focus restores the previous Screen or Balanced preference. A deliberate Conversation collapse stays personal across stop/restart. Camera, microphone, document presentation, translation architecture, long-call/session manager, Interpreter, annotation, comparison, participant colors, and MOM implementation were not changed by this repair.

## Future deployment preparation — not applied

The active production version reports migration tag `rollback-to-baseline-2026-09-23` and no screen-floor binding. The local Wrangler configuration now retains the original creation and completed deletion migrations, then appends `screen-share-floor-v2` to recreate the ephemeral screen floor when a future deployment is explicitly authorized. No migration was applied to Cloudflare.

## Test methodology

All application tests address loopback and create isolated `LOCAL` QA meetings with the existing service credentials. They exercise real LiveKit transport, ownership endpoints, persisted document state, and OpenAI transcription/translation. Existing user meetings were not edited. No production Worker, runtime variable, route, traffic allocation, or Supabase schema was changed.

Native tab/window/display tests use browser `getDisplayMedia`, with Chromium's test flags selecting an actual OS/browser surface. Tab audio is checked for nonzero received audio in a second participant. Browser-native Stop tests are operated through Chromium's own banner or floating display-sharing notification, with no synthetic `ended` event. Synthetic camera/speech fixtures avoid using private microphone or camera content.

The separately labeled fault-injection test uses simulated display media and delayed **real** ownership requests to deterministically exercise canceled claims and duplicate end events. It does not replace the real native-capture tests.

## Reproduction

Start the existing local development server, then run:

- `npx vitest run --exclude '.local/**'` — excludes the ignored baseline rollback checkout, avoiding duplicate test counts.
- `node scripts/test-native-screen-share.mjs` — actual tab video/audio, source replacement, actual tab closure, restart and resource cleanup.
- `node scripts/test-screen-share-lifecycle.mjs` — four viewers, ten GTI stops, ten actual shared-tab closures, repeated presenter rotations, takeover, disconnect and leave.
- `NATIVE_STOPS=1 node scripts/test-screen-share-lifecycle.mjs` — ten real Chromium Stop Sharing clicks; the runner waits for native UI interaction and writes its current phase to `.local/screen-native-control.json`.
- `CAPTURE_MODE=window node scripts/test-screen-share-lifecycle.mjs` — three actual window-close/restart cycles. The next source window is pre-opened so the OS can enumerate it immediately.
- `CAPTURE_MODE=monitor NATIVE_STOPS=1 node scripts/test-screen-share-lifecycle.mjs` — two native entire-display stop/restart cycles. Keep the floating native sharing notification focused for UI control.
- `node scripts/test-screen-share-races.mjs` — delayed claim, immediate restart, duplicate end events, canceled claim versus another presenter.
- `node scripts/test-screen-share-compatibility.mjs` — real normal/fast speech, six targets, filters, native stop/restart, Solo Speaker, PDF/page/zoom/pan/notes/comments, layouts, reconnect, transcript and MOM. Two native UI stop clicks are required.
- `node scripts/test-screen-share-layout.mjs` — focused mobile geometry checks.

Build separately from active browser tests; changing compiled assets while Vite/Wrangler serve the app reloads test meetings. Detailed reports and screenshots stay ignored under `.local`. Set `TEST_CLIENT_IP=127.0.0.2` when repeated local QA exhausts the shared loopback client’s create-meeting quota. This simulates a separate local client without changing application rate limits; the runners are restricted to localhost. Native-capture actions explicitly foreground the meeting tab, matching a real user gesture after Chromium focuses the captured tab.

## Validation status

Completed locally on 2026-09-23. Final runs passed with no unresolved screen-sharing regression.

| Validation | Result |
| --- | --- |
| Current automated suite | 107 / 107 passed across 13 files; no failures |
| Build / type check | Passed |
| Worker dry run | Passed; explicitly exited without uploading |
| Privileged-value scan | Passed in frontend bundle, source, server, shared code, scripts and migrations |
| Native tab video/audio, replacement, actual tab closure, restart | 4 checks passed; nonzero received tab audio; no additional peer connections |
| Final four-participant lifecycle run | 30 checks passed; 10 GTI stops, 10 actual tab closures, 5 A → B → A rotations, active takeover, immediate takeover after tab closure, disconnect and leave |
| Browser-native tab Stop Sharing | 10 / 10 native clicks and restarts passed, plus independent-layout check |
| Native window capture | 3 / 3 window closures and restarts passed, plus layout check |
| Native entire-display capture | 2 / 2 native floating-control stops and restarts passed, plus layout check |
| Delayed requests / duplicate events / reconnect | 8 checks passed, including five reconnect → stop → immediate restart cycles |
| Combined compatibility | 17 checks passed; no browser or API errors in the final run |
| Mobile geometry | 4 viewports passed in all three viewing modes: 320×568, 390×844, 390×554 and 667×375 |

The eight browser reports contain 81 passed checks in total. The native Stop Sharing checks use real browser controls, while assertions and orchestration are automated. This count includes repeated cycles and is separate from the 107 unit/integration tests.

The combined run covered normal and fast speech, English/Polish/Russian/Hindi/Pashto/Dari targets, independent voice filters, source switching, native stops, Solo Speaker, fullscreen, all layouts, mobile controls, signaling reconnect, explicit takeover, and meeting end while the host was capturing. The restored PDF retained its file, page 2, 125% zoom, final pan, text note and comment. All 11 committed host speech turns persisted, with zero missing or duplicated host turns; 13 total transcript segments were saved, MOM reached ready, and all participant peer connections closed.

Earlier exploratory failures are retained in ignored local logs. They included the repaired canceled-claim UI race, background-tab native-capture rejection in the test harness, and a premature document-pan snapshot. The final compatibility run foregrounded each capture gesture and waited for the completed pan to persist before taking its reference snapshot. A separate layout rerun initially hit the unchanged 20-meetings-per-hour loopback client quota; it passed using a separate local client identity.

## Remaining limits and handoff

- Native capture was verified on this Mac in Chromium. Physical mobile devices and other browser/OS combinations were not tested; available audio/source options remain browser/OS dependent.
- Earlier local runs observed intermittent Supabase request timeouts (HTTP 503) that recovered on later requests. The final combined compatibility run had none. Persistence code was not altered in this focused pass.
- No multi-hour soak was run, as requested.
- No Git remote is configured. The code is prepared locally on `feature/long-call-screen-share`; an actual future Git push still requires a repository destination.
- No push, main merge, production deployment, production variable update, or production schema migration was performed.

## Final production verification

Read-only verification at 2026-09-23 08:57:42 UTC matched the initial checkpoint exactly: deployment `e5bcc916-9b54-4876-b662-bcc9864e3e66`, version `f0f83dfa-9f0d-4b65-8f61-df201319db7f` at 100%, migration tag `rollback-to-baseline-2026-09-23`, no screen-floor binding, baseline asset `/assets/index-BVYCjxJn.js`. The production homepage and health endpoint both returned HTTP 200. Local `main` and the rollback tag still resolve to `988fc19`.

Production remains unchanged. Wait for a new explicit `PUSH` instruction.
