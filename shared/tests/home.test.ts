import { describe, expect, test } from "vite-plus/test";
import { CreateHomeInput, HOME_NAME_MAX } from "../src/index.ts";

describe("CreateHomeInput", () => {
  test("trims the name", () => {
    expect(CreateHomeInput.parse({ name: "  Our flat  " })).toEqual({ name: "Our flat" });
  });

  test.each([
    ["missing name", {}],
    ["empty name", { name: "" }],
    ["only spaces", { name: "   " }],
    ["too long", { name: "x".repeat(HOME_NAME_MAX + 1) }],
    ["not a string", { name: 42 }],
    ["extra fields", { name: "Flat", ownerId: "someone-else" }],
  ])("rejects %s", (_label, input) => {
    expect(CreateHomeInput.safeParse(input).success).toBe(false);
  });
});
