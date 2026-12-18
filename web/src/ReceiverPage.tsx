import { DEVICE_NAME_MAX } from "@heimdall/shared";
import { useState } from "react";
import { Alerts, Flash, HubStatusLine, PushSwitch, useHub } from "./receiving.tsx";

export function ReceiverPage() {
  const [device, setDevice] = useState("My phone");
  const [receiving, setReceiving] = useState(false);
  const name = device.trim();
  const hub = useHub(receiving && name ? { role: "receiver", device: name } : null);

  if (!hub.configured) {
    return (
      <section>
        <h2>Receiver</h2>
        <p>Receiving is not configured yet.</p>
      </section>
    );
  }

  return (
    <section>
      <Flash count={hub.flashes} />
      <h2>Receiver</h2>
      <p>Keep this page open to be alerted when an ear in your home hears something.</p>
      <label>
        This device's name
        <input
          name="device"
          value={device}
          maxLength={DEVICE_NAME_MAX}
          disabled={receiving}
          onChange={(e) => setDevice(e.target.value)}
        />
      </label>
      {receiving ? (
        <button type="button" onClick={() => setReceiving(false)}>
          Stop receiving
        </button>
      ) : (
        <button type="button" disabled={!name} onClick={() => setReceiving(true)}>
          Start receiving
        </button>
      )}
      <HubStatusLine hub={hub} />
      {receiving && <PushSwitch hub={hub} />}
      <Alerts hub={hub} />
    </section>
  );
}
