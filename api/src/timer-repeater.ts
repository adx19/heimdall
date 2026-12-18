import type { Repeater } from "./hub.ts";

/**
 * Repeats with timers in this process: for the local hub. A failed repeat is logged and tried
 * again at the next interval, so a smoke alarm is never dropped by one bad push.
 */
export function timerRepeater(
  everyMs: number,
  repeat: (homeId: string, alertId: string) => Promise<"again" | "stop">,
): Repeater {
  return {
    async start(homeId, alertId) {
      const next = () =>
        setTimeout(async () => {
          let answer: "again" | "stop" = "again";
          try {
            answer = await repeat(homeId, alertId);
          } catch (error) {
            console.error("Repeating alert failed; trying again", error);
          }
          if (answer === "again") next();
        }, everyMs);
      next();
    },
  };
}
