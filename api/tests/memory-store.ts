import type { Home } from "@heimdall/shared";
import { HomeAlreadyExists, type HomeStore } from "../src/store.ts";

/** In-memory HomeStore with the same one-home-per-owner rule as DynamoDB. */
export function memoryStore(): HomeStore {
  const homeIdByOwner = new Map<string, string>();
  const homes = new Map<string, Home>();
  return {
    async createHome(ownerId, home) {
      if (homeIdByOwner.has(ownerId)) throw new HomeAlreadyExists();
      homeIdByOwner.set(ownerId, home.homeId);
      homes.set(home.homeId, home);
    },
    async getHomeOf(ownerId) {
      const homeId = homeIdByOwner.get(ownerId);
      return homeId ? homes.get(homeId) : undefined;
    },
  };
}
