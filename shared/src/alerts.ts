import type { AlertWhat } from "./messages.ts";
import type { HeimdallSound } from "./sounds.ts";

export const SOUND_LABELS: Record<HeimdallSound, string> = {
  doorbell: "Doorbell",
  smoke_alarm: "Smoke alarm",
  baby_crying: "Baby crying",
  whistle: "Cooker whistle",
};

/** What an alert is, such as "Doorbell" or "Cooker done: 3 whistles". */
export function alertLabel(what: AlertWhat): string {
  return what.kind === "sound" ? SOUND_LABELS[what.sound] : `Cooker done: ${what.target} whistles`;
}

/** A notification title naming the sound and the room, such as "Doorbell: Front door". */
export function alertTitle(what: AlertWhat, room: string): string {
  return what.kind === "sound" ? `${alertLabel(what)}: ${room}` : `${alertLabel(what)}, ${room}`;
}

/** A vibration pattern per alert (ms on, off, on ...), so each can be told apart by feel. */
export const VIBRATION = {
  doorbell: [200, 100, 200],
  smoke_alarm: [800, 200, 800, 200, 800],
  baby_crying: [300, 150, 300, 150, 300],
  cooker_done: [100, 100, 100, 100, 400],
} as const satisfies Record<string, readonly number[]>;

export function vibrationFor(what: AlertWhat): readonly number[] {
  return VIBRATION[what.kind === "sound" ? what.sound : what.kind];
}
