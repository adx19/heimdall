# Heimdall

Heimdall turns spare devices (an old phone, a tablet, a laptop) into "ears" around a home for deaf and hard-of-hearing people.
An ear recognises sounds like the doorbell or a smoke alarm on the device itself, and every receiver in the home gets an alert.

Sound recognition runs on the ear device with Google's YAMNet model (through MediaPipe). Audio never leaves the device. Model and test clip credits are in [CREDITS.md](CREDITS.md).

## What you need

- Node.js 26.15.0 (pinned in `.node-version`) and pnpm 12.29.0, both managed by [Vite+](https://viteplus.dev) (`vp`)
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

This runs formatting, lint and type checks (`vp check`), the unit tests (Vitest), a browser smoke test (Playwright, in Chromium, Firefox and WebKit), the clip tests, the ear-to-receiver tests and the push tests. The clip tests play each WAV in `fixtures/clips/` into the ear page through Chrome's fake microphone and check the sounds it detects; the ear-to-receiver tests play clips into an ear and check that receivers get the alerts through the local hub. `pnpm run fix` fixes formatting and lint issues it can.

To re-record the model's score traces in `fixtures/traces/` (replayed by the unit tests), run `RECORD_TRACES=1 pnpm --filter web run e2e --project clips`.

## Try the ear

Run `pnpm run dev`, open http://localhost:5173/#/ear, press **Start listening** and play a clip from `fixtures/clips/` near the microphone. The ear page works without signing in.

## Try ears and receivers on one computer

The local hub passes alerts between ears and receivers before anything is deployed. It keeps everything in memory, and every device joins one home with no sign-in.

1. Add `VITE_HUB_URL=ws://localhost:5190` to `web/.env.local`.
2. Run `pnpm run hub` in one terminal and `pnpm run dev` in another.
3. Open http://localhost:5173/#/receiver, give the device a name and press **Start receiving**.
4. In another tab or window, open http://localhost:5173/#/ear, name the room and press **Start listening**, then play a clip.

The receiver shows each alert with a screen flash (and vibration on phones that support it), and **Acknowledge** tells every device in the home. Ticking **Also alert on this device** on the ear page is single-device mode: one phone both listens and alerts.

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

The phone buzzes with "Doorbell: Kitchen". Expand the notification and tap **Got it**: the laptop's receiver shows "Acknowledged by My phone". Tapping the notification itself opens the receiver page. In cooker mode the phone gets one push when the target is reached ("Cooker done: 3 whistles, Kitchen"); the open receiver page shows the live count.

## Deploy it (AWS)

Everything runs in one AWS SAM stack named `heimdall`: Cognito (sign-in), DynamoDB, an API Gateway HTTP API with a Lambda function, and an Amplify Hosting app for the web app.

1. Sign the AWS CLI in with your console credentials, into a profile of your choice, and give the profile your region:

   ```sh
   aws login --profile <profile>
   aws configure set region <region> --profile <profile>
   ```

2. Point the tools at that profile for this shell:

   ```sh
   export AWS_PROFILE=<profile>          # PowerShell: $env:AWS_PROFILE = "<profile>"
   ```

3. Deploy the backend (builds the Lambda with esbuild, then `sam deploy`):

   ```sh
   pnpm run deploy:api
   ```

4. Deploy the web app to Amplify Hosting. This is a manual deploy, with no Git connection: the script builds `web/` with the stack's outputs, zips `web/dist`, uploads it with `aws amplify create-deployment`, starts the job with `aws amplify start-deployment` and waits for it:

   ```sh
   pnpm run deploy:web
   ```

   It prints the live URL (`https://main.<app id>.amplifyapp.com`).

To remove everything: `sam delete --stack-name heimdall` from `api/`.
