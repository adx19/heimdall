# Build state

Build blocks B1 to B6, then recording (B7) and submission (B8).

| Block | What                                                       | Status                                     |
| ----- | ---------------------------------------------------------- | ------------------------------------------ |
| B1    | Project skeleton, sign-in and first deploy                 | Done, deploy pending                       |
| B2    | Sound recognition and the whistle counter                  | Done (speaker check passed 18 Dec)         |
| B3    | Ears and receivers, deploy route being switched to Amplify | Done; item 3 built in B4b, not deployed    |
| B4    | Push alerts, cooker mode end to end, single-device check   | Done                                       |
| B4b   | Deploy-ready backend in SAM                                | Done, waiting on AWS credentials           |
| B5    | Design, repeating alerts, phone setup, demo scenarios      | Done except the phone test (phone off USB) |
| B6    | B6a: README for judges, submission checklist, video script | B6a done (18 Dec)                          |
| B7    | Record the demo video                                      | Not started                                |
| B8    | Write up and submit                                        | Not started                                |

## B1: deploy pending

Everything except the deploy is done and `pnpm run check` passes. The AWS CLI cannot sign in to this account (`aws login` is not supported for it and IAM users are not available). AWS CloudShell does not start on this account either, so the deploy route is being switched to Amplify (see B3). These B1 steps wait:

- `pnpm run deploy:api` and `pnpm run deploy:web` (see README)
- AWS billing alarm
- Done check: a signed-up user creates a home on the live Amplify URL and still sees it after a reload

## B2: sound recognition and the whistle counter

Done: YAMNet through MediaPipe Tasks Audio on the ear page (`#/ear`), the YAMNet class map and detectors in `shared/`, CC0 test clips with credits, clip tests through Chrome's fake microphone, and replay tests of the recorded traces. `pnpm run check` passes.

Laptop speaker check passed (done by the user on 18 Dec at 12:17): with the clips played through the laptop's speakers, the ear detected the doorbell, the smoke alarm and 3 cooker whistles.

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

Status: items 1, 2 and 4 are done, and item 3 was built in B4b (below) and `pnpm run check` passes, including the browser tests through the local hub (a doorbell reaches two receivers and one's acknowledgement reaches the other; single-device mode; the whistle count and "cooker done"). Item 3 waits for the deploy route. To wrap the hub when deploying: `makeHub` in `api/src/hub.ts` needs a `HubStore` (`api/src/hub-store.ts`; DynamoDB version still to write), a send function (API Gateway's post-to-connection, or the chosen service's equivalent) and the user id from a verified Cognito token on connect. The web app reads the hub address from `VITE_HUB_URL` and sends the ID token as `?token=`.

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

## B4b: deploy-ready backend in SAM

The AWS account is still blocked (support case open, decision at Sat 19 Dec 08:00). This block made the backend ready to deploy the moment any working credentials exist. Nothing was deployed.

Done:

- SAM template (`api/template.yaml`): a WebSocket API (`$connect`, `$disconnect`, `$default`, stage `live`) on one hub function, `POST /push-ack` on the HTTP API with no authorizer, a `byTime` local index on the existing table, and the push keys read from SSM under the `PushKeysPath` parameter (default `/heimdall/push`). Output `HubUrl`. Functions are bundled by `api/scripts/build.ts` and marked `SkipBuild`, so `sam build` uses the bundles.
- `api/src/dynamo-hub-store.ts`: the DynamoDB `HubStore`, test-first. `api/tests/hub-store-contract.ts` holds the cases every store must pass; they run on the memory store and on DynamoDB Local in Docker (`amazon/dynamodb-local:3.3.2`, started and stopped by the test). The DynamoDB Local run is `pnpm run check:dynamo`; `pnpm run check` runs it only when Docker is reachable.
- Lambda wrappers: `ws-handler.ts` (token check with aws-jwt-verify 5.2.1 on `$connect`; 401 for a bad token, 403 with no home yet), `apigw-send.ts` (post to connection; Gone means gone), `push-ack.ts` (shared with the local hub), `lambda-hub.ts` (builds the hub, reads the push keys from SSM once per container).
- Deploy: `scripts/deploy.sh` and `scripts/deploy.ps1`. They check credentials (any source: a profile, keys in environment variables), make the push keys in SSM if missing (`api/scripts/push-keys-ssm.ts`), bundle, `sam build`, `sam deploy`, then `scripts/deploy-web.ts` writes `web/.env.production.local` from the outputs, builds and publishes to Amplify Hosting, waiting at most 10 minutes for the Amplify job. Both scripts were run with no credentials and stop at the credentials check.
- Checks: `pnpm run check` (40 shared, 69 api, 25 Playwright, then 16 on DynamoDB Local), `sam validate --lint` and `sam build` pass.

Not checked until it runs on AWS: the token check against a real user pool, posting to connections, reading SSM, CORS on `/push-ack` from the Amplify origin, and whether SAM CLI accepts an `aws login` profile (if not, use keys in environment variables).

Next, once credentials work: run the deploy script, then the B1 done check, the billing alarm, and a live check (ear on the laptop, receiver on the phone, push and "Got it").

## B5: design, alerts that won't be missed, phone setup and demo scenarios

Prompt (agreed plan):

B5: Design, alerts that won't be missed, phone setup and demo scenarios (Fri 18 Dec, until 00:30 IST)

Read ../CLAUDE.local.md and docs/build-state.md first. Tell me the weekly usage % now and at the end; stop at 97%. If you reach it, commit, record exactly where you stopped in docs/build-state.md, and wait for the Saturday reset.

Users are deaf or hard of hearing: never rely on sound. Keep all new server code hosting-neutral, like the hub.

1. Alerts that repeat until acknowledged (test-first):
   - After an event, the hub re-sends the push to receivers that haven't acknowledged it every 15 seconds (same notification tag, so it re-alerts instead of stacking), until someone taps Got it.
   - Doorbell, baby crying and cooker stop repeating after 1 minute and are marked "missed" in history.
   - Smoke alarm never stops repeating until acknowledged.
   - Behind a "repeater" interface: timers in the local hub; for AWS, add the matching piece to the SAM template (Step Functions wait loop or EventBridge Scheduler, whichever is simpler and on the Free plan) and pass sam validate --lint and sam build. Do not deploy.

2. "Set up your phone" screen, linked from the receiver page:
   - a checklist: install Heimdall to the home screen; allow notifications; turn on Android's Flash notifications (Settings > Accessibility > Flash notifications: camera and/or screen flash); turn on wake screen for notifications if the phone has it;
   - a "Send a test alert" button that alerts this device only.

3. Design (bold and high-contrast; follows the phone's light or dark theme):
   - A colour per sound, always with an icon and a word, so colour is never the only signal: doorbell blue, smoke alarm red, baby crying purple, cooker orange. Check text contrast meets WCAG AA in both themes.
   - Use Atkinson Hyperlegible (SIL Open Font License, self-hosted, licence noted in credits) unless you find a clearly better legible, licensed choice; say which.
   - Design tokens as CSS custom properties. Follow CLAUDE.local.md's design rules (no default look).
   - Receiver: an incoming alert takes over the whole screen (big sound name, room, time, one huge Got it button) and flashes in the sound's colour (one gentle pulse with reduced motion). History below with Missed and Acknowledged badges.
   - Ear: room, a big Start listening button, a calm live level meter, the whistle target stepper.
   - Home: choose Ear or Receiver, with one line explaining each.
   - Search the modern-web-guidance skill before UI, CSS, forms and accessibility code.

4. Phone tests over adb (pnpm run test:phone, not part of pnpm run check). My Android phone is on USB with debugging on. Limits: only Chrome and Heimdall; never read, print or screenshot other apps, notifications, messages, photos or files (filter notification state to Heimdall titles only); no installs, no settings changes, only Heimdall screenshots into a git-ignored folder. The test: adb reverse the ports, open the receiver in the phone's Chrome, screen off, play the doorbell clip into the laptop ear, check the "Doorbell: Kitchen" notification was posted and the doorbell vibration ran, check it repeats until acknowledged, then acknowledge and check the laptop shows it. Add to cleanup.md: turn off USB debugging after the hackathon.

5. Demo scenarios as Playwright tests with video recording on (saved to a git-ignored folder): main flow (doorbell to receiver, Got it); cooker 3 whistles; single-device mode; a missed alert after 1 minute; a smoke alarm repeating until acknowledged.

Done when: pnpm run check passes, pnpm run test:phone passes on my phone, and the screens look finished on the phone and the laptop in both themes (attach screenshots of each screen in light and dark to docs/screenshots, committed).

Commit in small steps. Ask before pushing. Update docs/build-state.md and Project facts.

Status (Fri 18 Dec, evening):

- Item 1 done, test-first. `Repeater` interface in `api/src/hub.ts`; the hub's `repeat(homeId, alertId)` pushes again (same alert id, so the same notification tag; the service worker sets `renotify`) and alerts open pages again, or past one minute marks the alert missed (`missed: true`, a `missed` message to the home). A smoke alarm never gives up. Local hub: `timerRepeater` (`api/src/timer-repeater.ts`); `REPEAT_EVERY_MS` and `MISSED_AFTER_MS` can be shortened by environment for tests. AWS: a Standard Step Functions wait loop (`RepeatStateMachine`: Wait 15 s, invoke `RepeatFunction`, Choice "again") started per alert by `stepFunctionsRepeater`; picked over EventBridge Scheduler because one-time schedules run only to the minute. `sam validate --lint` and `sam build` pass; not deployed.
- Item 2 done: `#/setup` (shares the receiver's connection). Install (uses the browser's install prompt when offered), notifications (Turn on alerts), Flash notifications and wake screen (ticked by hand, remembered). "Send a test alert" shows the full-screen alert here and pushes to this device's subscription only (hub message `test`; not stored).
- Item 3 done. Font: Atkinson Hyperlegible Next (the Braille Institute's 2025 revision, variable weight 200 to 800, OFL 1.1), self-hosted from the `@fontsource-variable` package so the font files stay out of the repo. Tokens in `web/src/index.css`; `web/src/contrast.test.ts` checks every text pair against AA in both themes. Icons drawn for Heimdall (`web/src/icons.tsx`). The receiver remembers its name and that it was receiving (Zod-checked localStorage). The modern-web-guidance skill is not installed on this PC, so it could not be searched.
- Item 4 written (`pnpm run test:phone`, `web/phone/`), not passed yet. First run (about 20:30): the phone dropped off USB during the test (`adb devices` empty afterwards) and the test hung until its 4-minute limit; it now has time limits on every phone request, checks the phone is still connected, and logs each step. Cleanup line added. Runs on 18 Dec (22:28 to 23:02): Chrome on Android answers DevTools only while in front and refuses `/json/new`, so the test brings Chrome forward and opens its tab with `Target.createTarget`; it now checks the phone's notification vibration is on before starting. Last run: the phone joined, the doorbell was pushed and the "Doorbell: Kitchen" notification was posted with the screen off, but Android did not vibrate: Chrome's notification channel for `localhost:5173` has vibration off (`mVibrationEnabled=false`, not changed by the user). Android 8 and later use the channel's vibration, not the pattern in the notification. Not passed yet. 23:12 rerun, after the user turned on vibration for localhost:5173 in Chrome's site notification settings: same result; the channel Android uses (`web:http://localhost:5173;13442069065626637`) still has vibration off and no user-changed fields, so that setting did not reach it. 23:16, with the user's OK: the channel's own Android settings screen was opened over adb (`android.settings.CHANNEL_NOTIFICATION_SETTINGS`, channel `web:http://localhost:5173;13442069065626637`) and its Vibration switch tapped on (found with a uiautomator dump of that screen only); the channel then read `mVibrationEnabled=true`. Rerun: the doorbell notification vibrated with the screen off (23:16:49) and again on the repeat (23:17:05), but with Android's default pattern (350, 250, 350 ms), not the doorbell's (200, 100, 200 ms): Android ignores the per-notification pattern and the channel has none. The test fails at its "doorbell vibration" check, which looks for the doorbell's own pattern. Not passed. The user approved accepting any vibration from Chrome's notification for the alert (the sound's own pattern is checked only on the open receiver page), and the test was changed. 23:21 rerun: the notification was posted, the phone vibrated for it with the screen off, and it was pushed and vibrated again on two repeats (these steps now pass); it then failed taking the Heimdall tab's screenshot before pressing Got it (`Page.captureScreenshot timed out on the phone`), so Got it and the laptop's acknowledgement were not reached. Not passed yet. Likely next fix: bring the test's own tab to the front (`Page.bringToFront`) before the screenshot, or make the screenshots best effort. README and video script corrected: a push notification vibrates, not in a per-sound pattern.
- Review fixes from the screenshots: an alert now pulses towards white in both themes (it pulsed towards the dark page colour in dark mode), and while an alert is up nothing else is rendered (no header, no history, nothing to scroll) until Got it; the ear's model scores sit behind a collapsed Details toggle. `web/e2e/takeover.spec.ts` covers both themes. The hub browser tests now run one at a time: they share one home, and an alert now covers every receiver in it.
- Item 5 done: `pnpm run demo` (5 scenarios, all pass, videos in `web/demo-output/`). `pnpm run screenshots` wrote `docs/screenshots/` (home, setup, receiver, ear, ear listening, and an alert per sound; phone and laptop; light and dark).
- `pnpm run check` passes (40 shared, 31 web, 89 api, 29 Playwright, 19 DynamoDB Local).

## B6a: judges' README, submission checklist, video script (18 Dec, 23:00 to 23:20)

- README: a "For judges" section at the top (problem, what it does, privacy, how it works on AWS with a diagram, where to look in the code, how it is tested, limits) and three screenshots.
- `docs/submission.md`: the event's requirements as a checklist, the steps before recording, and the facts the form needs (the writeup itself goes on the form).
- `docs/video-script.md`: a 2:50 script with times, screens, narration as burned-in captions, and recording notes; it ends on the AWS console.

## 19 Dec: live on AWS, detection fixes

- Live at https://main.d2o3ns11z79oer.amplifyapp.com (stack `heimdall`, ap-southeast-2). The user's first live check: the laptop ear heard a cooker whistle and the phone got the alert, and then also a false smoke alarm.
- Fixed: YAMNet also scores a loud tonal whistle as "Alarm" (up to 0.96). A frame now counts towards a smoke alarm only when its smoke score is at least 3 times its whistle score. Three CC0 clips with long whistles (two kettles and a pressure cooker) are now clip tests: one whistle each, no smoke alarm. Two of them set off the smoke alarm before the fix.
- The ear already asked for the raw microphone (no echo cancellation, noise suppression or gain control); a test now checks it asks for and gets that. Why clips played through Windows Media Player were not detected on the live site is not explained yet; the cause is likely outside the browser.
- The phone test brings its tab forward before screenshots and carries on if one fails; not rerun (phone not connected).
- Redeployed with the fix (about 11:25).

## Next

The phone test rerun, the live check, the phone test with site vibration on, then B7 (recording) and B8 (submission).
