# Build state

Build blocks B1 to B6, then recording (B7) and submission (B8).

| Block | What                                                       | Status                                    |
| ----- | ---------------------------------------------------------- | ----------------------------------------- |
| B1    | Project skeleton, sign-in and first deploy                 | Done, deploy pending                      |
| B2    | Sound recognition and the whistle counter                  | Done, waiting on the laptop speaker check |
| B3    | Ears and receivers, deploy route being switched to Amplify | Items 1, 2 and 4 done; item 3 held        |
| B4    | Push alerts, cooker mode end to end, single-device check   | Done                                      |
| B5    | Build block                                                | Not started                               |
| B6    | Build block                                                | Not started                               |
| B7    | Record the demo video                                      | Not started                               |
| B8    | Write up and submit                                        | Not started                               |

## B1: deploy pending

Everything except the deploy is done and `pnpm run check` passes. The AWS CLI cannot sign in to this account (`aws login` is not supported for it and IAM users are not available). AWS CloudShell does not start on this account either, so the deploy route is being switched to Amplify (see B3). These B1 steps wait:

- `pnpm run deploy:api` and `pnpm run deploy:web` (see README)
- AWS billing alarm
- Done check: a signed-up user creates a home on the live Amplify URL and still sees it after a reload

## B2: sound recognition and the whistle counter

Done: YAMNet through MediaPipe Tasks Audio on the ear page (`#/ear`), the YAMNet class map and detectors in `shared/`, CC0 test clips with credits, clip tests through Chrome's fake microphone, and replay tests of the recorded traces. `pnpm run check` passes.

Waiting on the user: on the laptop, the ear page detects a doorbell and counts whistles when the clips play through the speakers.

## B3: ears and receivers, deploy route being switched to Amplify

CloudShell does not start on this account, so the B1 deploy is still blocked. The backend may move from SAM to Amplify's own backend setup, depending on the user's Amplify test. Until that is settled, nothing is deployed and the WebSocket API is not added to the SAM template.

Prompt (agreed plan):

1. Message schemas in `shared/` (Zod), test-first: what an ear and a receiver send over a live connection (join, event, ack) and what the server sends back (alert, whistle count, acknowledged, history, error). An ear sends only the label; the room comes from its join, the time from the server. Never audio.
2. Routing logic in `api/`, test-first against an in-memory store. Handlers are written against a small storage interface and a send function, so they work the same whether SAM or Amplify deploys them:
   - an ear's event reaches every receiver in the same home and no other home
   - two ears hearing the same doorbell within a few seconds give one alert, not two
   - an acknowledgement reaches everyone in the home
   - a receiver that was offline sees the event in history when it reconnects
   - single-device mode: one phone is both ear and receiver
3. Held: the WebSocket API in the SAM template, the DynamoDB storage for connections and alerts, and the token check on connect. These wait until the deploy route (SAM or Amplify) is decided.
4. A plain receiver page (`#/receiver`): each alert, a screen flash, vibration where the phone supports it, and an Acknowledge button. The ear page sends its detected events. A local hub (in-memory, no sign-in) lets both pages be tested together on one computer before the deploy. Both pages get a smoke test.
5. Left for B4: Web Push, and the check of vibration patterns on Android.

Done when: `pnpm run check` passes, including a browser test where a clip played into the ear page shows an alert on the receiver page and the acknowledgement reaches both. Nothing pushed.

Status: items 1, 2 and 4 are done and `pnpm run check` passes, including the browser tests through the local hub (a doorbell reaches two receivers and one's acknowledgement reaches the other; single-device mode; the whistle count and "cooker done"). Item 3 waits for the deploy route. To wrap the hub when deploying: `makeHub` in `api/src/hub.ts` needs a `HubStore` (`api/src/hub-store.ts`; DynamoDB version still to write), a send function (API Gateway's post-to-connection, or the chosen service's equivalent) and the user id from a verified Cognito token on connect. The web app reads the hub address from `VITE_HUB_URL` and sends the ID token as `?token=`.

## B4: push alerts, cooker mode end to end, single-device check

AWS is still blocked (account activation case open with AWS Support), so everything runs against the local hub. New server code sits behind small interfaces: storage (`HubStore`, now with push subscriptions) and the `Notifier` (`api/src/notifier.ts`, with web-push 4.0.0 behind it in `api/src/web-push-notifier.ts`).

Done:

- Installable app: `web/public/manifest.webmanifest` (192, 512 and maskable 512 placeholder icons) and the service worker `web/public/sw.js`.
- Push keys made locally with `pnpm run push-keys`: the private key only in `api/.env` (git-ignored), the public key in `web/.env.local`.
- "Turn on alerts" on the receiver page, and on the ear in single-device mode; permission is asked only after the tap. The subscription is stored through the hub's storage.
- Each new alert is pushed to every subscribed device in the home, never another home, never for a merged repeat; 404 and 410 remove the subscription. Notification title names the sound and room, with a vibration pattern per sound and a "Got it" action that acknowledges through the hub (`POST /push-ack` with the subscription's endpoint). Tapping opens the receiver page. Cooker mode pushes once at the target.
- Tests: push routing unit tests with a fake sender; the web-push sender's 404 and 410 handling; browser tests for the manifest and service worker, subscribing, a recorded push and the "Got it" acknowledgement, and single-device subscribing. Headless Chromium refuses to show notifications, so showing them is checked on the phone.
- README: steps for an Android phone over USB (`adb reverse`, `pnpm run dev:phone`).

Phone check passed (Android phone over USB): with the screen off, playing the doorbell clip to the laptop's Kitchen ear made the phone buzz with "Doorbell: Kitchen", the vibration followed the doorbell's pattern, and "Got it" showed as acknowledged on the laptop.

## Next block: B5

(prompt to be added)
