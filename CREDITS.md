# Credits

## Sound model

- **YAMNet** audio event classifier, trained on AudioSet, by Google. Model file `web/public/models/yamnet.tflite` from the [MediaPipe Audio Classifier models](https://ai.google.dev/edge/mediapipe/solutions/audio/audio_classifier#models). Licence: Apache 2.0.
- **MediaPipe Tasks Audio** (`@mediapipe/tasks-audio`) runs the model in the browser. Licence: Apache 2.0.

## Test clips

All clips are from [Freesound](https://freesound.org) and are released under [Creative Commons 0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain), checked on each sound's page on 17 Dec 2026. They were converted to 16 kHz mono WAV, given 1.5 s of silence before and 4 s after, and long ones were cut to 20 s. `cooker-whistles.wav` is three whistles cut from the source recording (5.2 s, 2.3 s and 1.9 s), with 5 s of silence between them.

Added on 19 Dec 2026 (licences checked that day) to test that a long whistle counts once and never sets off the smoke alarm: `kettle-whistle.wav` (the first 20 s), `gas-kettle-whistle.wav` (18 s to 38 s) and `cooker-long-whistle.wav` (the first 20 s), each converted from the sound's high-quality preview on Freesound.

| File in `fixtures/clips/` | Title                                       | Author               | Source                                                           | Licence |
| ------------------------- | ------------------------------------------- | -------------------- | ---------------------------------------------------------------- | ------- |
| `doorbell.wav`            | doorbell1.wav                               | guitarguy1985        | https://freesound.org/people/guitarguy1985/sounds/69384/         | CC0     |
| `smoke-alarm.wav`         | Smoke detector alarm, close perspective.wav | SpliceSound          | https://freesound.org/people/SpliceSound/sounds/369848/          | CC0     |
| `baby-crying.wav`         | Baby Cry.wav                                | deleted_user_2104797 | https://freesound.org/people/deleted_user_2104797/sounds/346663/ | CC0     |
| `cooker-whistles.wav`     | Pressure cooker whistle .m4a                | Jibanshil            | https://freesound.org/people/Jibanshil/sounds/536520/            | CC0     |
| `kettle-whistle.wav`      | whistling_kettle2.mp3                       | 3bagbrew             | https://freesound.org/people/3bagbrew/sounds/59572/              | CC0     |
| `gas-kettle-whistle.wav`  | Whistling gas kettle coming to the boil     | wlabarron            | https://freesound.org/people/wlabarron/sounds/507937/            | CC0     |
| `cooker-long-whistle.wav` | FOODCook_Pressure Cooker 01_Kospak          | bilginaslankospak    | https://freesound.org/people/bilginaslankospak/sounds/867524/    | CC0     |
| `mixer.wav`               | Blender.wav                                 | VSokorelos           | https://freesound.org/people/VSokorelos/sounds/346170/           | CC0     |
| `tv-talk.wav`             | TV Talk                                     | magnuswaker          | https://freesound.org/people/magnuswaker/sounds/528350/          | CC0     |
| `running-water.wav`       | Kitchen faucet                              | giddster             | https://freesound.org/people/giddster/sounds/336518/             | CC0     |
| `music.wav`               | OrganLoop.ogg                               | MisterTood           | https://freesound.org/people/MisterTood/sounds/9320/             | CC0     |

## Font

- **Atkinson Hyperlegible Next**, by the Braille Institute of America, designed for readers with low vision. Served from the app's own files through the `@fontsource-variable/atkinson-hyperlegible-next` package (the font files are not in this repository). Licence: [SIL Open Font License 1.1](https://openfontlicense.org).

## Icons

The icons in `web/src/icons.tsx` were drawn for Heimdall.
