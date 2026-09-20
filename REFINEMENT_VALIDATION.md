# Focused production refinement — 19 September 2026

Production: https://gti-meet.vinuvinayanofficial.workers.dev

## Incident evidence

The original deployed Worker returned HTTP 429 from `/speech-session` before opening OpenAI. Historical Cloudflare errors also record repeated `/translate/live` 429 responses with “The AI demo allowance has been reached” after translations had already been delivered. That is the confirmed application stop condition. The initial two-browser reproduction and the historical query are retained privately under `.local/`.

All runtime spending checks, per-translation reservations, speech-extension budget checks, transcription/translation/segment message quotas, and the `AI_TOTAL_BUDGET_USD` deployment binding were removed. The deployment script excludes the retired setting. Legacy accounting rows/functions remain only for history and older deployment compatibility; current endpoints do not invoke them. No provider account or billing setting was changed.

The isolated control run changed only these backend gates, leaving the old client intact. It completed 376 seconds with 30 finalized microphone segments and ongoing captions after silence, alternating speakers, three subtitle languages, and a forced reconnect. It distinguishes the observed cost-gate failure from speculation about model access or frontend counters.

Runtime diagnostics returned HTTP 200: all required secrets present server-side, private storage buckets available, OpenAI project access confirmed for `gpt-live-transcribe`, `gpt-transcribe` and `gpt-4.1-mini`. The latter is used for text translation and minutes.

## Implementation

- Speech uses the actual LiveKit microphone track, 24 kHz PCM through the Worker, streaming transcription, and streamed text translation. Recovery recreates only the speech connection and finalizes retained in-flight audio. A bounded transport timeout frees stalled translation jobs; finalized source chunks remain queued and are processed in order per speaker.
- The bottom caption overlay is removed. The English-default panel takes desktop layout space, resizes between 320 and 420 px, and can collapse. Scrolling back disables auto-follow until the reader selects New translations.
- The panel groups consecutive chunks from the same participant into a speaker turn. A→B→A produces three turns. Finalized chunks remain available while the active chunk updates. Original immutable chunks remain the canonical evidence; `transcript_turns` is a database view over them. Completed turns receive meaning-preserving AI cleanup, cached as a derived translation. History and exports use the same grouping.
- Compare defaults A to the current file and accepts either an existing B or a direct upload. A successful upload immediately opens comparison. Side-by-side, image slider, coupled or independent zoom, pan, fit, swap and close preserve both files. Relative coordinates and slider position are shared.
- Text and comment annotations use document-relative inline composers. Enter/Cmd+Enter/outside-click save, Escape cancels, and saved marks reopen for viewing/editing/removal subject to existing author permissions. Pins remain compact markers. Drawing and snapshots still use canonical annotations.
- A small persistent files tray exposes existing files and Add file during presentation.
- The shared view handles a stale revision from the current authorized presenter with an atomic retry against the fresh revision, preserving presenter handover checks.

## Verification

Local automated checks: 29 tests for capability boundaries, caption queuing, language changes, canonical persistence and speaker grouping. Production build and privileged-value scan pass.

Production document test passes with two isolated browsers and no browser/API errors: join, remote video, English panel default, no bottom overlay; direct comparison upload; slider, zoom, swap and retained files; inline text save/edit/delete; coordinate stability through zoom; remote comment markers; freehand drawing; snapshot persistence; PNG/JPG/PDF rendering and page/pan synchronization; panel resizing/collapse; post-call files/history and generated minutes.

The sustained production test passed after 422.2 seconds (7 min 2 sec). It saved 49 unique finalized chunks, all with English translations, from both speakers. It verified uninterrupted single-speaker speech, A→B→A as three blocks, silence, Polish/Russian/English subtitle changes, scroll position, and a forced speech reconnect. Recovery took about 3.5 seconds while the LiveKit meeting remained connected. There were no uncaught browser errors or failed API responses. Minutes generation completed. Speech-onset to first visible interim translation: median 2354 ms, p95 2942 ms across 9 usable onset samples. Timings use the receiving browser's render event and microphone onset, not an HTTP response-header proxy. The clock is shared by the two local test browsers. These are controlled recorded-speech results, not a latency guarantee. Test artifacts and meeting capabilities remain in private `.local/` files and are not public assets.

Mobile production layout also passed at 390 px width. The final follow-up preserves PDF Version B page selection and saves cleanup for the last speaker turn during meeting end.

Final deployment: `89ff19e2-fda5-459a-91a4-c1b157c1060a`. The final production Polish/Russian pair test also passes: real microphone PCM, interim/final English in both directions, subtitle language changes, post-call transcript persistence, no browser exceptions or failed API responses. Expanded document checks cover panning Version B, Escape cancellation and outside-click saving.

Final-speaker end test also passed on the final deployment: 4 consecutive microphone chunks remained one speaker turn, and ending the meeting saved the full turn cleanup with the 15% figure and approval negation preserved.
