# Production hostname change

Verified 21 September 2026 (Asia/Dubai).

Production: https://gti-meet.gti-global.workers.dev/
Worker: `gti-meet`
Cloudflare account subdomain: `gti-global`
Deployed version: `18cc0651-94ec-4473-9290-90eaf148b86e`

## Configuration

- Discovered the active account subdomain directly from the Cloudflare API.
- Updated only deployed `APP_URL` and `ALLOWED_ORIGINS` secrets through Wrangler's bulk-secret operation. All other bindings were retained.
- Confirmed the new origin is accepted (HTTP 200) and the previous origin is rejected (HTTP 403).
- Updated the saved deployment URL, deployment secret cache, documentation generator, and all seven tracked documentation links that contained the previous production hostname. Existing integration tests obtain their origin from the updated deployment record.
- Share links use `location.origin`; API requests and speech sockets use the current page origin. No frontend configuration change was required. The deploy script already discovers the current Cloudflare subdomain on each deployment.
- No application code or feature behavior changed. No application build was run. The Worker script checksum matches the preceding version, and the frontend index hash remained identical across the secret update.
- A source/build scan found no previous-host references in `src`, `server`, `scripts`, `dist` or `public`. Historical private reports/logs and Git history retain their original evidence; they are not active deployment configuration.

## Webhook status

Inspected LiveKit Cloud project **GTI Meet MVP** (`p_n8o1vji8exl`) and confirmed its server URL matches the application's configured `gti-meet-mvp-qa7vrrm4.livekit.cloud` server. Settings → Webhooks explicitly reports no configured webhooks. There is no old webhook destination to update, and no new webhook was created.

The existing receiver is available at `https://gti-meet.gti-global.workers.dev/api/livekit/webhook`. Its signature validation remains in place. No other application callback/webhook origin configuration exists.

## Production test

`node scripts/test-production-hostname.mjs` passed against the new production URL using two isolated Chromium sessions, recorded microphone fixtures and real LiveKit/OpenAI/Supabase services.

1. Loaded the application and created a real meeting.
2. Used the application's Copy meeting link control and read the clipboard; its hostname matches the new production URL.
3. Opened that copied link in a second isolated browser and joined the same meeting.
4. Verified two participants, decoded remote video, and playing remote audio.
5. Verified Russian microphone speech produces finalized English captions, then English speech produces finalized Polish captions after changing the receiving language.
6. Uploaded a real PDF through private storage, rendered it on both participants, and synchronized page and zoom.
7. Ended the meeting for everyone; both participants reached meeting history. Both speakers' finalized transcript, the PDF record and completed MOM persisted.
8. Recorded zero browser errors, zero failed application API responses and zero HTTP/WebSocket requests to the previous account hostname.

Private evidence: `.local/hostname-change-report.json`, `.local/hostname-production-test.json`, and `.local/screenshots/hostname-production-meeting.png`.

This is a hostname migration acceptance test. The previously documented extended-call CPU-limit issue was outside this change; no account plan, CPU allowance or speech implementation was altered.
