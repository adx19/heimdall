#!/usr/bin/env bash
# Deploys Heimdall to AWS: push keys in SSM, the SAM stack, then the web app on Amplify Hosting.
# Credentials: whatever the AWS CLI, SAM CLI and AWS SDK find, so any of these works:
#   AWS_PROFILE=<profile>                                   (aws login, SSO or a named profile)
#   AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN   (keys in the environment)
# Region: AWS_REGION, or ap-southeast-2 (Sydney) when it is not set.
# Run from anywhere: bash scripts/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."
export AWS_REGION="${AWS_REGION:-ap-southeast-2}"
export AWS_DEFAULT_REGION="$AWS_REGION"
export SAM_CLI_TELEMETRY=0
# Git Bash on Windows would otherwise turn arguments like /heimdall/push into Windows paths.
export MSYS2_ARG_CONV_EXCL='*' MSYS2_ENV_CONV_EXCL='*'

SAM=sam
command -v sam >/dev/null 2>&1 || SAM=sam.cmd
command -v "$SAM" >/dev/null 2>&1 || { echo "SAM CLI not found. Install it, then run this again." >&2; exit 1; }
command -v aws >/dev/null 2>&1 || { echo "AWS CLI not found. Install it, then run this again." >&2; exit 1; }

echo "== Checking AWS credentials (region $AWS_REGION)"
aws sts get-caller-identity --query Arn --output text >/dev/null ||
  { echo "No working AWS credentials. Set AWS_PROFILE or the AWS_* key variables first." >&2; exit 1; }

echo "== Push keys"
pnpm --filter @heimdall/api run push-keys:ssm

echo "== Backend"
pnpm --filter @heimdall/api run build
(cd api && "$SAM" build && "$SAM" deploy --region "$AWS_REGION")

echo "== Web app"
node scripts/deploy-web.ts
