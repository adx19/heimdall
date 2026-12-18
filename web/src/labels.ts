import type { AlertWhat, HeimdallSound } from "@heimdall/shared";

export const SOUND_LABELS: Record<HeimdallSound, string> = {
  doorbell: "Doorbell",
  smoke_alarm: "Smoke alarm",
  baby_crying: "Baby crying",
  whistle: "Cooker whistle",
};

export function alertLabel(what: AlertWhat): string {
  return what.kind === "sound" ? SOUND_LABELS[what.sound] : `Cooker done: ${what.target} whistles`;
}

/** 24-hour time of day, such as 14:05:09. */
export function timeOfDay(at: Date | string): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}
