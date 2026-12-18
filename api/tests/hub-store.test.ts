import { memoryHubStore } from "../src/memory-hub-store.ts";
import { hubStoreContract } from "./hub-store-contract.ts";

// The same cases run on DynamoDB Local in hub-store.dynamo.test.ts.
hubStoreContract("memory", async () => memoryHubStore());
