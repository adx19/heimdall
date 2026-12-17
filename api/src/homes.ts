import { CreateHomeInput, type Home } from "@heimdall/shared";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { z } from "zod";
import { HomeAlreadyExists, type HomeStore } from "./store.ts";

export type Response = { statusCode: number; headers: Record<string, string>; body: string };

const Claims = z.object({ sub: z.string().min(1) });

function json(statusCode: number, data: unknown): Response {
  return {
    statusCode,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(data),
  };
}

const fail = (statusCode: number, error: string) => json(statusCode, { error });

function parseBody(body: string | undefined, isBase64Encoded: boolean): unknown {
  if (!body) return undefined;
  const text = isBase64Encoded ? Buffer.from(body, "base64").toString("utf8") : body;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function makeHandler(store: HomeStore) {
  return async (event: APIGatewayProxyEventV2WithJWTAuthorizer): Promise<Response> => {
    const claims = Claims.safeParse(event.requestContext?.authorizer?.jwt?.claims);
    if (!claims.success) return fail(401, "Sign in first.");
    const userId = claims.data.sub;

    switch (event.routeKey) {
      case "POST /homes": {
        const input = CreateHomeInput.safeParse(parseBody(event.body, event.isBase64Encoded));
        if (!input.success) {
          return fail(400, input.error.issues[0]?.message ?? "Invalid request.");
        }
        const home: Home = {
          homeId: crypto.randomUUID(),
          name: input.data.name,
          createdAt: new Date().toISOString(),
        };
        try {
          await store.createHome(userId, home);
        } catch (err) {
          if (err instanceof HomeAlreadyExists) return fail(409, "You already have a home.");
          throw err;
        }
        return json(201, home);
      }
      case "GET /homes/mine": {
        const home = await store.getHomeOf(userId);
        return home ? json(200, home) : fail(404, "No home yet.");
      }
      default:
        return fail(404, "Not found.");
    }
  };
}
