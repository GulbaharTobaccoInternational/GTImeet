# GTI Meet

Live app: https://gti-meet.gti-global.workers.dev

The account hostname change and its production checks are recorded in [HOSTNAME_CHANGE_VALIDATION.md](HOSTNAME_CHANGE_VALIDATION.md).

A no-login video meeting and design-review application with independently translated captions, shared PDF/image presentation, annotation, snapshots and meeting minutes.

## Run locally

Node.js 22 or newer is required. Dependencies and private environment files are already configured on this computer.

```sh
npm run dev
```

Open http://127.0.0.1:5173. This command starts both the website and its secure API. For a new checkout, install dependencies with `npm ci` and configure `.dev.vars` from `.env.example` first.

## Build, test and deploy

```sh
npm test
npm run build
npm run deploy
```

`npm run test:e2e` runs the local two-browser integration test. `node scripts/e2e.mjs --deployed` tests the saved Cloudflare deployment. These tests use real services, synthetic media and normal OpenAI API usage. Fixtures are prepared with `node scripts/prepare-fixtures.mjs`. Never run service integration tests with unrelated production credentials.

Deployment credentials live only in `.setup.env`; application secrets live only in `.dev.vars`. Neither is committed. `scripts/deploy.mjs` uploads runtime secrets directly to the user's Cloudflare account, excluding setup credentials. The canonical migrations are in `migrations/`. `npm run setup:cloud` applies the initial schema and creates private buckets.

The detailed verification record and practical limits are in [VALIDATION.md](VALIDATION.md). Production incident findings and repair evidence are in [PRODUCTION_FIXES.md](PRODUCTION_FIXES.md). The latest streaming/panel changes and their validation status are in [LIVE_TRANSLATION_UPGRADE.md](LIVE_TRANSLATION_UPGRADE.md).

## Demo flow

1. Create meeting and enter a display name.
2. Copy the invitation link; open it on a second device and enter a second name.
3. Allow microphone/camera permissions. Translation starts automatically in English. The collapsible Live Translation panel keeps the conversation visible beside the call or shared document; the latest subtitles remain available over the stage.
4. Each person independently chooses their caption language. Under More options, “I speak” can improve recognition, especially for languages with variable automatic recognition.
5. Present a PDF/image. Change page, zoom, pan, point, draw and add a decision pin. The other participant follows unless they choose Explore freely.
6. Capture a snapshot or approve/request changes to the visible view. Compare two files or two PDF pages, then hand over control.
7. The host ends the meeting for everyone. Wait for the minutes, inspect the transcript and download PDFs or text. The record remains in each participating browser’s history.

## Architecture

- React/TypeScript and Vite; browser-loaded PDF.js, vector annotations, canvas snapshots, browser-rendered Unicode PDFs.
- Cloudflare Worker/Hono API, with short-lived LiveKit credentials and signed, single-use speech-stream tickets issued server-side. The Worker owns the OpenAI connection; provider credentials never reach browsers.
- LiveKit carries individual audio/video tracks and small collaboration events. Files are uploaded once to private Supabase Storage.
- Supabase stores meetings, participants, finalized utterances, files, annotations, snapshots and structured minutes. Tables have RLS enabled with no anonymous/public access. Only the capability-validating server uses a privileged key.
- Each participant receives an unguessable signed meeting capability, stored on their own browser. Meeting codes permit joining active calls, not browsing historical records.
- The LiveKit microphone track also supplies 24 kHz PCM to a same-origin Worker WebSocket. The Worker streams it to `gpt-live-transcribe`, which provides fast interim speech text. `gpt-transcribe` checks short, in-memory microphone turns before persistence. Raw microphone audio is not saved by this application. `gpt-4.1-mini` translates text and generates grounded minutes with snapshot context.
- Pashto and Uzbek remain selectable. The API rejects their explicit `ps` and `uz` language hints, so the app uses the language context with automatic recognition instead. Dari uses a Persian language hint with Dari context.
- A database-atomic presenter revision prevents competing document control. Pointer/stroke previews are throttled. Durable state is fetched after reconnecting.
- Leaving the last participant or explicit host-end generates minutes. A scheduled sweep handles abandoned rooms after several minutes. The signed LiveKit webhook endpoint is also available if configured in the project dashboard.
- The application has no AI spending ceiling, token quota, translation-message quota, or cost-triggered shutdown. Provider account limits still apply. Authentication and file validation remain enforced.

## Scope and operational limits

Supported shared files: PDF, PNG, JPEG, WEBP, at most 20 MB each. PPT/PPTX is not accepted; export slides to PDF. Meeting history depends on the participating browser's stored capability, so clearing site storage removes that device's access. PDFs render Unicode through the browser and embed page images; text downloads are provided for searchable/editable records.

Desktop Chromium is the primary verified browser. Synthetic audio/video tests do not establish real device permissions, acoustic performance, native-speaker translation quality, or a guaranteed 1–2 second end-to-end latency. Low-resource language recognition can still vary despite the final accuracy pass.
