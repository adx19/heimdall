import type { Home } from "@heimdall/shared";

export class HomeAlreadyExists extends Error {}

export interface HomeStore {
  /** Saves a home for its owner. Throws HomeAlreadyExists if the owner has one. */
  createHome(ownerId: string, home: Home): Promise<void>;
  getHomeOf(ownerId: string): Promise<Home | undefined>;
}
