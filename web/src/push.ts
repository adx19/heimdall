import { PushSubscriptionData } from "@heimdall/shared";
import { z } from "zod";

const VapidKey = z.string().regex(/^[A-Za-z0-9_-]{80,100}$/);

/** The public push key, or null when push is not set up yet. */
export function readVapidKey(): string | null {
  const parsed = VapidKey.safeParse(import.meta.env.VITE_VAPID_PUBLIC_KEY);
  return parsed.success ? parsed.data : null;
}

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return true;
  const bytes = new Uint8Array(a);
  return bytes.length === b.length && bytes.every((byte, i) => byte === b[i]);
}

/** This browser's push subscription for the given key, made if needed (after permission is granted). */
export async function subscribeToPush(key: string): Promise<PushSubscriptionData> {
  const registration = await navigator.serviceWorker.ready;
  const wanted = keyBytes(key);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameKey(subscription.options.applicationServerKey, wanted)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: wanted,
  });
  return PushSubscriptionData.parse(subscription.toJSON());
}

/**
 * The existing subscription, if alerts were turned on here before. Never asks for permission.
 * (Browsers drop the subscription when notifications are blocked, so none is left to find.)
 */
export async function existingSubscription(): Promise<PushSubscriptionData | null> {
  if (!pushSupported()) return null;
  const subscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  const parsed = PushSubscriptionData.safeParse(subscription?.toJSON());
  return parsed.success ? parsed.data : null;
}
