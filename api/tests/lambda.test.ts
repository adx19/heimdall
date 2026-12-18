import { GoneException } from "@aws-sdk/client-apigatewaymanagementapi";
import { describe, expect, test, vi } from "vite-plus/test";
import { apiGatewaySend } from "../src/apigw-send.ts";
import type { makeHub } from "../src/hub.ts";
import { makePushAckHandler } from "../src/push-ack.ts";
import { makeRepeatHandler, stepFunctionsRepeater } from "../src/sfn-repeater.ts";
import type { StartExecutionCommand } from "@aws-sdk/client-sfn";
import { makeWsHandler } from "../src/ws-handler.ts";

type Hub = ReturnType<typeof makeHub>;

function fakeHub(connectOk = true) {
  return {
    connect: vi.fn(async () =>
      connectOk ? { ok: true as const } : { ok: false as const, error: "Create your home first." },
    ),
    disconnect: vi.fn(async () => {}),
    receive: vi.fn(async () => {}),
    ackFromPush: vi.fn(async (_endpoint: string, alertId: string) => alertId === "known"),
    repeat: vi.fn(async () => "again" as const),
  } satisfies Hub;
}

describe("repeating on AWS", () => {
  test("each alert starts one Step Functions execution, named after it", async () => {
    const send = vi.fn(async (_command: StartExecutionCommand) => ({}));
    const repeater = stepFunctionsRepeater({ send } as never, "arn:aws:states:x:1:stateMachine:r");
    await repeater.start("home-1", "alert-1");
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0].input).toEqual({
      stateMachineArn: "arn:aws:states:x:1:stateMachine:r",
      name: "alert-1",
      input: JSON.stringify({ homeId: "home-1", alertId: "alert-1" }),
    });
  });

  test("the repeat function runs one round and returns its answer; bad input stops", async () => {
    const hub = fakeHub();
    const handle = makeRepeatHandler(hub);
    expect(await handle({ homeId: "home-1", alertId: "alert-1" })).toBe("again");
    expect(hub.repeat).toHaveBeenCalledWith("home-1", "alert-1");
    expect(await handle({ homeId: "home-1" })).toBe("stop");
    expect(hub.repeat).toHaveBeenCalledOnce();
  });
});

const ws = (routeKey: string, extra: Record<string, unknown> = {}) => ({
  requestContext: { routeKey, connectionId: "conn-1" },
  ...extra,
});

describe("WebSocket handler", () => {
  const verifyToken = async (token: string) => (token === "good" ? "user-1" : null);

  test("connecting with a valid token joins the user's home", async () => {
    const hub = fakeHub();
    const handle = makeWsHandler({ hub, verifyToken });
    const result = await handle(ws("$connect", { queryStringParameters: { token: "good" } }));
    expect(result).toEqual({ statusCode: 200 });
    expect(hub.connect).toHaveBeenCalledWith("conn-1", "user-1");
  });

  test("connecting without a token, or with a bad one, is refused", async () => {
    const hub = fakeHub();
    const handle = makeWsHandler({ hub, verifyToken });
    expect(await handle(ws("$connect"))).toEqual({ statusCode: 401 });
    expect(await handle(ws("$connect", { queryStringParameters: { token: "bad" } }))).toEqual({
      statusCode: 401,
    });
    expect(hub.connect).not.toHaveBeenCalled();
  });

  test("a user with no home yet is refused", async () => {
    const handle = makeWsHandler({ hub: fakeHub(false), verifyToken });
    const result = await handle(ws("$connect", { queryStringParameters: { token: "good" } }));
    expect(result).toEqual({ statusCode: 403 });
  });

  test("messages go to the hub as text; binary and oversized ones are dropped", async () => {
    const hub = fakeHub();
    const handle = makeWsHandler({ hub, verifyToken });
    await handle(ws("$default", { body: '{"type":"ack","alertId":"a"}', isBase64Encoded: false }));
    await handle(ws("$default", { body: "AAAA", isBase64Encoded: true }));
    await handle(ws("$default", { body: "x".repeat(5000), isBase64Encoded: false }));
    expect(hub.receive).toHaveBeenCalledTimes(1);
    expect(hub.receive).toHaveBeenCalledWith("conn-1", '{"type":"ack","alertId":"a"}');
  });

  test("disconnecting removes the connection", async () => {
    const hub = fakeHub();
    await makeWsHandler({ hub, verifyToken })(ws("$disconnect"));
    expect(hub.disconnect).toHaveBeenCalledWith("conn-1");
  });
});

describe("sending through API Gateway", () => {
  test("a connection API Gateway no longer has is gone", async () => {
    const send = apiGatewaySend({
      send: async () => {
        throw new GoneException({ message: "gone", $metadata: {} });
      },
    });
    expect(await send("conn-1", { type: "subscribed" })).toBe("gone");
  });

  test("a message is posted to its connection as JSON", async () => {
    const posted: unknown[] = [];
    const send = apiGatewaySend({
      send: async (command) => {
        posted.push(command.input);
        return {};
      },
    });
    expect(await send("conn-1", { type: "subscribed" })).toBe("sent");
    expect(posted).toEqual([{ ConnectionId: "conn-1", Data: '{"type":"subscribed"}' }]);
  });
});

describe("push acknowledgement route", () => {
  const endpoint = "https://push.example.com/send/abc";
  const post = (body: unknown, isBase64Encoded = false) => ({
    body: isBase64Encoded
      ? Buffer.from(JSON.stringify(body)).toString("base64")
      : JSON.stringify(body),
    isBase64Encoded,
  });

  test("a known alert is acknowledged (204), an unknown one is 404", async () => {
    const handle = makePushAckHandler(fakeHub());
    expect((await handle(post({ endpoint, alertId: "known" }))).statusCode).toBe(204);
    expect((await handle(post({ endpoint, alertId: "other" }, true))).statusCode).toBe(404);
  });

  test("anything else is a bad request", async () => {
    const hub = fakeHub();
    const handle = makePushAckHandler(hub);
    expect((await handle({ body: "not json", isBase64Encoded: false })).statusCode).toBe(400);
    expect((await handle(post({ endpoint: "nope", alertId: "known" }))).statusCode).toBe(400);
    expect((await handle({ isBase64Encoded: false })).statusCode).toBe(400);
    expect(hub.ackFromPush).not.toHaveBeenCalled();
  });
});
