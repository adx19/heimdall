# Demo video script

Target 2:50, hard limit 3:00. Burned-in captions for every spoken line, since the people Heimdall is for may not hear the narration. Every sound in the video is also shown on screen as text.

Set-up: the deployed app (https://main.d2o3ns11z79oer.amplifyapp.com) on a laptop in the kitchen as the ear, and an Android phone as the receiver, screen recorded on both. A second browser window on the laptop as a family member's receiver. Clips from `fixtures/clips/` played through the laptop's speakers.

| Time      | On screen                                                                                                                                         | Narration and captions                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0:00-0:15 | A door, a smoke alarm, a cooker; caption "Doorbell ringing", "Smoke alarm", "Cooker whistling". Then the title.                                   | "If you are deaf or hard of hearing, a home is full of sounds you can miss: the doorbell, the cooker's whistles, a baby crying, a smoke alarm. This is Heimdall."                                                 |
| 0:15-0:30 | The home screen: Ear and Receiver.                                                                                                                | "Heimdall turns spare devices into ears. An old phone or a laptop listens in a room. Your own phone is the receiver."                                                                                             |
| 0:30-0:50 | Laptop: the ear page, room "Kitchen", Start listening, the level meter. Phone: the receiver, then screen off.                                     | "The ear recognises sounds on the device itself, with Google's YAMNet model in the browser. Only the label leaves it: no audio, ever."                                                                            |
| 0:50-1:15 | Doorbell clip plays (caption "Doorbell ringing"). The phone lights up: "Doorbell: Kitchen", vibrating; then the full-screen blue alert.           | "The doorbell rings. Within a second, the phone wakes with a notification that names the sound and vibrates. Open, the whole screen flashes blue, with an icon and the word, never colour alone."                 |
| 1:15-1:35 | Nobody taps; the notification comes again. Tap Got it on the phone. The laptop receiver shows "Acknowledged by My phone".                         | "If nobody answers, it comes again every 15 seconds. One tap on Got it, and everyone in the home sees it was handled."                                                                                            |
| 1:35-2:00 | Cooker clip: the ear counts "Whistles: 1 of 3", 2, 3. The phone: orange "Cooker done: 3 whistles, Kitchen".                                       | "Cooker mode counts the whistles. A long whistle counts once. At three, the phone tells you the cooker is done."                                                                                                  |
| 2:00-2:15 | Smoke alarm clip: red full-screen alert, repeating.                                                                                               | "A doorbell gives up after a minute and is marked missed. A smoke alarm never gives up until someone answers it."                                                                                                 |
| 2:15-2:40 | AWS console: the CloudFormation stack, the Step Functions execution for the alert (Wait, Repeat, Done), the DynamoDB alert item, the Amplify app. | "It runs on AWS: API Gateway WebSockets and Lambda route each sound to every receiver, DynamoDB keeps the home and its alerts, Step Functions repeats alerts until they are answered, and Amplify hosts the app." |
| 2:40-2:50 | Single-device mode on the phone; then the repo URL and "Winter Hacks 2026, Open track".                                                           | "One phone is enough to start, and every spare device adds a room. Heimdall: see what your home hears."                                                                                                           |

## Say on screen, as a caption

- "The ear page stays open on a charger: a web page cannot listen in the background."

## Recording notes

- Record the phone with its own screen recorder, and the laptop with a screen recorder; cut them side by side where both matter (0:50 to 1:35).
- Show the phone's vibration with a small camera shot of the phone on a table, since screen recordings do not show it.
- Show only Heimdall on the phone: other notifications cleared, Do Not Disturb off.
- The local version (`pnpm run demo`) records the same scenarios in `web/demo-output/` for rehearsal, but the submitted video must show the deployed app on AWS.
