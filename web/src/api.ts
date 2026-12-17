import { ApiError, CreateHomeInput, Home } from "@heimdall/shared";
import { fetchAuthSession } from "aws-amplify/auth";
import { readAwsConfig } from "./config.ts";

async function request(path: string, init?: RequestInit): Promise<Response> {
  const aws = readAwsConfig();
  if (!aws) throw new Error("Heimdall is not configured yet.");
  const { tokens } = await fetchAuthSession();
  const token = tokens?.idToken?.toString();
  if (!token) throw new Error("You are signed out. Sign in again.");
  return fetch(`${aws.apiUrl}${path}`, {
    ...init,
    headers: { authorization: token, "content-type": "application/json" },
  });
}

async function errorFrom(res: Response): Promise<Error> {
  const body = ApiError.safeParse(await res.json().catch(() => undefined));
  return new Error(body.success ? body.data.error : `Request failed (${res.status}).`);
}

/** The signed-in user's home, or null if they have not created one. */
export async function getMyHome(): Promise<Home | null> {
  const res = await request("/homes/mine");
  if (res.status === 404) return null;
  if (!res.ok) throw await errorFrom(res);
  return Home.parse(await res.json());
}

export async function createHome(input: CreateHomeInput): Promise<Home> {
  const res = await request("/homes", { method: "POST", body: JSON.stringify(input) });
  if (!res.ok) throw await errorFrom(res);
  return Home.parse(await res.json());
}
