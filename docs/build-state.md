# Build state

Build blocks B1 to B6, then recording (B7) and submission (B8).

| Block | What                                       | Status                                    |
| ----- | ------------------------------------------ | ----------------------------------------- |
| B1    | Project skeleton, sign-in and first deploy | Done, deploy pending                      |
| B2    | Sound recognition and the whistle counter  | Done, waiting on the laptop speaker check |
| B3    | Build block                                | Not started                               |
| B4    | Build block                                | Not started                               |
| B5    | Build block                                | Not started                               |
| B6    | Build block                                | Not started                               |
| B7    | Record the demo video                      | Not started                               |
| B8    | Write up and submit                        | Not started                               |

## B1: deploy pending

Everything except the deploy is done and `pnpm run check` passes. The AWS CLI cannot sign in to this account (`aws login` is not supported for it and IAM users are not available). The deploy goes through AWS CloudShell at the start of B3. These B1 steps wait:

- `pnpm run deploy:api` and `pnpm run deploy:web` (see README)
- AWS billing alarm
- Done check: a signed-up user creates a home on the live Amplify URL and still sees it after a reload

## B2: sound recognition and the whistle counter

Done: YAMNet through MediaPipe Tasks Audio on the ear page (`#/ear`), the YAMNet class map and detectors in `shared/`, CC0 test clips with credits, clip tests through Chrome's fake microphone, and replay tests of the recorded traces. `pnpm run check` passes.

Waiting on the user: on the laptop, the ear page detects a doorbell and counts whistles when the clips play through the speakers.

## Next block: B3

(prompt to be added)
