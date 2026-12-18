import { ServerMessage, type ClientMessage } from "@heimdall/shared";
import { fetchAuthSession } from "aws-amplify/auth";
import { z } from "zod";
import { configureAuth, readAwsConfig } from "./config.ts";

const HubUrl = z.url({ protocol: /^wss?$/ });

/** The hub's address, or null when none is set up yet. */
export function readHubUrl(): string | null {
  const parsed = HubUrl.safeParse(import.meta.env.VITE_HUB_URL);
  return parsed.success ? parsed.data : null;
}

export type HubStatus = "connecting" | "connected" | "reconnecting" | "closed";
type Join = Extract<ClientMessage, { type: "join" }>;

export type HubConnection = { send(message: ClientMessage): void; close(): void };

const RETRY_MS = 2000;

/**
 * Connects to the hub and joins. If the connection drops it reconnects and joins again;
 * messages sent meanwhile wait and go out once it has joined.
 */
export function openHub(
  url: string,
  join: Join,
  on: { message(message: ServerMessage): void; status(status: HubStatus, error?: string): void },
): HubConnection {
  let socket: WebSocket | null = null;
  let joined = false;
  let closed = false;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const waiting: ClientMessage[] = [];

  async function address(): Promise<string | null> {
    const aws = readAwsConfig();
    if (!aws) return url;
    configureAuth(aws);
    const token = (await fetchAuthSession()).tokens?.idToken?.toString();
    if (!token) return null;
    const withToken = new URL(url);
    withToken.searchParams.set("token", token);
    return withToken.toString();
  }

  async function connect() {
    const to = await address().catch(() => null);
    if (closed) return;
    if (!to) return on.status("closed", "Sign in first.");
    const ws = new WebSocket(to);
    socket = ws;
    ws.onopen = () => ws.send(JSON.stringify(join));
    ws.onmessage = (event) => {
      if (typeof event.data !== "string") return;
      let json: unknown;
      try {
        json = JSON.parse(event.data);
      } catch {
        return;
      }
      const parsed = ServerMessage.safeParse(json);
      if (!parsed.success) return;
      if (parsed.data.type === "joined") {
        joined = true;
        on.status("connected");
        for (const message of waiting.splice(0)) ws.send(JSON.stringify(message));
      }
      on.message(parsed.data);
    };
    ws.onclose = () => {
      joined = false;
      if (closed) return;
      on.status("reconnecting");
      retry = setTimeout(() => void connect(), RETRY_MS);
    };
  }

  on.status("connecting");
  void connect();
  return {
    send(message) {
      if (joined && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
      else waiting.push(message);
    },
    close() {
      closed = true;
      clearTimeout(retry);
      socket?.close();
      on.status("closed");
    },
  };
}
