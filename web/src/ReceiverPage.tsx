import { DEVICE_NAME_MAX } from "@heimdall/shared";
import { useEffect, useState } from "react";
import { CheckIcon } from "./icons.tsx";
import {
  History,
  HubStatusLine,
  PushSwitch,
  Takeover,
  WhistleCountLine,
  useHub,
  type Hub,
} from "./receiving.tsx";
import { useStored } from "./settings.ts";

/** The receiver, and its "Set up your phone" screen (#/setup), which share one connection. */
export function ReceiverPage({ view }: { view: "receiver" | "setup" }) {
  const [settings, setSettings] = useStored("receiver");
  const name = settings.device.trim();
  const hub = useHub(settings.on && name ? { role: "receiver", device: name } : null);

  if (!hub.configured) {
    return (
      <section className="page">
        <h2>Receiver</h2>
        <p>Receiving is not configured yet.</p>
      </section>
    );
  }

  // An alert covers everything until someone acknowledges it: nothing else is rendered.
  if (hub.incoming) return <Takeover hub={hub} />;

  return (
    <>
      {view === "setup" ? (
        <SetupPhone hub={hub} receiving={settings.on} />
      ) : (
        <section className="page">
          <h2>Receiver</h2>
          <p className="lede">
            Keep this with you. When an ear in your home hears something, this screen flashes in the
            sound's colour and the phone vibrates.
          </p>
          <div className="panel">
            <label>
              This device's name
              <input
                name="device"
                value={settings.device}
                maxLength={DEVICE_NAME_MAX}
                disabled={settings.on}
                onChange={(e) => setSettings({ ...settings, device: e.target.value })}
              />
            </label>
            {settings.on ? (
              <button
                type="button"
                className="secondary"
                onClick={() => setSettings({ ...settings, on: false })}
              >
                Stop receiving
              </button>
            ) : (
              <button
                type="button"
                className="big"
                disabled={!name}
                onClick={() => setSettings({ ...settings, on: true })}
              >
                Start receiving
              </button>
            )}
            {settings.on && <HubStatusLine hub={hub} />}
            {settings.on && <PushSwitch hub={hub} />}
            <a className="button secondary" href="#/setup">
              Set up your phone
            </a>
          </div>
          <WhistleCountLine hub={hub} />
          <History hub={hub} />
        </section>
      )}
    </>
  );
}

function useInstall() {
  const standalone = () => matchMedia("(display-mode: standalone)").matches;
  const [installed, setInstalled] = useState(standalone);
  const [prompt, setPrompt] = useState<{ prompt(): Promise<unknown> } | null>(null);
  useEffect(() => {
    const offer = (event: Event) => {
      event.preventDefault();
      setPrompt(event as unknown as { prompt(): Promise<unknown> });
    };
    const done = () => setInstalled(true);
    addEventListener("beforeinstallprompt", offer);
    addEventListener("appinstalled", done);
    return () => {
      removeEventListener("beforeinstallprompt", offer);
      removeEventListener("appinstalled", done);
    };
  }, []);
  return { installed, prompt };
}

function Step({
  done,
  title,
  children,
}: {
  done: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <li data-done={done}>
      <span className="mark">
        {done ? <CheckIcon /> : null}
        <span className="visually-hidden">{done ? "Done:" : "To do:"}</span>
      </span>
      <div className="step">
        <strong>{title}</strong>
        {children}
      </div>
    </li>
  );
}

function SetupPhone({ hub, receiving }: { hub: Hub; receiving: boolean }) {
  const install = useInstall();
  const [ticks, setTicks] = useStored("setup");
  const allowed = "Notification" in window && Notification.permission === "granted";

  return (
    <section className="page" aria-labelledby="setup-title">
      <a href="#/receiver">Back to the receiver</a>
      <h2 id="setup-title">Set up your phone</h2>
      <p className="lede">
        Four steps so an alert reaches you even with the phone in a pocket or the screen off.
      </p>
      <ol className="checklist" aria-label="Setup steps">
        <Step done={install.installed} title="Install Heimdall to your home screen">
          {install.installed ? (
            <p>Installed.</p>
          ) : install.prompt ? (
            <button type="button" onClick={() => void install.prompt?.prompt()}>
              Install Heimdall
            </button>
          ) : (
            <p>In Chrome, open the menu (three dots) and choose Add to Home screen.</p>
          )}
        </Step>
        <Step done={allowed && hub.pushOn} title="Allow notifications">
          {receiving ? (
            <PushSwitch hub={hub} />
          ) : (
            <p>
              Start receiving on the <a href="#/receiver">receiver page</a> first.
            </p>
          )}
        </Step>
        <Step done={ticks.flash} title="Turn on Flash notifications">
          <p>
            Android: Settings, Accessibility, Flash notifications. Turn on camera flash, screen
            flash, or both. The light flashes for every Heimdall alert.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={ticks.flash}
              onChange={(e) => setTicks({ ...ticks, flash: e.target.checked })}
            />
            I have turned it on
          </label>
        </Step>
        <Step done={ticks.wake} title="Wake the screen for notifications">
          <p>
            If your phone has it: Settings, Lock screen (or Display), Wake screen for notifications.
            Skip this if you cannot find it.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={ticks.wake}
              onChange={(e) => setTicks({ ...ticks, wake: e.target.checked })}
            />
            Done, or my phone does not have it
          </label>
        </Step>
      </ol>
      <div className="panel">
        <h3>Try it</h3>
        <p>Sends an alert to this device only: on this screen, and as a notification.</p>
        <button
          type="button"
          className="big"
          disabled={!receiving || hub.status !== "connected"}
          onClick={() => void hub.sendTest()}
        >
          Send a test alert
        </button>
        {!receiving && <p className="note">Start receiving first.</p>}
      </div>
    </section>
  );
}
