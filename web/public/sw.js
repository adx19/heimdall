// Heimdall's service worker: shows push alerts while the app is closed, and handles their actions.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

/** Reads a push sent by the hub; anything unexpected is shown as a plain alert. */
function readPush(data) {
  try {
    const push = data?.json();
    if (push && typeof push.title === "string" && typeof push.alertId === "string") return push;
  } catch {
    // Not JSON: fall through.
  }
  return null;
}

function heardAt(at) {
  const time = new Date(at);
  if (Number.isNaN(time.getTime())) return "";
  return `Heard at ${time.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

self.addEventListener("push", (event) => {
  const push = readPush(event.data);
  const title = push?.title ?? "Heimdall alert";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: push ? heardAt(push.at) : "Open Heimdall to see what was heard.",
      // A repeat of the same alert replaces its notification and alerts again, instead of stacking.
      tag: push?.alertId,
      renotify: !!push,
      icon: "/icons/icon-192.png",
      requireInteraction: true,
      vibrate: Array.isArray(push?.vibrate) ? push.vibrate : [200, 100, 200],
      actions: push ? [{ action: "got-it", title: "Got it" }] : [],
      data: push,
    }),
  );
});

/** "Got it": acknowledges the alert through the hub, as this device's push subscription. */
async function acknowledge(push) {
  const subscription = await self.registration.pushManager.getSubscription();
  if (!subscription || !/^https?:\/\//.test(push.ackUrl)) return;
  await fetch(push.ackUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ endpoint: subscription.endpoint, alertId: push.alertId }),
  });
}

async function openReceiver() {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const open = windows.find((w) => new URL(w.url).hash === "#/receiver");
  if (open) return open.focus();
  return self.clients.openWindow("/#/receiver");
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const push = event.notification.data;
  event.waitUntil(event.action === "got-it" && push ? acknowledge(push) : openReceiver());
});
