import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vite-plus/test";

// Text colours in index.css meet WCAG AA (4.5:1) on the backgrounds they are used on, in the
// light theme and the dark theme.

const css = readFileSync(join(import.meta.dirname, "index.css"), "utf8");

function tokens(block: string): Record<string, string> {
  return Object.fromEntries(
    [...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1]!, m[2]!]),
  );
}

const lightBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
const darkBlock =
  /prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? "";
const light = tokens(lightBlock);
const themes = { light, dark: { ...light, ...tokens(darkBlock) } };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** [text, background] pairs as the styles use them. */
const PAIRS: [string, string][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text-muted", "bg"],
  ["text-muted", "surface"],
  ["error", "bg"],
  ["error", "surface"],
  ["ok", "bg"],
  ["ok", "surface"],
  ["on-accent", "accent"],
  ["bg", "text"], // the Missed badge
  ["on-doorbell", "doorbell"],
  ["on-smoke", "smoke"],
  ["on-baby", "baby"],
  ["on-cooker", "cooker"],
];

test("the tokens were found in both themes", () => {
  expect(Object.keys(light).length).toBeGreaterThan(15);
  expect(Object.keys(tokens(darkBlock)).length).toBeGreaterThan(5);
});

describe.each(Object.entries(themes))("%s theme", (_name, theme) => {
  test.each(PAIRS)("%s on %s meets AA", (fg, bg) => {
    expect(theme[fg], fg).toBeDefined();
    expect(theme[bg], bg).toBeDefined();
    expect(contrast(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  test("the focus ring stands out from the page (3:1)", () => {
    expect(contrast(theme.focus!, theme.bg!)).toBeGreaterThanOrEqual(3);
    expect(contrast(theme.focus!, theme.surface!)).toBeGreaterThanOrEqual(3);
  });
});
