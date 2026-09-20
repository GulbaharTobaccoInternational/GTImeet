> Historical report. Superseded by REFINEMENT_VALIDATION.md: application AI cost/translation quotas have been removed and the overlay replaced by speaker turns in the side panel.

# Live translation upgrade

Production: https://gti-meet.vinuvinayanofficial.workers.dev

Deployed version: `4a34874f-43a6-47b7-b753-1286018f1f0f`.

Status: implemented and deployed; long-speech production validation awaits approval to increase the original $30 total AI allowance to $35. The conservative ledger last read $29.93128. The cap has not been increased.

## Measured baseline

A real recorded English microphone sample was translated into Polish by the previous deployed client. These are elapsed times from the first voiced PCM frame sent by the browser, not from meeting entry:

| Stage | Elapsed |
| --- | ---: |
| Browser audio captured/sent | 0 ms |
| Transcription partial received | 1,041 ms |
| Translation request sent | 1,443 ms |
| Translation response headers | 3,400 ms |
| Translated text rendered in the client | 3,429 ms |

The baseline did not expose the Worker's audio-receive timestamp. The new path adds that timestamp, provider request/first-token timestamps, LiveKit publish/receive timestamps, and a browser-render event. A new end-to-end latency result must not be claimed until the prepared production test runs.

The measured translation request path took about 1.96 seconds until response headers. The frontend imposed another approximately 400 ms before requesting translation. Code inspection also identified final-accuracy and database-save waits before broadcasting a final turn, full-response JSON waits for final translations, and cancellation of interim streams when a final event arrived. This can conceal partial text and make perceived delay longer than the first-partial baseline.

## Implemented changes

- The same LiveKit microphone track supplies 24 kHz PCM. Audio frame size is reduced from 2,048 samples (85 ms) to 1,024 samples (43 ms). Conversational silence segmentation is reduced from 500 to 350 ms. Streaming transcription uses the documented `minimal` delay setting.
- Stable partial text is requested after approximately 100 ms initially, then coalesced at a 650 ms cadence. A pending first response is allowed to become visible. The next request takes the latest text; obsolete work is not queued indefinitely.
- Both interim and final translations stream tokens. The realtime transcript is displayed while the higher-accuracy final pass works; final correction replaces the same turn. Broadcasting and transcript saving begin independently.
- AI cleanup permits punctuation, capitalization and obvious fragment grammar only. It explicitly preserves names, numbers, deadlines, negation, uncertainty and approvals, and forbids invented commitments or summaries. Up to three preceding finalized source turns provide bounded pronoun/continuation context.
- Earlier readable text stays visible while a longer revision streams. Final completion can replace it with a shorter corrected translation. Errors retain history; recoverable failures show “Translation catching up…” and retry. Terminal allowance/access errors retain their real message.
- One canonical `transcript_segments` record stores each finalized source turn and its language translations. Interim text stays in memory. History restoration reuses these records, and speech-onset timestamps preserve chronological order after reload. Existing meeting history, title generation and minutes still read this table.
- The new translation endpoint combines rate/allowance setup in one database operation. Receipts settle against provider-reported token usage with a conservative margin, returning unused reservations. The spending ceiling and existing ledger are preserved.

## Live Translation panel

The right-hand panel is open by default and collapsible. It displays participant identity, language direction, timestamp, readable translated text, interim indication, and an optional “Show original” disclosure. Existing subtitle overlays remain available independently.

The feed follows new text only when the reader is near the bottom. Scrolling backward holds position and shows “New translations.” Language switching keeps history visible while the chosen language is retrieved. The panel becomes an overlay on narrow screens so the document remains accessible when it is closed.

## Completed checks

- 25 automated capability/audio/caption-engine checks passed.
- Production TypeScript/Vite build passed; privileged-value scan passed.
- Local component checks passed for in-place updates, history preservation, scroll anchoring, return-to-latest, original text, collapse/reopen and mobile layout.
- Deployed layout smoke test passed with a genuine uploaded PDF, including panel collapse/reopen and mobile. Microphone permission was intentionally disabled for this test, so it is not evidence of translation performance.
- Production accounting migration `005_translation_accounting.sql` applied.

## Required validation still pending

`node scripts/test-live-interpretation.mjs` is prepared to open two isolated browser processes and use real speech recordings through microphone capture, real OpenAI translation, LiveKit delivery and Supabase persistence. It covers at least 32 seconds of continuous speech, evolving foreign-language text, reverse spoken turns, backward scrolling during new translations, language switching, reconnect, panel controls, and the canonical post-call transcript. It records all five requested latency stages and a median/p95 comparison. It has not yet been run because the original spending cap lacks sufficient headroom.

Private evidence: `.local/translation-baseline.json`, `.local/translation-panel-report.json`, `.local/translation-layout-production-report.json`. Test audio and capabilities remain in ignored `.local/` files.

References: [OpenAI realtime transcription](https://developers.openai.com/api/docs/guides/realtime-transcription), [latency optimization](https://developers.openai.com/api/docs/guides/latency-optimization), [GPT-4.1 mini pricing](https://developers.openai.com/api/docs/models/gpt-4.1-mini).
