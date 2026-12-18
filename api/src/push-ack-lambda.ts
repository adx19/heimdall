import { lambdaHub } from "./lambda-hub.ts";
import { makePushAckHandler } from "./push-ack.ts";

// Acknowledging sends no push, so this function never reads the push keys.
export const handler = makePushAckHandler(await lambdaHub({ push: false }));
