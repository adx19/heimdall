# Submission checklist

Winter Hacks (WeMakeDevs x AWS Builder Center), 17 to 20 Dec 2026. Rules: https://www.wemakedevs.org/aws/winter/rules

The writeup is written on the event's form, not here. This page is the checklist and the facts the form needs.

## What the rules ask for

- [x] Public repository: https://github.com/adx19/heimdall
- [x] Work started on or after Thu 17 Dec 2026, 08:00 IST (first commit 17 Dec).
- [x] Uses AWS, deployed: the SAM stack `heimdall` (`api/template.yaml`) in ap-southeast-2, deployed with `scripts/deploy.ps1` on 19 Dec 2026 (redeployed 20 Dec 2026). Live at https://main.du5gw32g4zxzf.amplifyapp.com.
- [ ] Demo video on YouTube, 3 minutes or less, public or unlisted, showing Heimdall working on AWS. Script: [video-script.md](video-script.md).
- [ ] Short writeup on the event's form.

## Before recording

- [x] Deploy, and note the Amplify URL in the README (19 Dec).
- [ ] Live check on the deployed stack: laptop ear in the kitchen, Android phone as the receiver, a doorbell, the repeat, Got it from the notification, and the laptop showing "Acknowledged by My phone". First part done on 19 Dec: the laptop ear heard a cooker whistle and the phone got the alert.
- [ ] On the phone, vibration is on for the Heimdall site's notifications (Chrome, Notifications, the site) and for notifications in general.
- [ ] A test user and home made in Cognito for the demo; no real personal details on screen.
- [ ] Do Not Disturb off on the phone, and other notifications cleared, so only Heimdall shows on screen.
- [ ] `pnpm run check` passes on the commit that is recorded.

## Facts for the form

- **Name:** Heimdall
- **Track:** Open
- **Team:** solo
- **One line:** Heimdall turns spare phones and laptops into "ears" around a home, so deaf and hard-of-hearing people see and feel the doorbell, a smoke alarm, a crying baby or the cooker's whistles on their own phone.
- **AWS services:** API Gateway (WebSocket API and HTTP API), AWS Lambda (Node.js 24, arm64), Amazon DynamoDB, AWS Step Functions, Amazon Cognito, AWS Amplify Hosting, AWS Systems Manager Parameter Store, Amazon CloudWatch Logs; deployed with AWS SAM.
- **Not AWS, and why:** sound recognition runs in the ear's browser (YAMNet through MediaPipe), so audio never leaves the device; push alerts go through each browser's own push service (Web Push), sent from Lambda.
- **Repository:** https://github.com/adx19/heimdall
- **Video:** (YouTube link)
- **Live app:** https://main.du5gw32g4zxzf.amplifyapp.com

## After submitting

- Keep the AWS stack running until results are announced, then `sam delete --stack-name heimdall` and delete the two `/heimdall/push` parameters.
- Turn off USB debugging on the phone and revoke its USB debugging authorisations.
