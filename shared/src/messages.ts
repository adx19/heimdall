import { z } from "zod";
import type { EarEvent } from "./detection.ts";

/** Messages on the live connection between devices and the server. Ears send labels, never audio. */

export const DEVICE_NAME_MAX = 40;
const DeviceName = z.string().trim().min(1, "Give this device a name.").max(DEVICE_NAME_MAX);

/** An ear listens, a receiver alerts; one phone can do both (single-device mode). */
export const Role = z.enum(["ear", "receiver", "both"]);
export type Role = z.infer<typeof Role>;

/** Sounds that alert as soon as they are heard. The cooker whistle alerts at its target count. */
export const ALERT_SOUNDS = ["doorbell", "smoke_alarm", "baby_crying"] as const;
export type AlertSound = (typeof ALERT_SOUNDS)[number];

const SoundHeard = z.strictObject({ kind: z.literal("sound"), sound: z.enum(ALERT_SOUNDS) });
const WhistleCount = z.strictObject({
  kind: z.literal("whistle"),
  n: z.int().min(1).max(99),
  target: z.int().min(1).max(20),
});
const CookerDone = z.strictObject({
  kind: z.literal("cooker_done"),
  target: z.int().min(1).max(20),
});

/** What an ear sends when it hears something. */
export const Heard = z.discriminatedUnion("kind", [SoundHeard, WhistleCount, CookerDone]);
export type Heard = z.infer<typeof Heard>;

/** What alerts receivers. A whistle count only updates them. */
export const AlertWhat = z.discriminatedUnion("kind", [SoundHeard, CookerDone]);
export type AlertWhat = z.infer<typeof AlertWhat>;

export const Ack = z.strictObject({ by: DeviceName, at: z.iso.datetime() });
export type Ack = z.infer<typeof Ack>;

export const Alert = z.strictObject({
  alertId: z.string().min(1).max(100),
  heard: AlertWhat,
  /** The name of the ear that heard it. */
  room: DeviceName,
  at: z.iso.datetime(),
  ack: Ack.nullable(),
  /** Set when it was not acknowledged in time (never for a smoke alarm, which repeats until it is). */
  missed: z.literal(true).optional(),
});
export type Alert = z.infer<typeof Alert>;

/** A browser's push subscription, as its toJSON() gives it. Unknown fields are dropped. */
export const PushSubscriptionData = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(2000),
  keys: z.object({
    p256dh: z.string().min(1).max(200),
    auth: z.string().min(1).max(100),
  }),
});
export type PushSubscriptionData = z.infer<typeof PushSubscriptionData>;

export const ClientMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("join"), role: Role, device: DeviceName }),
  z.strictObject({ type: z.literal("event"), heard: Heard }),
  z.strictObject({ type: z.literal("ack"), alertId: z.string().min(1).max(100) }),
  z.strictObject({ type: z.literal("subscribe"), subscription: PushSubscriptionData }),
  /** A test alert pushed to this device only, through the subscription with this endpoint. */
  z.strictObject({ type: z.literal("test"), endpoint: z.url().max(2000).optional() }),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export const ServerMessage = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("joined"), role: Role, device: DeviceName }),
  z.strictObject({ type: z.literal("alert"), alert: Alert }),
  z.strictObject({
    type: z.literal("whistle"),
    room: DeviceName,
    n: z.int().min(1),
    target: z.int().min(1),
    at: z.iso.datetime(),
  }),
  z.strictObject({ type: z.literal("acked"), alertId: z.string(), ack: Ack }),
  z.strictObject({ type: z.literal("history"), alerts: z.array(Alert) }),
  z.strictObject({ type: z.literal("missed"), alertId: z.string() }),
  z.strictObject({ type: z.literal("subscribed") }),
  z.strictObject({ type: z.literal("tested"), pushed: z.boolean() }),
  z.strictObject({ type: z.literal("error"), error: z.string() }),
]);
export type ServerMessage = z.infer<typeof ServerMessage>;

/** What an ear sends for one of its events, or null if nothing is sent (a whistle is sent as its count). */
export function heardFrom(event: EarEvent): Heard | null {
  switch (event.type) {
    case "sound":
      return event.sound === "whistle" ? null : { kind: "sound", sound: event.sound };
    case "whistle":
      return { kind: "whistle", n: event.n, target: event.target };
    case "target_reached":
      return { kind: "cooker_done", target: event.target };
  }
}
