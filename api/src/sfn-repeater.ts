import { StartExecutionCommand, type SFNClient } from "@aws-sdk/client-sfn";
import { z } from "zod";
import type { Repeater } from "./hub.ts";

/**
 * Repeats with a Step Functions wait loop (deployed): wait 15 s, run the hub's repeat, and go
 * round again while it answers "again". One execution per alert, named after it.
 */
export function stepFunctionsRepeater(
  client: Pick<SFNClient, "send">,
  stateMachineArn: string,
): Repeater {
  return {
    async start(homeId, alertId) {
      await client.send(
        new StartExecutionCommand({
          stateMachineArn,
          name: alertId,
          input: JSON.stringify({ homeId, alertId }),
        }),
      );
    },
  };
}

/** What the state machine passes to the repeat function on each round. */
export const RepeatInput = z.object({
  homeId: z.string().min(1).max(100),
  alertId: z.string().min(1).max(100),
});

/** The repeat function: one round of the loop. Its answer decides whether the loop goes on. */
export function makeRepeatHandler(hub: {
  repeat(homeId: string, alertId: string): Promise<"again" | "stop">;
}) {
  return async (event: unknown): Promise<"again" | "stop"> => {
    const input = RepeatInput.safeParse(event);
    if (!input.success) return "stop";
    return hub.repeat(input.data.homeId, input.data.alertId);
  };
}
