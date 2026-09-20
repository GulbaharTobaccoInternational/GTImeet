# GTI Meet validation

Validated 18 September 2026 against the live Cloudflare deployment. Automated browsers used isolated participant contexts, synthetic camera/audio devices, real LiveKit rooms, private Supabase records/storage, and real OpenAI API calls unless a failure was deliberately simulated.

## Confirmed

- Meeting creation, link copy, name-only joining, distinct participant identities, decoded remote video, received remote audio packets, camera/microphone toggles.
- Captions enabled with first-time English default; independent selection without reconnecting; Arabic direction; remembered choice after reload.
- Real streaming speech transcription, interim/final text translation, finalized transcript persistence, automatic title and grounded meeting minutes.
- Synthetic speech and both-direction text translation transport for English, Polish, Russian, Hindi, Malayalam, Pashto, Dari, Uzbek, Kazakh, French and Arabic.
- Follow-up language tests exposed number/recognition errors in automatic live transcription. A separate final-transcription pass improved the tested Hindi, Malayalam, Pashto, Kazakh and Arabic samples. This is sample evidence, not a linguistic accuracy certification.
- PDF, PNG, JPEG and WEBP private uploads and remote rendering. PDF pages, zoom, pan, laser, follow/unfollow, presenter handover and reload restoration.
- Freehand, ellipse, arrow, text note, decision pin, delete, clear, undo and redo synchronization.
- Saved screenshot with annotations, approval and optional note; side-by-side and slider comparison.
- Automatic meeting details/history; actual minutes PDF, transcript PDF, and TXT downloads. All exported test PDF pages visually checked, including Arabic shaping and page breaks.
- Simulated speech API failure retries while media stays available. Simulated permission denial gives recovery guidance. Upload-service failure permits retry without dropping the call.
- Forced LiveKit WebSocket interruption plus offline mode enters reconnection and restores the latest shared document state.
- Coordinated host-end completes for both participants. A focused browser test confirms the final-caption flush waits for an in-flight translation and does not resubmit already finalized text.
- Mobile home at 390 px has no horizontal overflow.
- Fifteen automated capability/audio tests pass. No privileged credential values in application source or browser build. Production dependency audit reports zero known advisories after updating PDF.js.

## Boundaries

Desktop Chromium is the tested browser. Real microphones, cameras, headsets, corporate firewalls, Safari/Firefox, long-duration meetings and native-speaker semantic quality have not been certified. Recognition remains sensitive to accents, background noise, names and interrupted speech. The app does not promise a fixed 1–2 second translated-caption delay. Early speech-only timing measurements do not represent end-to-end caption latency.

PPT/PPTX must be exported to PDF. Files are limited to 20 MB each. Browser storage holds private meeting access: clearing it loses this device's history access. Exported PDFs embed rendered page images; TXT supplies searchable/editable text. Abandoned rooms are finalized by a scheduled sweep rather than a configured LiveKit dashboard webhook.

The $30 AI guard uses conservative reservations. Speech now reserves small increments against PCM actually forwarded by the Worker, then releases unused reservation on connection close. The previous full-session reservation on each connection/retry was the cause of the production translation outage and has been replaced. It can stop AI earlier than the provider's actual billed amount. It never raises the authorized spending limit. Video, files and saved records remain usable when AI is unavailable. Test scripts that call OpenAI directly also incur usage; do not repeatedly run them during demo preparation.

## Production repair checks

The repair uses actual deployed services, two isolated Chromium processes and recorded speech through browser microphone capture. No API responses, transcript events, file persistence or shared-document state are mocked. English was tested first, then Polish and Russian. Both directions delivered interim and final English captions, language switching worked during the call, and each participant’s final transcript and translations were persisted.

JPG, PNG and PDF uploads reached the private production bucket and remote participant. PDF rendering, page, zoom and pan synchronization passed. Four concurrent completions and a later retry returned HTTP 200 with exactly one file record; the signed download matched the original bytes. Oversized uploads, unsupported MIME types and a disguised PDF were rejected.

All 54 caption targets returned translations. After English, Polish and Russian, deployed streaming speech and the final accuracy pass were checked for Hindi, Malayalam, Pashto, Dari, Uzbek, Kazakh, French and Arabic. Uzbek's rejected explicit language hint was corrected and retested. The final production log audit found no provider or persistence failures; all completed browser speech streams settled and released unused reservation.

Worker diagnostics verified runtime secret presence, OpenAI project model access and private bucket availability. The database audit confirmed all application tables have RLS, storage RLS is enabled, and speech accounting functions exist. Production logs establish the original duplicate-key upload failure and the exhausted internal reservation ledger. See [PRODUCTION_FIXES.md](PRODUCTION_FIXES.md).

## Reproducible checks

- `npm test`
- `npm run build`
- `node scripts/test-production-repair.mjs`
- `node scripts/test-production-repair.mjs --polish-russian`
- `node scripts/test-upload-retries.mjs`
- `node scripts/test-repaired-languages.mjs`
- `node scripts/worker-diagnostics.mjs`
- `node scripts/audit-production-repair.mjs`
- `node scripts/e2e.mjs --deployed`
- `node scripts/test-recovery.mjs`
- `node scripts/test-exports.mjs`
- `node scripts/test-caption-save.mjs` (local dev server; mocked translation, no API spend)
- `node scripts/check-client-secrets.mjs`
- `npm audit --omit=dev`

Private test reports, synthetic fixtures and screenshots are kept in ignored `.local/`; they are not seeded into the application's public home or a user's browser history.
