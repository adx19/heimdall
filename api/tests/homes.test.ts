import { Home } from "@heimdall/shared";
import type { APIGatewayProxyEventV2WithJWTAuthorizer } from "aws-lambda";
import { beforeEach, describe, expect, test } from "vite-plus/test";
import { makeHandler } from "../src/homes.ts";
import { memoryStore } from "./memory-store.ts";

const ALICE = "11111111-aaaa-4aaa-8aaa-111111111111";
const BOB = "22222222-bbbb-4bbb-8bbb-222222222222";

function event(
  routeKey: string,
  sub: string | undefined,
  body?: string,
): APIGatewayProxyEventV2WithJWTAuthorizer {
  const claims: Record<string, string> = sub ? { sub } : {};
  return {
    routeKey,
    body,
    isBase64Encoded: false,
    requestContext: { authorizer: { jwt: { claims, scopes: [] } } },
  } as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;
}

let handler: ReturnType<typeof makeHandler>;
beforeEach(() => {
  handler = makeHandler(memoryStore());
});

async function call(routeKey: string, sub: string | undefined, body?: string) {
  const res = await handler(event(routeKey, sub, body));
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : undefined };
}

describe("POST /homes", () => {
  test("creates a home with a trimmed name", async () => {
    const res = await call("POST /homes", ALICE, JSON.stringify({ name: "  Our flat " }));
    expect(res.status).toBe(201);
    const home = Home.parse(res.json);
    expect(home.name).toBe("Our flat");
  });

  test.each([
    ["no body", undefined],
    ["not JSON", "{name:"],
    ["empty name", JSON.stringify({ name: " " })],
    ["name too long", JSON.stringify({ name: "x".repeat(61) })],
    ["extra fields", JSON.stringify({ name: "Flat", homeId: "chosen-by-client" })],
    ["JSON array", "[]"],
  ])("rejects %s with 400", async (_label, body) => {
    const res = await call("POST /homes", ALICE, body);
    expect(res.status).toBe(400);
    expect(res.json.error).toEqual(expect.any(String));
  });

  test("a second home for the same user is refused with 409", async () => {
    await call("POST /homes", ALICE, JSON.stringify({ name: "First" }));
    const res = await call("POST /homes", ALICE, JSON.stringify({ name: "Second" }));
    expect(res.status).toBe(409);
    const mine = await call("GET /homes/mine", ALICE);
    expect(mine.json.name).toBe("First");
  });

  test("refuses a request without a user id with 401", async () => {
    const res = await call("POST /homes", undefined, JSON.stringify({ name: "Flat" }));
    expect(res.status).toBe(401);
  });
});

describe("GET /homes/mine", () => {
  test("returns 404 before a home exists", async () => {
    const res = await call("GET /homes/mine", ALICE);
    expect(res.status).toBe(404);
  });

  test("returns the home the user created", async () => {
    const created = await call("POST /homes", ALICE, JSON.stringify({ name: "Our flat" }));
    const res = await call("GET /homes/mine", ALICE);
    expect(res.status).toBe(200);
    expect(res.json).toEqual(created.json);
  });

  test("a user never sees another user's home", async () => {
    await call("POST /homes", ALICE, JSON.stringify({ name: "Alice's flat" }));
    const bob = await call("GET /homes/mine", BOB);
    expect(bob.status).toBe(404);
    await call("POST /homes", BOB, JSON.stringify({ name: "Bob's house" }));
    expect((await call("GET /homes/mine", BOB)).json.name).toBe("Bob's house");
    expect((await call("GET /homes/mine", ALICE)).json.name).toBe("Alice's flat");
  });

  test("refuses a request without a user id with 401", async () => {
    expect((await call("GET /homes/mine", undefined)).status).toBe(401);
  });
});

test("unknown routes return 404", async () => {
  expect((await call("DELETE /homes", ALICE)).status).toBe(404);
});
