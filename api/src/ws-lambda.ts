import { CognitoJwtVerifier } from "aws-jwt-verify";
import { z } from "zod";
import { lambdaHub } from "./lambda-hub.ts";
import { makeWsHandler } from "./ws-handler.ts";

const env = z
  .object({ USER_POOL_ID: z.string().min(1), USER_POOL_CLIENT_ID: z.string().min(1) })
  .parse(process.env);

const verifier = CognitoJwtVerifier.create({
  userPoolId: env.USER_POOL_ID,
  clientId: env.USER_POOL_CLIENT_ID,
  tokenUse: "id",
});

export const handler = makeWsHandler({
  hub: await lambdaHub({ push: true }),
  verifyToken: async (token) => {
    try {
      return (await verifier.verify(token)).sub;
    } catch {
      return null;
    }
  },
});
