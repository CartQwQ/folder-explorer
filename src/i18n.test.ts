import { afterAll, expect, it } from "vitest";
import { en } from "./i18n.en";
import { zh } from "./i18n.zh";
import { setLanguage, t, type Dict } from "./i18n";

setLanguage("tr");
const tr: Dict = t;
afterAll(() => setLanguage("zh"));

// the same in both languages on purpose: names, symbols, key names
const SAME = new Set([
  "appName",
  "cm.hintRename",
  "cm.hintOpen",
  "groupWeb",
  "styleIos",
  "styleAndroid",
  "wpWindows",
  "themeNeon",
  "themeMinimal",
  "themeMac",
  "grp.displays.panel",
  "grp.types.video",
  "grp.extPlaceholder",
  "grp.useHello",
]);

const SAME_ZH_EN = new Set([
  "appName",
  "cm.hintRename",
  "cm.hintOpen",
  "cm.hintCopyPath",
  "cm.hintProperties",
  "cm.hintSettings",
  "styleIos",
  "styleAndroid",
  "wpWindows",
  "themeMac",
  "grp.extPlaceholder",
  "grp.useHello",
  "themeFileName",
  "layoutFileName",
]);

// functions whose arguments are text; every other one gets numbers (and a boolean second)
const TEXT_ARGS = new Set(["openWithApp", "webSearch", "ql.fileOfType", "grp.helloMessage"]);
const samples = (path: string): unknown[][] =>
  TEXT_ARGS.has(path) ? [["pdf"], [""]] : [[0, false], [1, true], [2, false], [12, true]];

type Leaf = { path: string; a: string; b: string };
function leaves(a: unknown, b: unknown, path: string, out: Leaf[]): Leaf[] {
  if (typeof a === "function") {
    for (const args of samples(path)) {
      out.push({ path: `${path}(${args.join(", ")})`, a: a(...args), b: (b as (...x: unknown[]) => string)(...args) });
    }
  } else if (a && typeof a === "object") {
    for (const k of Object.keys(a)) leaves((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], path ? `${path}.${k}` : k, out);
  } else out.push({ path, a: a as string, b: b as string });
  return out;
}

it("translates every Turkish string into English", () => {
  const all = leaves(en, tr, "", []);
  expect(all.length).toBeGreaterThan(500);
  for (const { path, a: e, b: s } of all) {
    expect(typeof e === "string" && e.trim().length > 0, `${path} is empty`).toBe(true);
    const base = path.replace(/\(.*\)$/, "");
    if (!SAME.has(base)) expect(e, `${path} is still the Turkish text`).not.toBe(s);
  }
});

it("translates every string into Simplified Chinese", () => {
  const vsEn = leaves(zh, en, "", []);
  expect(vsEn.length).toBeGreaterThan(500);
  for (const { path, a: z, b: e } of vsEn) {
    expect(typeof z === "string" && z.trim().length > 0, `${path} is empty`).toBe(true);
    const base = path.replace(/\(.*\)$/, "");
    if (!SAME_ZH_EN.has(base)) expect(z, `${path} is still the English text`).not.toBe(e);
  }
  const vsTr = leaves(zh, tr, "", []);
  for (const { path, a: z, b: s } of vsTr) {
    const base = path.replace(/\(.*\)$/, "");
    if (!SAME.has(base)) expect(z, `${path} is still the Turkish text`).not.toBe(s);
  }
});
