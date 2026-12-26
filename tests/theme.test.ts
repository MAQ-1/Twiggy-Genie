import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { boot } from "../app/theme";

const css = readFileSync("app/globals.css", "utf8").replaceAll("\r\n", "\n");
const block = (start: string) => {
  const from = css.indexOf("\n" + start + " {\n");
  return css.slice(from, css.indexOf("\n}\n", from));
};
const tokens = (text: string) =>
  Object.fromEntries([...text.matchAll(/^ {2}(--[\w-]+):\s*(.+?);/gm)].map((m) => [m[1], m[2]]));
const light = tokens(block(":root"));
const themes = { light, dark: { ...light, ...tokens(block('[data-theme="dark"]')) } };

function luminance(theme: Record<string, string>, name: string): number {
  const value = theme[name];
  const alias = /^var\((.+)\)$/.exec(value);
  if (alias) return luminance(theme, alias[1]);
  assert.match(value, /^#[0-9a-f]{6}$/i, name);
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(value.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("text is readable on every surface in both themes", () => {
  const pairs: Record<string, string[]> = {
    "--ink": ["--surface", "--card", "--muted", "--panel", "--mint-tint", "--butter"],
    "--secondary": ["--surface", "--card", "--panel", "--mint-tint", "--butter", "--footer"],
    "--primary": ["--surface", "--card", "--mint-tint", "--primary-tint", "--sage-light"],
    "--on-accent": ["--primary", "--primary-hover", "--confirm", "--confirm-hover", "--secondary"],
    "--on-bubble": ["--bubble"],
    "--on-mint": ["--sage-mid"],
    "--on-lilac": ["--butter", "--lilac-tint"],
    "--on-error": ["--error-tint"],
    "--error": ["--card", "--error-tint"],
    "--veg": ["--card", "--surface"],
    "--egg": ["--card"],
  };
  for (const [name, theme] of Object.entries(themes))
    for (const [text, surfaces] of Object.entries(pairs))
      for (const surface of surfaces) {
        const [a, b] = [luminance(theme, text), luminance(theme, surface)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        assert(ratio >= 4.5, `${name}: ${text} on ${surface} is ${ratio.toFixed(2)}:1`);
      }
});

test("colours are written only in the two token blocks", () => {
  const rest = css.replace(block(":root"), "").replace(block('[data-theme="dark"]'), "").replace(/\/\*[^]*?\*\//g, "");
  assert.deepEqual(rest.match(/.*(?:#[0-9a-f]{3,8}\b|(?:rgb|hsl)a?\(\s*\d).*/gi) ?? [], []);
});

test("the first paint uses the saved theme, or the device's", () => {
  const start = (saved: string | null | Error, device: boolean) => {
    const dataset: { theme?: string } = {};
    const localStorage = {
      getItem: () => {
        if (saved instanceof Error) throw saved;
        return saved;
      },
    };
    new Function("localStorage", "matchMedia", "document", boot)(localStorage, () => ({ matches: device }), {
      documentElement: { dataset },
    });
    return dataset.theme;
  };
  for (const device of [true, false]) {
    assert.equal(start("light", device), "light");
    assert.equal(start("dark", device), "dark");
    for (const saved of ["system", null, "sepia", new Error("blocked")])
      assert.equal(start(saved, device), device ? "dark" : "light");
  }
});
