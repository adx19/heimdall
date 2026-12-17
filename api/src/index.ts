import { z } from "zod";
import { dynamoStore } from "./dynamo-store.ts";
import { makeHandler } from "./homes.ts";

const Env = z.object({ TABLE_NAME: z.string().min(1) });
const env = Env.parse(process.env);

export const handler = makeHandler(dynamoStore(env.TABLE_NAME));
