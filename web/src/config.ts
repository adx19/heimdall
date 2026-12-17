import { z } from "zod";

const Env = z.object({
  VITE_REGION: z.string().min(1),
  VITE_USER_POOL_ID: z.string().min(1),
  VITE_USER_POOL_CLIENT_ID: z.string().min(1),
  VITE_API_URL: z.url(),
});

const env = Env.parse(import.meta.env);

export const config = {
  region: env.VITE_REGION,
  userPoolId: env.VITE_USER_POOL_ID,
  userPoolClientId: env.VITE_USER_POOL_CLIENT_ID,
  apiUrl: env.VITE_API_URL.replace(/\/$/, ""),
};
