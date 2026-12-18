import { describe, expect, it } from "vitest";
import { t } from "../i18n";
import { groupMenu, headingMenu } from "./model";

describe("native heading menu", () => {
  it("keeps heading actions and selected values in the Win32 popup", () => {
    const menu = headingMenu({ style: "title", align: "center", underline: true });
    expect(menu.map((item) => item.sep ? "-" : item.id)).toEqual([
      "heading:edit", "heading:align", "heading:style", "heading:underline", "-", "heading:delete",
    ]);
    expect(menu[1].items?.map((item) => [item.id, item.checked])).toEqual([
      ["heading:align:left", false], ["heading:align:center", true],
    ]);
    expect(menu[2].items?.filter((item) => item.checked).map((item) => item.id)).toEqual(["heading:style:title"]);
    expect(menu.find((item) => item.id === "heading:underline")?.checked).toBe(true);
  });

  it("omits underline for dividers and checks the divider style", () => {
    const menu = headingMenu({ style: "divider", align: "left" });
    expect(menu.some((item) => item.id === "heading:underline")).toBe(false);
    expect(menu[2].items?.filter((item) => item.checked).map((item) => item.id)).toEqual(["heading:style:divider"]);
  });
});

describe("native group menu", () => {
  const ids = (fence: boolean, collapsed?: boolean) => groupMenu(fence, collapsed).map((item) => item.sep ? "-" : item.id);

  it("opens a plain group and folds a fence", () => {
    expect(ids(false)).toEqual(["group:open", "group:rename", "group:preset", "group:settings", "-", "group:dissolve", "group:delete"]);
    expect(ids(true)).toEqual(["group:collapse", "group:rename", "group:preset", "group:settings", "-", "group:dissolve", "group:delete"]);
  });

  it("labels the fold entry by the fence's state", () => {
    expect(groupMenu(true, false)[0].text).toBe(t.fence.collapse);
    expect(groupMenu(true, true)[0].text).toBe(t.fence.expand);
  });

  it("names the dissolve entry after a group or a fence", () => {
    const dissolve = (fence: boolean) => groupMenu(fence).find((item) => item.id === "group:dissolve")?.text;
    expect(dissolve(false)).toBe(t.ungroup);
    expect(dissolve(true)).toBe(t.fence.dissolve);
  });

  it("includes a folder size submenu with multi-shape ColorOS spans, highlight-first, sort & presets", () => {
    const menu = groupMenu(false, false, "large-3x3", { available: true, active: true }, true);
    const size = menu.find((item) => item.id === "group:size");
    expect(size?.items?.map((item) => [item.id, item.checked])).toEqual([
      ["group:size:small", false],
      ["group:size:2x1", false],
      ["group:size:1x2", false],
      ["group:size:2x2", false],
      ["group:size:3x2", false],
      ["group:size:2x3", false],
      ["group:size:3x3", true],
      ["group:size:3x4", false],
      ["group:size:fence", false],
    ]);
    const hi = menu.find((item) => item.id === "group:highlightFirst");
    expect(hi?.checked).toBe(true);
    const sort = menu.find((item) => item.id === "group:sort");
    expect(sort?.items?.map((i) => i.id)).toEqual(["group:sort:name", "group:sort:usage", "group:sort:type"]);
    const preset = menu.find((item) => item.id === "group:preset");
    expect(preset?.items?.map((i) => i.id)).toEqual([
      "group:preset:frosted",
      "group:preset:dark",
      "group:preset:clear",
      "group:preset:default",
    ]);
  });
});
