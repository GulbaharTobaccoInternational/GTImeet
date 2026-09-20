> Historical report. Superseded by REFINEMENT_VALIDATION.md: application AI cost/translation quotas have been removed and the overlay replaced by speaker turns in the side panel.

# Production incident repair — 18 September 2026

Production: https://gti-meet.vinuvinayanofficial.workers.dev

Deployed Worker version: `7698687e-6c31-42ac-9b82-783dedad1c8c`.

## Translation root cause

The deployed speech-session endpoint returned HTTP 429 before reaching OpenAI. The application's conservative allowance ledger had reached $29.914 of its authorized $30 ceiling. Each old speech connection or retry permanently reserved a $1.50 one-hour allowance, without releasing unused capacity. The browser replaced the actual allowance error with a generic reconnect message and retried indefinitely.

The OpenAI key and project ID existed in the Worker. Protected diagnostics executed inside production verified nonempty required runtime values, an HTTP 200 model-list response, and project access to `gpt-live-transcribe`, `gpt-transcribe`, and `gpt-4.1-mini`. Authentication, model access, storage configuration and CORS were not the initial cause.

The replacement path uses the same microphone track that LiveKit publishes. The browser sends 24 kHz PCM to a same-origin Worker WebSocket. The Worker authenticates the OpenAI streaming transcription connection, forwards actual interim/final events, and meters the audio. A final `gpt-transcribe` pass improves each spoken turn; `gpt-4.1-mini` translates text for each recipient's selected language. LiveKit transports caption collaboration events between participants.

Short-lived, single-use speech tickets replace browser-owned provider sessions. Speech reserves $0.03 per minute of forwarded PCM and returns unused reservation when the stream closes. Reconnection clears obsolete pending speech state. Provider HTTP/error bodies and persistence failures now have server-side diagnostic logs. Terminal allowance failures retain their real cause instead of retrying forever.

The $30 limit was preserved. A one-time, audited adjustment released $3.90 of demonstrably unused reservation for one completed 76-second test meeting; $0.60 was retained for its three issued connections, and all other historical reservations were left untouched. This conservative ledger is not an OpenAI invoice.

Further language testing exposed OpenAI's rejected explicit Uzbek `uz` hint. Uzbek and Pashto use automatic recognition with language context; Dari uses Persian with Dari context. All remain available. During implementation, Worker binary audio handling was explicitly set to ArrayBuffer after a deployed test showed that the default Blob representation dropped the PCM frames.

## File upload root cause

Cloudflare's stored production logs for the reported incident show `/uploads` HTTP 200, `/uploads/complete` HTTP 200, then a duplicate `/uploads/complete` HTTP 503. The first request had already stored the JPEG and inserted its meeting-file record. The second request hit PostgreSQL error `23505`, violating `meeting_files_pkey`, and interrupted presentation before a view update was sent.

Production reproduction confirmed the same database error and logged its stack. Required tables and private storage buckets existed. The fix makes file and snapshot completion idempotent, including concurrent requests: authenticated retries return the same record and conflict-safe insertion creates only one row. The server still validates actual stored size, the signed ticket, meeting membership, and file signatures. Signed upload/download URLs and persistence remain mandatory.

## Verification evidence

The tests used real Cloudflare, Supabase, LiveKit and OpenAI services. Browser tests launched two isolated Chromium processes with recorded speech supplied through browser microphone capture. They did not mock API responses, captions, storage or shared-document state.

| Check | Result |
| --- | --- |
| English speech, A → B and B → A | Interim and finalized English captions displayed |
| Polish and Russian speech, both directions | Interim/final English captions, persisted transcripts and translations |
| Initial caption state | Enabled, English selected |
| Change caption languages in the active call | Polish and Russian captions appeared without leaving the call |
| Both microphone streams | Nonzero PCM reached deployed OpenAI streams and generated real events |
| Speech reconnect | New authenticated stream established; LiveKit call remained connected |
| Remaining priority speech languages | Hindi, Malayalam, Pashto, Dari, Uzbek, Kazakh, French and Arabic returned streaming text, final accuracy transcripts and English translations |
| All 54 caption targets | Nonempty translations through the deployed endpoint |
| JPG, PNG and PDF | Actual private uploads and remote display |
| PDF | Rendered for both participants; page, zoom and pan synchronized |
| Four concurrent completions + sequential retry | All HTTP 200; exactly one persisted file record |
| Signed download | Bytes matched the original PDF |
| Invalid uploads | Oversize, unsupported MIME and disguised PDF rejected |
| Runtime configuration | All required Cloudflare bindings present; server-side secret/model/storage diagnostics passed |
| Database | Required tables/functions present, application and storage RLS enabled; no public access policies |
| Source verification | 15 capability/audio tests passed; production build passed; no privileged credential values in browser assets/source |

The final audit at 18:40 UTC inspected 325 production log events since the last deployment and found no provider, persistence or failed HTTP responses. Superseded streaming translations and page navigation accounted for 38 client-canceled requests. All five speech streams from the English and Polish/Russian browser tests were closed and settled. The final English test forwarded 144.98 seconds across three streams including its deliberate reconnect; $0.15 held became a $0.04522 conservative audio charge.

The final conservative allowance ledger was $28.17182, leaving approximately $1.83 under the original $30 ceiling. This includes retained historical reservations and is not the provider's billed total. No limit increase was made.

Private reports are in `.local/repair-english-report.json`, `.local/repair-polish-russian-report.json`, `.local/repaired-languages-report.json`, `.local/upload-retry-report.json`, `.local/worker-diagnostics.json`, and `.local/production-repair-audit.json`. Test capabilities and recordings stay in ignored local files.

Recorded speech establishes the working technical pipeline. It does not certify every accent, real microphone environment, long-duration call or native-speaker semantic quality. The final accuracy pass corrected errors observed in the initial Pashto and Kazakh samples. Existing browser tabs must reload to load the repaired speech client.
