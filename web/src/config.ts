import { Amplify } from "aws-amplify";
import { z } from "zod";

const Env = z.object({
  VITE_REGION: z.string().min(1),
  VITE_USER_POOL_ID: z.string().min(1),
  VITE_USER_POOL_CLIENT_ID: z.string().min(1),
  VITE_API_URL: z.url(),
});

export type AwsConfig = {
  region: string;
  userPoolId: string;
  userPoolClientId: string;
  apiUrl: string;
};

/** The AWS settings, or null when they are not set yet (before the first deploy). */
export function readAwsConfig(): AwsConfig | null {
  const env = Env.safeParse(import.meta.env);
  if (!env.success) return null;
  return {
    region: env.data.VITE_REGION,
    userPoolId: env.data.VITE_USER_POOL_ID,
    userPoolClientId: env.data.VITE_USER_POOL_CLIENT_ID,
    apiUrl: env.data.VITE_API_URL.replace(/\/$/, ""),
  };
}

let authConfigured = false;

/** Points sign-in at the Cognito user pool, once. */
export function configureAuth(aws: AwsConfig) {
  if (authConfigured) return;
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: aws.userPoolId,
        userPoolClientId: aws.userPoolClientId,
        loginWith: { email: true },
      },
    },
  });
  authConfigured = true;
}
