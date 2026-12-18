import { lambdaHub } from "./lambda-hub.ts";
import { makeRepeatHandler } from "./sfn-repeater.ts";

export const handler = makeRepeatHandler(await lambdaHub({ push: true }));
