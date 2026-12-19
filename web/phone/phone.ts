import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Talks to the Android phone over adb, within strict limits: only Chrome and Heimdall's own
// tab. Everything read from the phone is filtered on the phone first (by the alert's id, or to
// Chrome's notification vibrations), so nothing about other apps reaches this computer.

export const OUTPUT = join(import.meta.dirname, "..", "phone-output");
const DEVTOOLS_PORT = 9333;

export function adb(...args: string[]): string {
  return execFileSync("adb", args, { encoding: "utf8", timeout: 20_000 }).trim();
}

/** Runs a shell command on the phone; a grep that finds nothing is not an error. */
const onPhone = (command: string) => adb("shell", `${command} || true`);

export function connectPorts(ports: number[]) {
  const devices = adb("devices")
    .split("\n")
    .slice(1)
    .filter((l) => l.trim().endsWith("device"));
  if (devices.length !== 1)
    throw new Error(`Connect exactly one phone with USB debugging on (found ${devices.length}).`);
  for (const port of ports) adb("reverse", `tcp:${port}`, `tcp:${port}`);
  adb("forward", `tcp:${DEVTOOLS_PORT}`, "localabstract:chrome_devtools_remote");
}

export function disconnectPorts(ports: number[]) {
  for (const port of ports) {
    try {
      adb("reverse", "--remove", `tcp:${port}`);
    } catch {
      // Already gone.
    }
  }
  try {
    adb("forward", "--remove", `tcp:${DEVTOOLS_PORT}`);
  } catch {
    // Already gone.
  }
}

/** Logs a step of the phone test with the time, so a failure shows where it stopped. */
export function step(what: string) {
  console.log(`${new Date().toLocaleTimeString([], { hour12: false })} ${what}`);
}

/** Fails at once if the phone has dropped off USB. */
export function stillConnected() {
  if (adb("get-state") !== "device") throw new Error("The phone is no longer connected over USB.");
}

/** Reads (never changes) the phone's notification vibration strength; 0 means it is off. */
export const notificationVibrationOff = () =>
  adb("shell", "settings", "get", "system", "notification_vibration_intensity") === "0";

/**
 * Wakes the screen and brings Chrome to the front. Android freezes apps in the background, and a
 * frozen Chrome does not answer on its DevTools socket.
 */
export async function chromeToFront() {
  adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
  adb("shell", "am", "start", "-n", "com.android.chrome/com.google.android.apps.chrome.Main");
  await new Promise((r) => setTimeout(r, 3_000));
}

export const screenOff = () => adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
export const screenOn = () => adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");

/** The phone's clock, as the vibration log writes it: "12-18 19:58:59". */
export const phoneTime = () => onPhone("date '+%m-%d %H:%M:%S'");

/** How many of the phone's current notifications carry this alert id (Chrome tags them with it). */
export function notificationsFor(alertId: string): number {
  if (!/^[\w-]+$/.test(alertId)) throw new Error("Unexpected alert id");
  return Number(onPhone(`dumpsys notification --noredact | grep -c '${alertId}'`)) || 0;
}

export type Vibration = { at: string; status: string; played: string };

/** Vibrations the phone ran for Chrome's notifications since `since` (phone time). */
export function chromeNotificationVibrations(since: string): Vibration[] {
  const lines = onPhone(
    "dumpsys vibrator_manager | grep 'reason: Notification (com.android.chrome '",
  ).split("\n");
  return lines
    .map((line) => {
      const fields = line.split("|").map((f) => f.trim());
      const played = /played: (.*?) \| original/.exec(line)?.[1] ?? "";
      return { at: fields[0] ?? "", status: fields[2] ?? "", played };
    })
    .filter((v) => v.at >= since);
}

/** A vibration's on and off steps as a pattern, such as [200, 100, 200]. */
export function patternOf(played: string): number[] {
  const steps = [...played.matchAll(/Step=(\d+)ms\(amplitude=([-\d.]+)\)/g)].map((m) => ({
    ms: Number(m[1]),
    on: Number(m[2]) !== 0,
  }));
  while (steps[0] && !steps[0].on) steps.shift(); // a leading pause
  while (steps.at(-1) && !steps.at(-1)!.on) steps.pop();
  return steps.map((s) => s.ms);
}

/** Opens a DevTools WebSocket, within 10 s. */
async function connect(address: string): Promise<WebSocket> {
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Attaching to Chrome on the phone timed out.")),
      10_000,
    );
    socket.onopen = () => {
      clearTimeout(timer);
      resolve(undefined);
    };
    socket.onerror = () => reject(new Error("Could not attach to Chrome on the phone."));
  });
  return socket;
}

/** One tab in the phone's Chrome, opened by the test and driven through DevTools. */
export class PhoneTab {
  private next = 0;
  private waiting = new Map<number, (value: unknown) => void>();
  readonly id: string;
  private socket: WebSocket;

  private constructor(id: string, socket: WebSocket) {
    this.id = id;
    this.socket = socket;
    socket.onmessage = (event) => {
      const message = JSON.parse(String(event.data)) as {
        id?: number;
        result?: unknown;
        error?: unknown;
      };
      if (message.id === undefined) return;
      this.waiting.get(message.id)?.(message.error ? { error: message.error } : message.result);
      this.waiting.delete(message.id);
    };
  }

  /**
   * Opens `url` in a new tab and attaches to that tab only. Chrome on Android refuses /json/new
   * ("Could not create new page"), so the tab is made with Target.createTarget.
   */
  static async open(url: string): Promise<PhoneTab> {
    const version = (await (
      await fetch(`http://localhost:${DEVTOOLS_PORT}/json/version`, {
        signal: AbortSignal.timeout(10_000),
      })
    ).json()) as { webSocketDebuggerUrl: string };
    const browser = await connect(version.webSocketDebuggerUrl);
    const targetId = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Opening a tab on the phone timed out.")),
        10_000,
      );
      browser.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as { result?: { targetId?: string } };
        clearTimeout(timer);
        if (message.result?.targetId) resolve(message.result.targetId);
        else reject(new Error("Chrome on the phone did not open a tab."));
      };
      browser.send(JSON.stringify({ id: 1, method: "Target.createTarget", params: { url } }));
    });
    browser.close();
    const page = await connect(`ws://localhost:${DEVTOOLS_PORT}/devtools/page/${targetId}`);
    return new PhoneTab(targetId, page);
  }

  send(method: string, params: object = {}, timeoutMs = 15_000): Promise<unknown> {
    const id = ++this.next;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`${method} timed out on the phone`)),
        timeoutMs,
      );
      this.waiting.set(id, (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
  }

  /** Runs an expression in the Heimdall page and returns its value. */
  async run<T>(expression: string): Promise<T> {
    const result = (await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    })) as { result?: { value?: T }; exceptionDetails?: unknown; error?: unknown };
    if (result.exceptionDetails || result.error)
      throw new Error(
        `Phone page error: ${JSON.stringify(result.exceptionDetails ?? result.error)}`,
      );
    return result.result?.value as T;
  }

  text = () => this.run<string>("document.body.innerText");

  /** Clicks the button whose text is exactly `name`; false if there is none. */
  click = (name: string) =>
    this.run<boolean>(
      `(() => { const b = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(name)} && !b.disabled); b?.click(); return !!b; })()`,
    );

  async waitForText(text: string, timeoutMs = 20_000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if ((await this.text().catch(() => "")).includes(text)) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error(`The phone did not show "${text}" within ${timeoutMs / 1000} s.`);
  }

  /**
   * Saves a screenshot of this tab to web/phone-output (git-ignored). Chrome draws only the tab in front, so it is brought forward
   * first. A screenshot is a record, not a check: if it still fails, the test carries on.
   */
  async screenshot(name: string) {
    try {
      await this.send("Page.bringToFront");
      const { data } = (await this.send("Page.captureScreenshot", { format: "png" })) as {
        data: string;
      };
      mkdirSync(OUTPUT, { recursive: true });
      writeFileSync(join(OUTPUT, `${name}.png`), Buffer.from(data, "base64"));
    } catch (error) {
      console.log(`Screenshot ${name} skipped: ${(error as Error).message}`);
    }
  }

  async close() {
    this.socket.close();
    await fetch(`http://localhost:${DEVTOOLS_PORT}/json/close/${this.id}`, {
      signal: AbortSignal.timeout(5_000),
    }).catch(() => {});
  }
}
