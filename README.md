# Heimdall

Heimdall turns spare devices (an old phone, a tablet, a laptop) into "ears" around a home for deaf and hard-of-hearing people.
An ear recognises sounds like the doorbell or a smoke alarm on the device itself, and every receiver in the home gets an alert.

## What you need

- Node.js 26.15.0 (pinned in `.node-version`) and pnpm 12.29.0, both managed by [Vite+](https://viteplus.dev) (`vp`)
- For deploying: AWS CLI v2 and AWS SAM CLI

## Run it locally

```sh
vp install          # install dependencies
pnpm run browsers   # download the test browsers into node_modules (once)
```

The web app needs a deployed backend. After deploying (below), create `web/.env.local` with the stack's outputs (see `web/.env.example`), then:

```sh
pnpm run dev        # http://localhost:5173
```

## Check it

```sh
pnpm run check
```

This runs formatting, lint and type checks (`vp check`), the unit tests (Vitest) and a browser smoke test (Playwright, in Chromium, Firefox and WebKit). `pnpm run fix` fixes formatting and lint issues it can.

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
