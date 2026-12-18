import { DEVICE_NAME_MAX } from "@heimdall/shared";
import { useState } from "react";
import { z } from "zod";

// Choices this device remembers, so a receiver opened from a notification is receiving again
// at once. Read back through Zod: anything stored is outside input.

const Receiver = z.object({
  device: z.string().max(DEVICE_NAME_MAX).catch("My phone"),
  on: z.boolean().catch(false),
});
const Setup = z.object({
  flash: z.boolean().catch(false),
  wake: z.boolean().catch(false),
});

const SCHEMAS = { receiver: Receiver, setup: Setup } as const;
type Key = keyof typeof SCHEMAS;
type Value<K extends Key> = z.infer<(typeof SCHEMAS)[K]>;

function read<K extends Key>(key: K): Value<K> {
  let stored: unknown = {};
  try {
    stored = JSON.parse(localStorage.getItem(`heimdall.${key}`) ?? "{}");
  } catch {
    stored = {};
  }
  const parsed = SCHEMAS[key].safeParse(stored);
  return (parsed.success ? parsed.data : SCHEMAS[key].parse({})) as Value<K>;
}

export function useStored<K extends Key>(key: K) {
  const [value, setValue] = useState(() => read(key));
  return [
    value,
    (next: Value<K>) => {
      setValue(next);
      try {
        localStorage.setItem(`heimdall.${key}`, JSON.stringify(next));
      } catch {
        // Storage full or blocked: the choice lasts until the page closes.
      }
    },
  ] as const;
}
