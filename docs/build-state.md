# Build state

Build blocks B1 to B6, then recording (B7) and submission (B8).

| Block | What                                       | Status               |
| ----- | ------------------------------------------ | -------------------- |
| B1    | Project skeleton, sign-in and first deploy | Done, deploy pending |
| B2    | Build block                                | Not started          |
| B3    | Build block                                | Not started          |
| B4    | Build block                                | Not started          |
| B5    | Build block                                | Not started          |
| B6    | Build block                                | Not started          |
| B7    | Record the demo video                      | Not started          |
| B8    | Write up and submit                        | Not started          |

## B1: deploy pending

Everything except the deploy is done and `pnpm run check` passes. The AWS CLI cannot sign in to this account yet (`aws login` is not supported for it and IAM users are not available), so these B1 steps wait:

- `pnpm run deploy:api` and `pnpm run deploy:web` (see README)
- AWS billing alarm
- Done check: a signed-up user creates a home on the live Amplify URL and still sees it after a reload

## Next block: B2

(prompt to be added)
