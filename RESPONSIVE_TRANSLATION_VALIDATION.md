# Responsive live translation validation

Production: https://gti-meet.vinuvinayanofficial.workers.dev/

Deployment: 588bbef5-73a0-4d31-98c8-75e2d671943f

Validated 2026-09-19T06:59:21.986Z.

## Implemented behavior

- Mobile portrait enters with history collapsed. Opening Live Translation uses a 40% bottom sheet. Dragging explicitly expands it to 80%; dragging down returns to partial or collapsed. Ratios use the available call workspace after header, controls and safe areas.
- At sufficient width, history uses a resizable 320–420 px side panel in layout. Wide phone landscape uses a 320 px side panel; narrow landscape retains the sheet.
- Both video tiles retain their own layout space. Mobile uses contained video to keep the camera frame visible.
- Closed history automatically shows the newest two rendered subtitle lines. Open history suppresses the overlay. A persistent setting disables the overlay explicitly. Subtitles sit above presentation tools when a document is open.
- Speech-bubble history button, live indicator, 44 px phone call controls, readable 16 px mobile translation text, compact speaker metadata, and contiguous speaker turns.
- Finger gestures pause auto-follow immediately. New translations brings the reader back to the latest text. Closing and reopening preserves a reader’s position.
- Visual viewport height/offset and safe-area insets keep the call inside the visible screen. Mobile document tools scroll horizontally to preserve document height.
- Fixed a departure bug discovered during testing: leaving an ongoing call only flushes the departing speaker’s active cleanup turn; ending the entire meeting still flushes the final turn for everyone. Canonical transcript persistence remains active.

## Production browser matrix

All scenarios used isolated browser participants, LiveKit video and data, recorded speech through the browser microphone into the deployed transcription/translation services, and a persisted shared PDF. No API or caption responses were mocked.

| Scenario | Engine | CSS viewport | Open history height | Video tile dimensions while open | Result |
|---|---|---|---|---|---|
| iphone-390-touch | chromium | 390 × 844 | 252 px | 370 × 179; 370 × 179 | Pass |
| iphone-390-webkit | webkit | 390 × 844 | 282 px | 370 × 201; 370 × 201 | Pass |
| iphone-430-webkit | webkit | 430 × 932 | 317 px | 410 × 228; 410 × 228 | Pass |
| android-412-touch | chromium | 412 × 915 | 281 px | 392 × 201; 392 × 201 | Pass |
| phone-landscape | chromium | 844 × 390 | 254 px | 205 × 254; 205 × 254 | Pass |
| desktop | chromium | 1440 × 980 | 783 px | 1032 × 384; 1032 × 384 | Pass |

Verified real remote video, English default, subtitle/history switching, explicit overlay setting, sheet detents, internal scrolling, preserving manual scroll, new-translations follow, PDF rendering and synchronized zoom. Portrait scenarios also exercised contracted viewports. Chromium phone scenarios use native browser touch dispatch and actual browser safe-area emulation (47 px top / 34 px bottom); wide landscape includes side insets. WebKit scenarios use iPhone device emulation, touch taps and pointer drags.

## Additional checks

- 667 × 375 touch-enabled landscape retains sheet and two visible video tiles
- Live English speech → pl history and compact subtitles
- Live English speech → ru history and compact subtitles
- Real focused annotation stays visible in 390 × 554 keyboard-sized viewport, uses 16 px text, saves to backend and reaches B

Build, 33 unit tests, and client-secret scan passed. An isolated WebKit regression using captured QA captions also passed six append/close/reopen cycles. Targeted production reruns completed the device matrix after defects discovered in earlier runs were corrected.

## Service and deployment verification

Production diagnostics confirmed required runtime secrets, configured model access, and private storage buckets. OpenAI credits were exhausted partway through the test run; the user funded the API account and live testing resumed successfully. Provider credit exhaustion now shows the real cause and stops futile reconnection loops. No application spending cap was reintroduced. Future builds retain content-hashed assets so browsers already in a meeting can still load their meeting-history page after a deployment.

## Test scope

These are mobile-device emulations in Chromium and WebKit, not desktop resizing alone. Physical iPhone/Android hardware and native OS keyboards were not available to this automation. Keyboard/browser-chrome constraints were tested with focused real form/annotation controls and contracted visible device viewports.

Private detailed reports: .local/responsive-production-report.json and .local/responsive-language-keyboard-report.json. Screenshots: .local/screenshots/responsive-*.png. No meeting access tokens or signed file URLs are included in this report.
