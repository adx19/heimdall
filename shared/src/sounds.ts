export const HEIMDALL_SOUNDS = ["doorbell", "smoke_alarm", "baby_crying", "whistle"] as const;
export type HeimdallSound = (typeof HEIMDALL_SOUNDS)[number];
export type SoundScores = Record<HeimdallSound, number>;

/**
 * YAMNet (AudioSet) class display names that count as each Heimdall sound.
 * Names match yamnet_class_map.csv exactly. A sound's score is the highest of its classes.
 */
export const YAMNET_CLASSES: Record<HeimdallSound, readonly string[]> = {
  doorbell: ["Doorbell", "Ding-dong"],
  smoke_alarm: ["Smoke detector, smoke alarm", "Fire alarm", "Alarm"],
  baby_crying: ["Baby cry, infant cry", "Crying, sobbing"],
  whistle: ["Whistle", "Steam whistle", "Steam", "Hiss"],
};

const soundOfClass = new Map(
  HEIMDALL_SOUNDS.flatMap((sound) => YAMNET_CLASSES[sound].map((name) => [name, sound] as const)),
);

export function soundScores(categories: { categoryName: string; score: number }[]): SoundScores {
  const scores: SoundScores = { doorbell: 0, smoke_alarm: 0, baby_crying: 0, whistle: 0 };
  for (const { categoryName, score } of categories) {
    const sound = soundOfClass.get(categoryName);
    if (sound && score > scores[sound]) scores[sound] = score;
  }
  return scores;
}
