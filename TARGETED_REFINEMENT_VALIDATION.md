**Targeted refinement validation — 20 September 2026**

Production: https://gti-meet.vinuvinayanofficial.workers.dev

Release: a80b0aac-3c05-4221-aadd-e460e0f4ecbb. Deployed 2026-09-20T13:51:00.761Z.

**Regression baseline**

Created Git commit 8c35495 and annotated tag `baseline-2026-09-20` before application edits. Credentials, local test artifacts and generated assets are ignored; the staged baseline passed a privileged-value scan. No new dependencies, API migrations, calling provider or translation architecture were introduced.

**Text annotation squash bug**

The old SVG used a square 1000 × 1000 viewBox with preserveAspectRatio=none. Fitting this to a rectangular document scaled glyphs differently in each direction. The deployed baseline PDF measured an X/Y scale ratio of 1.3333; portrait documents compress horizontally for the same reason.

The SVG now has the document's actual aspect ratio. Document-relative positions remain unchanged, and the existing document zoom is applied once. Text boxes use natural font measurements, minimum and maximum widths, padding, automatic height and word wrapping. Long unbroken words wrap at grapheme boundaries. SVG display and canvas snapshots share the same text layout rules. Inline editing remains at the clicked document location.

All three required examples passed on the shared PDF and portrait PNG: Hello; Increase logo by 15%; Please move the logo slightly upward and keep the product size unchanged. The corrected measured glyph scale ratio is 1.0000 at 100% and 125% zoom. Both participants have identical annotation coordinates and bounds. Long text wraps into three lines.

Rapid annotation regression also exposed saves completing in a different order from gestures. History now records gesture order immediately, and Undo/Redo waits for outstanding saves and history operations. A note being deleted cannot be edited during its pending deletion.

**Tooltips / control discoverability**

Existing icon controls have delayed, styled tooltips positioned outside their buttons, accessible labels/descriptions, keyboard focus support and Escape dismissal. This includes disabled Undo/Redo, document tools, zoom, fit, comparison, snapshots, call controls, participants and settings. Touch activation briefly announces/displays the selected annotation tool name. Touch pointer exit no longer prematurely dismisses that hint. Existing text labels in menus remain. No tooltip library was added.

**Participant color identification**

Eight restrained accents follow retained participant join order, so colors stay stable across refreshes and departures. Speaker borders, initials and names use the same accent. Names and initials remain visible; colors are supplementary. Blue and sage assignments matched across both isolated participants, and contiguous speech remains one speaker block.

**Translation ON/OFF**

A visible per-person switch hides the history panel and compact captions when OFF. Call audio, video and shared speech processing continue. ON restores the person's preferred caption language. ON/OFF and target language are remembered locally; new users default to ON and English. Independent production checks passed in both directions: B OFF while A receives Russian speech translated into English; A OFF while B receives English speech translated into Polish. Switching to Russian and restoring preferences after reload also passed. Shared processing is retained for other participants and transcript persistence.

**Noise / echo suppression**

Browser capture settings reported echoCancellation=true, noiseSuppression=true and autoGainControl=true before and after this pass. These were already enabled on initial capture and are now also explicit LiveKit room capture defaults. No additional audio processor, provider or paid noise-isolation service was added. Acoustic effectiveness on physical microphones was not measured.

**Translation latency**

| Measurement | Before | After |
| --- | ---: | ---: |
| Median voiced onset → first Polish caption paint | 5352 ms | 4819 ms |
| Sample p95 | 6087 ms | 5734 ms |
| Voiced onsets measured | 5 | 5 |

These are two small live runs using the same recorded English microphone fixture and Polish receiver. They are observations, not evidence of a statistically established speed improvement. No latency-critical pipeline behavior was changed. The existing 350 ms pause threshold, 10-second continuous-speech boundary, partial scheduling, transport and model selection were preserved. Streaming translations display immediately; accurate transcription and whole-turn cleanup refine them afterward. Timing instrumentation now counts visible history/overlay rendering rather than hidden panel rendering.

**Production regression results — PASS**

- Create meeting; join by link and code; isolated participants; remote video; camera off/on; microphone speech through LiveKit and the real Worker/OpenAI path.
- Interim and final translated chunks in English, Polish and Russian; personal ON/OFF; language persistence; speaker grouping and colors; history collapse, resize and manual scroll position; automatic compact captions.
- PNG, JPG and a three-page PDF uploaded through the deployed backend; shared file selection, page changes, zoom and pan; pointer, drawing, arrow, ellipse, text, comment pin, editing, deletion, Undo/Redo.
- Side-by-side and before/after comparison; coupled and independent zoom; version swap, fit and retained files; presenter handover, private exploration and resumed following.
- Persisted snapshots, ordinary participant leave, host end, both speakers' saved transcript, generated MOM and recent meeting history.
- Desktop 1440/1512 widths; iPhone-emulated WebKit 390 × 844; Android touch 412 × 915; landscape 844 × 390 and 667 × 375; focused mobile inline editor in a 390 × 554 contracted viewport. Short landscape places the personal switch beside call controls to preserve document space.
- 36 unit tests, TypeScript/Vite build, diff checks and privileged-value scans passed. No browser/API errors were recorded in passing production suites.
- Final deployed runtime diagnostics verified all required secret/configuration names, private Supabase file/snapshot buckets and project access to gpt-live-transcribe, gpt-transcribe and gpt-4.1-mini. 1065 sanitized Worker events were inspected with 0 application error log events. Browser shutdowns/reloads can produce transport cancellation events.

Production tests used isolated browser contexts with recorded audio delivered through microphone tracks and the actual backend; provider responses, file persistence and captions were not mocked. Physical iPhone/Android hardware and the native OS keyboard were not tested; mobile behavior was verified in browser device emulation and WebKit.

**Evidence**

Private detailed reports: `.local/targeted-before-report.json`, `.local/targeted-after-report.json`, `.local/targeted-controls-report.json`, `.local/targeted-review-report.json`, `.local/targeted-responsive-report.json`, `.local/targeted-landscape-report.json`, `.local/targeted-mobile-keyboard-report.json`. The responsive report contains successful iPhone/WebKit and Android cases; the corrected landscape case passed in its separate final report.

Screenshots: `.local/screenshots/targeted-before-annotations.png`, `targeted-after-annotations.png`, `targeted-portrait-notes.png`, `targeted-speakers-controls.png`, `responsive-focused-annotation-keyboard.png`, `responsive-phone-landscape-pdf.png`.
