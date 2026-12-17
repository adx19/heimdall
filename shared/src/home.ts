import { z } from "zod";

export const HOME_NAME_MAX = 60;

export const CreateHomeInput = z.strictObject({
  name: z.string().trim().min(1, "Give your home a name.").max(HOME_NAME_MAX),
});
export type CreateHomeInput = z.infer<typeof CreateHomeInput>;

export const Home = z.strictObject({
  homeId: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
});
export type Home = z.infer<typeof Home>;

export const ApiError = z.strictObject({
  error: z.string(),
});
export type ApiError = z.infer<typeof ApiError>;
