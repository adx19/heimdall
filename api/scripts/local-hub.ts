// A hub on this computer, for trying ears and receivers before the deploy.
// Everything is kept in memory and every device joins one local home, with no sign-in.
import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import { makeHub } from "../src/hub.ts";
import { memoryHubStore } from "../src/memory-hub-store.ts";

const port = z.coerce.number().int().min(1).max(65535).default(5190).parse(process.env.HUB_PORT);

const LOCAL_HOME = {
  homeId: "00000000-0000-4000-8000-000000000000",
  name: "Local home",
  createdAt: new Date().toISOString(),
};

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
});

const server = new WebSocketServer({ port, maxPayload: 4096 });
server.on("connection", (socket) => {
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
server.on("listening", () => console.log(`Local hub on ws://localhost:${port}`));
