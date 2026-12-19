# Heimdall

Heimdall turns spare devices (an old phone, a tablet, a laptop) into "ears" around a home for deaf and hard-of-hearing people.
An ear recognises sounds like the doorbell or a smoke alarm on the device itself, and every receiver in the home gets an alert.

Sound recognition runs on the ear device with Google's YAMNet model (through MediaPipe). Audio never leaves the device. Model and test clip credits are in [CREDITS.md](CREDITS.md).

Built solo for Winter Hacks (WeMakeDevs x AWS Builder Center, December 2026), Open track.

**Live on AWS:** https://main.d2o3ns11z79oer.amplifyapp.com (the AWS SAM stack `heimdall` in ap-southeast-2, Sydney). Sign up, sign in with the same account on two devices, and open **Ear** on one and **Receiver** on the other.

<p>
  <img src="docs/screenshots/alert-doorbell-phone-light.png" alt="A phone screen filled in blue: a bell icon, Doorbell, Hall, Heard at a time, and a large Got it button" width="200">
  <img src="docs/screenshots/receiver-phone-dark.png" alt="The receiver in the dark theme: connected, alerts on, and a history with Missed and Acknowledged badges" width="200">
  <img src="docs/screenshots/ear-listening-phone-light.png" alt="The ear page listening in the hall, with a level meter and the whistle count" width="200">
</p>

## For judges: Heimdall in two minutes

**The problem.** A deaf or hard-of-hearing person misses the doorbell, a baby crying in another room, the pressure cooker's whistles, and in the worst case the smoke alarm. Dedicated alert systems exist, but they cost money and need fitting. Most homes already have a spare phone or an old laptop in a drawer.

**What Heimdall does.**

- **Ears:** a spare device left in a room, on its charger, with the Heimdall page open. It listens and recognises four sounds: doorbell, smoke alarm, baby crying, and a pressure cooker whistle.
- **Receivers:** the person's own phone, and a family member's. When an ear hears something, every receiver in the home is alerted with a push notification that vibrates the phone, and the whole screen flashing in the sound's colour. An open receiver page also vibrates in a pattern of its own for each sound.
- **Never relies on sound:** each sound has its own colour, icon and word: doorbell blue, smoke alarm red, baby crying purple, cooker orange.
- **Alerts that are not missed:**
  - An alert repeats every 15 seconds until someone taps **Got it**. That one tap acknowledges it for everyone in the home.
  - A doorbell, baby or cooker alert gives up after a minute and shows as **Missed**.
  - A smoke alarm never gives up.
- **Cooker mode:** the ear counts the whistles (one long whistle counts once) and alerts when the chosen count is reached, for example "Cooker done: 3 whistles, Kitchen".
- **One device is enough:** in single-device mode, one phone both listens and alerts. Each extra device covers another room.

**Privacy by design.** Recognition runs in the ear's browser. Only the sound's label, the room's name and the time leave the device, never audio.

**How it works on AWS.**

```
 Ear (browser)                      AWS                                     Receivers (browsers)
 microphone -> YAMNet  --label-->   API Gateway WebSocket -> Lambda hub ---> open pages: full-screen alert
 (MediaPipe, on device)             DynamoDB (homes, alerts, devices)   \--> Web Push: notification + vibration
                                    Step Functions (repeat every 15 s, until Got it or missed)
                                    Cognito (sign-in), HTTP API (homes, Got it from a notification)
                                    Amplify Hosting (the web app)
```

Everything is one AWS SAM template (`api/template.yaml`), deployed with one script. The hub's logic does not depend on where it is hosted, so the same code runs as Lambda functions on AWS and as a small local server for development and tests.

**Where to look in the code.**

| What                                                    | Where                                                  |
| ------------------------------------------------------- | ------------------------------------------------------ |
| Sound recognition and the whistle counter               | `web/src/listen.ts`, `shared/src/detection.ts`         |
| The hub: routing, one alert per sound, acknowledgements | `api/src/hub.ts`                                       |
| Repeating and missed alerts                             | `api/src/hub.ts` (`repeat`), `api/src/sfn-repeater.ts` |
| AWS resources                                           | `api/template.yaml`                                    |
| Full-screen alert, history, setup screen                | `web/src/receiving.tsx`, `web/src/ReceiverPage.tsx`    |
| Design tokens and contrast check                        | `web/src/index.css`, `web/src/contrast.test.ts`        |
| Tests that play real recordings into the ear            | `web/e2e/clips.spec.ts`, clips in `fixtures/clips/`    |

**How it is tested.** `pnpm run check` runs about 200 tests:

- unit tests for detection, the hub, the stores and the Lambda handlers;
- the same storage tests against DynamoDB Local;
- browser tests in Chromium, Firefox and WebKit;
- tests that play CC0 recordings (a doorbell, a smoke alarm, a crying baby, cooker whistles, and a blender, a TV, running water and music that must not trigger anything) into the ear through a fake microphone;
- end-to-end tests from an ear to receivers, including push, repeats and Missed.

`pnpm run test:phone` drives a real Android phone over USB.

**Limits, stated plainly.**

- A web page cannot listen in the background, so an ear's page has to stay open, ideally on a charger.
- The four sounds come from a general-purpose model. A noisy kitchen may need its thresholds tuned.
- Android vibrates a push notification with its own default pattern, not the per-sound pattern sent with it, and only when vibration is on for the site's notifications (Android Settings, Apps, Chrome, Notifications, the site). The notification names the sound, and an open receiver page vibrates in the sound's own pattern.
- Every device of a home signs in with the same account; there are no invitations yet.

Screens in light and dark, on a phone and a laptop, are in [docs/screenshots](docs/screenshots).

## What you need

- Node.js 26.15.0 (pinned in `.node-version`) and pnpm 12.29.0, both managed by [Vite+](https://viteplus.dev) (`vp`)
- Docker Desktop, for the DynamoDB storage tests (DynamoDB Local, image `amazon/dynamodb-local:3.3.2`)
- For deploying: AWS CLI v2 and AWS SAM CLI

## Run it locally

```sh
vp install          # install dependencies
pnpm run browsers   # download the test browsers into node_modules (once)
```

Sign-in and homes need a deployed backend: after deploying (below), create `web/.env.local` with the stack's outputs (see `web/.env.example`). Without it, those screens say they are not configured yet, and the ear page still works. Then:

```sh
pnpm run dev        # http://localhost:5173
```

## Check it

```sh
pnpm run check
```

This runs formatting, lint and type checks (`vp check`), the unit tests (Vitest), a browser smoke test (Playwright, in Chromium, Firefox and WebKit), the clip tests, the ear-to-receiver tests, the push tests, and the repeat and setup-screen tests (their hub repeats every 1.5 s and gives up after 4.5 s, so they take seconds), plus a check that every text colour meets WCAG AA contrast in both themes. The hub storage tests run the same cases against the in-memory store and the DynamoDB store, the latter in a DynamoDB Local container that the tests start and stop. `pnpm run check` runs those only when Docker is reachable and prints "skipped: Docker not running" otherwise; `pnpm run check:dynamo` runs them on their own. The clip tests play each WAV in `fixtures/clips/` into the ear page through Chrome's fake microphone and check the sounds it detects; the ear-to-receiver tests play clips into an ear and check that receivers get the alerts through the local hub. `pnpm run fix` fixes formatting and lint issues it can.

To re-record the model's score traces in `fixtures/traces/` (replayed by the unit tests), run `RECORD_TRACES=1 pnpm --filter web run e2e --project clips`.

## Try the ear

Run `pnpm run dev`, open http://localhost:5173/#/ear, press **Start listening** and play a clip from `fixtures/clips/` near the microphone. The ear page works without signing in.

## Try ears and receivers on one computer

The local hub passes alerts between ears and receivers before anything is deployed. It keeps everything in memory, and every device joins one home with no sign-in.

1. Add `VITE_HUB_URL=ws://localhost:5190` to `web/.env.local`.
2. Run `pnpm run hub` in one terminal and `pnpm run dev` in another.
3. Open http://localhost:5173/#/receiver, give the device a name and press **Start receiving**.
4. In another tab or window, open http://localhost:5173/#/ear, name the room and press **Start listening**, then play a clip.

An alert takes over the receiver's whole screen in the sound's colour (doorbell blue, smoke alarm red, baby crying purple, cooker orange, always with an icon and the sound's name), flashing, with vibration on phones that support it. **Got it** acknowledges it for every device in the home. Until someone does, the hub sends the alert again every 15 seconds. A doorbell, baby crying or cooker alert stops after a minute and shows as **Missed** in the history; a smoke alarm repeats until someone acknowledges it. Ticking **Also alert on this device** on the ear page is single-device mode: one phone both listens and alerts.

The receiver remembers its name and that it was receiving, so opening it from a notification starts receiving again. **Set up your phone** on the receiver page walks through installing the app, notifications, Android's Flash notifications and waking the screen, and sends a test alert to that device only.

## Push alerts on an Android phone (USB, no deploy)

Push alerts reach a receiver even when its page is closed or the screen is off. With the phone on USB, `adb reverse` makes the phone's `localhost` reach the laptop, and `localhost` counts as a secure page, which push needs. The laptop and phone both need the internet, because pushes go through the browser's push service.

Once:

1. Make the push keys: `pnpm run push-keys`. This writes `api/.env` (the private key; git ignores it) and the public key into `web/.env.local`. Also add `VITE_HUB_URL=ws://localhost:5190` to `web/.env.local`.
2. On the phone, turn on USB debugging: Settings, About phone, tap Build number seven times, then Developer options, USB debugging.
3. Connect the phone by USB and allow USB debugging when it asks. `adb devices` should list it as `device` (`adb` is in the Android SDK platform-tools).

Each time:

1. Forward the two ports: `adb reverse tcp:5173 tcp:5173` and `adb reverse tcp:5190 tcp:5190`.
2. Run `pnpm run hub` in one terminal (it should say "Push: on.") and `pnpm run dev:phone` in another. `dev:phone` listens on 127.0.0.1, which `adb reverse` reaches.
3. On the phone, open Chrome at http://localhost:5173/#/receiver, name it "My phone", press **Start receiving**, then **Turn on alerts** and allow notifications.
4. On the laptop, open http://localhost:5173/#/receiver, name it "Laptop" and press **Start receiving**. In another window, open http://localhost:5173/#/ear, set Room to "Kitchen" and press **Start listening**.
5. Turn the phone's screen off and play `fixtures/clips/doorbell.wav` through the laptop's speakers.

The phone buzzes with "Doorbell: Kitchen", and again every 15 seconds until someone acknowledges it. Expand the notification and tap **Got it**: the laptop's receiver shows "Acknowledged by My phone". Tapping the notification itself opens the receiver page. In cooker mode the phone gets a push when the target is reached ("Cooker done: 3 whistles, Kitchen"); the open receiver page shows the live count.

### The phone test

`pnpm run test:phone` runs the steps above by itself: it links the ports over adb, opens the receiver in a new tab in the phone's Chrome, turns the screen off, plays the doorbell clip into a laptop ear, checks that the phone posted the "Doorbell: Kitchen" notification and ran the doorbell's vibration, checks that it repeats, then presses **Got it** in the phone's tab and checks that the laptop shows the acknowledgement and the repeats stop. It starts its own `dev:phone` server and hub on 5173 and 5190, so stop `pnpm run dev` and `pnpm run hub` first. Turn on alerts on the phone once beforehand (step 3 above). It touches only Chrome and the Heimdall tab it opens: what it reads from the phone is filtered on the phone to this alert's notification and Chrome's notification vibrations. Screenshots of the Heimdall tab go to `web/phone-output/` (git-ignored).

## Demo scenarios and screenshots

- `pnpm run demo` plays five scenarios in real time and records each as a video in `web/demo-output/` (git-ignored): the main flow (doorbell to receiver, Got it), the cooker's three whistles, single-device mode, a doorbell missed after a minute, and a smoke alarm repeating until acknowledged. About 4 minutes.
- `pnpm run screenshots` saves every screen, on a phone and a laptop, in the light and dark theme, to `docs/screenshots/`. About 2 minutes.

Both use their own web server and hub (ports 5183 and 5192), so they can run alongside `pnpm run dev`.

## Deploy it (AWS)

Everything runs in one AWS SAM stack named `heimdall`, in ap-southeast-2 (Sydney) unless `AWS_REGION` says otherwise:

- Cognito for sign-in, and one DynamoDB table for homes, live connections, alerts and push subscriptions
- an API Gateway HTTP API: the homes routes (signed in) and `POST /push-ack` (a notification's "Got it", no sign-in)
- an API Gateway WebSocket API, the live hub: `$connect` checks the Cognito ID token the web app sends, then ears' events reach every receiver in the home
- a Step Functions state machine that repeats an unacknowledged alert: it waits 15 s, runs the repeat function (push again, or mark it missed), and goes round again until the alert is acknowledged or missed
- Lambda functions (Node.js 24, arm64) for both APIs; the hub function sends Web Push alerts
- an Amplify Hosting app for the web app

The push keys live in SSM Parameter Store under `/heimdall/push` (`public-key`, and `private-key` as a SecureString). The deploy makes them the first time; they are never in the repo or the template.

1. Give the AWS tools credentials, any way they accept. For example:

   ```sh
   export AWS_PROFILE=<profile>      # a profile from aws login, SSO or aws configure
   # or keys, such as a sandbox account's:
   export AWS_ACCESS_KEY_ID=... AWS_SECRET_ACCESS_KEY=... AWS_SESSION_TOKEN=...
   ```

   In PowerShell: `$env:AWS_PROFILE = "<profile>"` (or the three `$env:AWS_...` key variables).

2. Deploy:

   ```sh
   bash scripts/deploy.sh           # macOS, Linux, Git Bash
   .\scripts\deploy.ps1             # Windows PowerShell
   ```

   It checks the credentials, makes the push keys in SSM if they are missing, bundles the Lambda functions with esbuild, runs `sam build` and `sam deploy`, writes the stack's settings to `web/.env.production.local` (git-ignored), builds the web app and publishes it to Amplify Hosting as a manual deploy (no Git connection). It prints the live URL (`https://main.<app id>.amplifyapp.com`).

To publish only the web app again: `pnpm run deploy:web`.

To remove everything: `sam delete --stack-name heimdall` from `api/`, then delete the two `/heimdall/push` parameters in SSM.

The live hub follows API Gateway's limits: an idle connection closes after 10 minutes and any connection after 2 hours. The web app reconnects by itself.
