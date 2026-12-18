// A hub on this computer, for trying ears and receivers before the deploy.
// Everything is kept in memory and every device joins one local home, with no sign-in.
// Push alerts are sent when api/.env has the push keys (pnpm run push-keys).
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import { makeHub } from "../src/hub.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";
import type { Notifier, PushPayload } from "../src/notifier.ts";
import { webPushNotifier } from "../src/web-push-notifier.ts";

const env = z
  .object({
    HUB_PORT: z.coerce.number().int().min(1).max(65535).default(5190),
    // "fake" records pushes instead of sending them, for the browser tests.
    PUSH_SENDER: z.enum(["web-push", "fake"]).default("web-push"),
    VAPID_PUBLIC_KEY: z.string().min(1).optional(),
    VAPID_PRIVATE_KEY: z.string().min(1).optional(),
    VAPID_SUBJECT: z.string().min(1).default("https://github.com/adx19/heimdall"),
  })
  .parse(process.env);

const LOCAL_HOME = {
  homeId: "00000000-0000-4000-8000-000000000000",
  name: "Local home",
  createdAt: new Date().toISOString(),
};

const fakePushes: { endpoint: string; payload: PushPayload }[] = [];
let notifier: Notifier | null = null;
if (env.PUSH_SENDER === "fake") {
  notifier = {
    async send(subscription, payload) {
      fakePushes.push({ endpoint: subscription.endpoint, payload });
      return "sent";
    },
  };
} else if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
  notifier = webPushNotifier({
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  });
}

const sockets = new Map<string, WebSocket>();

const hub = makeHub({
  homes: {
    createHome: async () => {},
    getHomeOf: async () => LOCAL_HOME,
  },
  store: memoryHubStore(),
  send: async (connectionId, message) => {
    const socket = sockets.get(connectionId);
    if (!socket || socket.readyState !== WebSocket.OPEN) return "gone";
    socket.send(JSON.stringify(message));
    return "sent";
  },
  now: () => new Date(),
  newId: () => randomUUID(),
  push: notifier ? { notifier, ackUrl: `http://localhost:${env.HUB_PORT}/push-ack` } : undefined,
});

const PushAck = z.object({ endpoint: z.url(), alertId: z.string().min(1).max(100) });

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) {
    body += Buffer.isBuffer(chunk) ? chunk.toString("utf8") : "";
    if (body.length > 4096) return undefined;
  }
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

const server = createServer(async (request, response) => {
  // The notification's "Got it" posts here from the service worker, on another port.
  response.setHeader("access-control-allow-origin", "*");
  response.setHeader("access-control-allow-methods", "POST");
  response.setHeader("access-control-allow-headers", "content-type");
  if (request.method === "OPTIONS") return response.writeHead(204).end();

  if (request.method === "POST" && request.url === "/push-ack") {
    const ack = PushAck.safeParse(await readJson(request));
    if (!ack.success) return response.writeHead(400).end();
    const done = await hub.ackFromPush(ack.data.endpoint, ack.data.alertId);
    return response.writeHead(done ? 204 : 404).end();
  }
  if (env.PUSH_SENDER === "fake" && request.method === "GET" && request.url === "/fake-pushes") {
    return response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify(fakePushes));
  }
  response.writeHead(404).end();
});

new WebSocketServer({ server, maxPayload: 4096 }).on("connection", (socket) => {
  const connectionId = randomUUID();
  sockets.set(connectionId, socket);
  // Each connection's messages are handled one at a time, in order, after it has connected.
  let queue: Promise<unknown> = hub.connect(connectionId, "local");
  const then = (work: () => Promise<unknown>) => (queue = queue.then(work));
  socket.on("message", (data, isBinary) => {
    if (isBinary || !Buffer.isBuffer(data)) return;
    const text = data.toString("utf8");
    void then(() => hub.receive(connectionId, text));
  });
  socket.on("close", () => {
    sockets.delete(connectionId);
    void then(() => hub.disconnect(connectionId));
  });
});

server.listen(env.HUB_PORT, () => {
  console.log(`Local hub on ws://localhost:${env.HUB_PORT}`);
  if (env.PUSH_SENDER === "fake") console.log("Push: fake (recorded, not sent).");
  else console.log(notifier ? "Push: on." : "Push: off. Run pnpm run push-keys to turn it on.");
});
