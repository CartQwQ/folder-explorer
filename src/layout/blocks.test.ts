import { describe, expect, it } from "vitest";
import type { Layout } from "../types";
import {
  blockNear,
  createFenceAt,
  createHeadingNear,
  FENCE_INSET,
  FENCE_PAD_X,
  FENCE_PAD_Y,
  FENCE_TITLE,
  fenceContentHeight,
  fenceGeometry,
  fenceHit,
  fenceOf,
  fenceSlotXY,
  freeRun,
  isBlock,
  isFence,
  isLarge,
  largeCardRadius,
  largeFolderGeometry,
  largeSlotCenter,
  planLargePage,
  supportsHighlightFirst,
  largeOf,
  setCollapsed,
  slotAt,
  snapMove,
  snapResize,
} from "./blocks";
import { coveredKeys, type GridInfo, type GridMap } from "./grid";
import { dragOccupancy, emptyLayout, moveToCell, normalizeLayout, occupancy, setLargeFolder, sortFolderChildren, updateFolder } from "./model";

const g: GridInfo = {
  monitorId: "M",
  primary: true,
  left: 0,
  top: 0,
  width: 1000,
  height: 600,
  workLeft: 0,
  workTop: 0,
  workWidth: 1000,
  workHeight: 600,
  originX: 0,
  originY: 0,
  cols: 10,
  rows: 6,
  cellW: 100,
  cellH: 100,
  iconSize: 48,
};
const grids: GridMap = { M: g };

function withFence(): Layout {
  const l = emptyLayout();
  l.folders["v:f"] = { id: "v:f", name: "F", color: null, children: ["a", "b"], display: "fence" };
  l.placements["v:f"] = { m: "M", p: 0, c: 2, r: 1, w: 3, h: 2 };
  l.placements.x = { m: "M", p: 0, c: 0, r: 0 };
  return l;
}

describe("fence geometry", () => {
  it("covers its cells minus the inset, one children column per cell", () => {
    const geo = fenceGeometry(g, { m: "M", p: 0, c: 2, r: 1, w: 3, h: 2 });
    expect(geo.x).toBe(200 + FENCE_INSET);
    expect(geo.y).toBe(100 + FENCE_INSET);
    expect(geo.w).toBe(300 - FENCE_INSET * 2);
    expect(geo.h).toBe(200 - FENCE_INSET * 2);
    expect(geo.bodyY).toBe(geo.y + FENCE_TITLE);
    expect(geo.bodyH).toBe(geo.h - FENCE_TITLE);
    expect(geo.cols).toBe(3);
    expect(geo.cellW * geo.cols).toBeCloseTo(geo.w - FENCE_PAD_X * 2);
  });

  it("a collapsed fence is only its title bar", () => {
    const geo = fenceGeometry(g, { m: "M", p: 0, c: 0, r: 0, w: 2, h: 2 }, true);
    expect(geo.h).toBe(FENCE_TITLE);
    expect(geo.bodyH).toBe(0);
  });

  it("lays children out row by row and sizes the scroll content", () => {
    const geo = fenceGeometry(g, { m: "M", p: 0, c: 0, r: 0, w: 3, h: 2 });
    expect(fenceSlotXY(geo, 0)).toEqual({ x: FENCE_PAD_X, y: FENCE_PAD_Y });
    expect(fenceSlotXY(geo, 4)).toEqual({ x: FENCE_PAD_X + geo.cellW, y: FENCE_PAD_Y + geo.cellH });
    expect(fenceContentHeight(geo, 7)).toBe(3 * geo.cellH + FENCE_PAD_Y * 2);
    expect(fenceContentHeight(geo, 0)).toBe(FENCE_PAD_Y * 2);
  });
});

describe("hit testing inside a fence", () => {
  const geo = fenceGeometry(g, { m: "M", p: 0, c: 2, r: 1, w: 3, h: 2 });

  it("title bar vs body, in children-grid coordinates with scrolling", () => {
    expect(fenceHit(geo, 250, geo.y + 5).part).toBe("title");
    const hit = fenceHit(geo, geo.x + FENCE_PAD_X + 10, geo.bodyY + FENCE_PAD_Y + 20, 40);
    expect(hit).toEqual({ part: "body", bx: 10, by: 60 });
    expect(fenceHit(fenceGeometry(g, { m: "M", p: 0, c: 2, r: 1, w: 3, h: 2 }, true), 250, 250).part).toBe("title");
  });

  it("slots: clamped to the columns, never past the end", () => {
    expect(slotAt(150, 20, 3, 100, 100, 5)).toEqual({ col: 1, row: 0, slot: 1 });
    expect(slotAt(350, 120, 3, 100, 100, 5)).toEqual({ col: 2, row: 1, slot: 5 });
    expect(slotAt(-20, -5, 3, 100, 100, 5)).toEqual({ col: 0, row: 0, slot: 0 });
    expect(slotAt(50, 900, 3, 100, 100, 5).slot).toBe(5);
    expect(slotAt(50, 50, 3, 100, 100, 0).slot).toBe(0);
  });
});

describe("fence queries", () => {
  it("knows fences, blocks and the fence of a child", () => {
    const l = withFence();
    l.headings["h:1"] = { id: "h:1", text: "T", style: "title", align: "left" };
    l.placements["h:1"] = { m: "M", p: 0, c: 0, r: 5, w: 3 };
    l.folders["v:g"] = { id: "v:g", name: "G", color: null, children: ["c"] };
    l.placements["v:g"] = { m: "M", p: 0, c: 9, r: 0 };
    expect(isFence(l, "v:f")).toBe(true);
    expect(isFence(l, "v:g")).toBe(false);
    expect(isBlock(l, "h:1")).toBe(true);
    expect(isBlock(l, "x")).toBe(false);
    expect(fenceOf(l, "a")).toBe("v:f");
    expect(fenceOf(l, "c")).toBeNull();
    expect(fenceOf(l, "x")).toBeNull();
  });

  it("collapsing is stored on the group and survives normalizing", () => {
    const l = setCollapsed(withFence(), "v:f", true);
    expect(l.folders["v:f"].collapsed).toBe(true);
    expect(normalizeLayout(JSON.parse(JSON.stringify(l))).folders["v:f"].collapsed).toBe(true);
    const open = setCollapsed(l, "v:f", false);
    expect("collapsed" in open.folders["v:f"]).toBe(false);
    expect(setCollapsed(open, "v:f", false)).toBe(open);
  });
});

describe("creating fences and headings", () => {
  it("a fence takes the default size with the clicked cell as its corner", () => {
    const r = createFenceAt(emptyLayout(), grids, { m: "M", p: 0, c: 4, r: 2 }, "Kutu", null);
    expect(r.layout.folders[r.folderId]).toMatchObject({ display: "fence", children: [], name: "Kutu" });
    expect(r.layout.placements[r.folderId]).toEqual({ m: "M", p: 0, c: 4, r: 2, w: 3, h: 2 });
  });

  it("shifts left / up to stay on the grid, then shrinks, then goes to the nearest free spot", () => {
    const edge = createFenceAt(emptyLayout(), grids, { m: "M", p: 0, c: 9, r: 5 }, "K", null);
    expect(edge.layout.placements[edge.folderId]).toEqual({ m: "M", p: 0, c: 7, r: 4, w: 3, h: 2 });

    const l = emptyLayout();
    // a column of icons at c = 3 leaves only two free columns right of c = 1
    for (let r = 0; r < 6; r++) l.placements[`i${r}`] = { m: "M", p: 0, c: 3, r };
    for (let r = 0; r < 6; r++) l.placements[`j${r}`] = { m: "M", p: 0, c: 0, r };
    const small = blockNear(occupancy(l), grids, { m: "M", p: 0, c: 1, r: 0 }, [
      { w: 3, h: 2 },
      { w: 2, h: 2 },
    ]);
    expect(small).toEqual({ m: "M", p: 0, c: 1, r: 0, w: 2, h: 2 });

    const taken = blockNear(occupancy(l), grids, { m: "M", p: 0, c: 3, r: 0 }, [{ w: 3, h: 2 }]);
    expect(taken).toMatchObject({ w: 3, h: 2 });
    const occ = occupancy(l);
    expect(coveredKeys(taken).some((k) => occ.has(k))).toBe(false);
  });

  it("headings are 3 cells wide, dividers take the free run up to 6", () => {
    const l = emptyLayout();
    l.placements.x = { m: "M", p: 0, c: 6, r: 0 };
    expect(freeRun(occupancy(l), g, { m: "M", p: 0, c: 1, r: 0 }, 9)).toBe(5);
    expect(freeRun(occupancy(l), g, { m: "M", p: 0, c: 6, r: 0 }, 9)).toBe(0);

    const h = createHeadingNear(l, grids, { m: "M", p: 0, c: 1, r: 0 }, "title");
    expect(h.layout.headings[h.headingId]).toEqual({ id: h.headingId, text: "", style: "title", align: "left" });
    expect(h.layout.placements[h.headingId]).toEqual({ m: "M", p: 0, c: 1, r: 0, w: 3 });

    const d = createHeadingNear(l, grids, { m: "M", p: 0, c: 0, r: 1 }, "divider");
    expect(d.layout.placements[d.headingId]).toEqual({ m: "M", p: 0, c: 0, r: 1, w: 6 });

    const short = createHeadingNear(l, grids, { m: "M", p: 0, c: 4, r: 0 }, "divider");
    expect(short.layout.placements[short.headingId]).toEqual({ m: "M", p: 0, c: 4, r: 0, w: 2 });

    const moved = createHeadingNear(l, grids, { m: "M", p: 0, c: 6, r: 0 }, "title");
    const pl = moved.layout.placements[moved.headingId];
    expect(pl.w).toBe(3);
    expect(pl.c + 3 <= 6 || pl.c > 6 || pl.r !== 0).toBe(true);
  });

  it("underline is kept only when on", () => {
    const l = normalizeLayout({
      headings: { "h:1": { text: "A", style: "title", align: "center", underline: true }, "h:2": { underline: "yes" } },
      placements: { "h:1": { m: "M", p: 0, c: 0, r: 0 }, "h:2": { m: "M", p: 0, c: 1, r: 0 } },
    });
    expect(l.headings["h:1"].underline).toBe(true);
    expect("underline" in l.headings["h:2"]).toBe(false);
  });
});

describe("moving and resizing blocks", () => {
  it("拖动途中桌面布局变化后，预览会避开新增的占格并释放旧位置", () => {
    const l = withFence();
    const cells = dragOccupancy(["v:f"]);
    expect(snapResize(l, grids, "v:f", 600, 300, "xy", cells(l))).toEqual({ w: 4, h: 2 });
    const changed = moveToCell(l, grids, ["x"], "x", { m: "M", p: 0, c: 5, r: 1 });
    expect(snapResize(changed, grids, "v:f", 600, 300, "xy", cells(changed))).toBeNull();
    expect(snapMove(changed, grids, "v:f", g, 0, 0, 0, cells(changed))).toMatchObject({ c: 0, r: 0 });
    expect(snapMove(changed, grids, "v:f", g, 0, 200, 100, cells(changed))).toEqual(l.placements["v:f"]);
  });

  it("snaps the held corner to the nearest cell and keeps the block on the grid", () => {
    const l = withFence();
    expect(snapMove(l, grids, "v:f", g, 0, 640, 260)).toEqual({ m: "M", p: 0, c: 6, r: 3, w: 3, h: 2 });
    expect(snapMove(l, grids, "v:f", g, 0, 990, 590)).toEqual({ m: "M", p: 0, c: 7, r: 4, w: 3, h: 2 });
    expect(snapMove(l, grids, "v:f", g, 1, -50, -50)).toEqual({ m: "M", p: 1, c: 0, r: 0, w: 3, h: 2 });
  });

  it("over taken cells it shows where the drop will really land", () => {
    const l = withFence();
    const to = snapMove(l, grids, "v:f", g, 0, 0, 0)!;
    expect(to).toMatchObject({ w: 3, h: 2 });
    expect(to.c === 0 && to.r === 0).toBe(false);
    const moved = moveToCell(l, grids, ["v:f"], "v:f", { m: to.m, p: to.p, c: to.c, r: to.r });
    expect(moved.placements["v:f"]).toEqual(to);
  });

  it("resizes by whole cells and refuses covering other entries", () => {
    const l = withFence();
    l.placements.y = { m: "M", p: 0, c: 6, r: 1 };
    // the handle (bottom-right corner) is dragged
    expect(snapResize(l, grids, "v:f", 200 + 4 * 100 - 30, 100 + 3 * 100 + 20)).toEqual({ w: 4, h: 3 });
    expect(snapResize(l, grids, "v:f", 200 + 5 * 100, 300)).toBeNull();
    expect(snapResize(l, grids, "v:f", 150, 50)).toEqual({ w: 1, h: 1 });
    expect(snapResize(l, grids, "v:f", 5000, 5000)).toBeNull();
    expect(snapResize(l, grids, "v:f", 500, 999, "x")).toEqual({ w: 3, h: 2 });
    expect(snapResize(l, grids, "nope", 0, 0)).toBeNull();
  });
});

describe("phone-style large folders", () => {
  it("centers the large grid in its target bounds and packs around a featured icon", () => {
    const grid = (w: number, h: number) => largeFolderGeometry(g, { m: "M", p: 0, c: 0, r: 0, w, h }, 3, true);
    for (const [w, h] of [[2, 1], [1, 2], [2, 2], [2, 3], [3, 2], [3, 3], [4, 3]]) {
      const geo = grid(w, h);
      const cells = Array.from({ length: w * h }, (_, i) => largeSlotCenter(geo, i, false));
      expect(cells[0].x + cells.at(-1)!.x).toBeCloseTo(geo.cardW);
      expect(cells[0].y + cells.at(-1)!.y).toBeCloseTo(geo.cardH);
      if (!supportsHighlightFirst(w, h)) continue;
      expect(largeSlotCenter(geo, 0, true)).toEqual({
        x: (cells[0].x + cells[w + 1].x) / 2,
        y: (cells[0].y + cells[w + 1].y) / 2,
      });
      const free = cells.filter((_, i) => i % w >= 2 || i >= 2 * w);
      free.forEach((cell, i) => expect(largeSlotCenter(geo, i + 1, true)).toEqual(cell));
    }
  });

  it("keeps the current resize preview through small reversals at a cell boundary", () => {
    const l = emptyLayout();
    l.folders["v:a"] = { id: "v:a", name: "A", children: [], color: null, display: "large" };
    l.placements["v:a"] = { m: "M", p: 0, c: 0, r: 0, w: 3, h: 3 };
    const preview = (x: number, y: number, w: number, h: number) =>
      snapResize(l, grids, "v:a", x, y, "xy", undefined, { w, h });
    expect(preview(249, 249, 3, 3)).toEqual({ w: 3, h: 3 });
    expect(preview(240, 249, 3, 3)).toEqual({ w: 2, h: 3 });
    expect(preview(251, 240, 2, 3)).toEqual({ w: 2, h: 2 });
    expect(preview(260, 260, 2, 2)).toEqual({ w: 3, h: 3 });
    expect(preview(99, 101, 2, 1)).toEqual({ w: 2, h: 1 });
    expect(preview(80, 125, 2, 1)).toEqual({ w: 1, h: 2 });
  });

  it("switches between 1×1, 2×2, 3×3 large folders and survives normalizing", () => {
    const l = emptyLayout();
    l.folders["v:ai"] = { id: "v:ai", name: "AI", color: null, children: ["a", "b", "c", "d", "e"] };
    l.placements["v:ai"] = { m: "M", p: 0, c: 2, r: 1 };

    const l3 = setLargeFolder(l, grids, "v:ai", 3, 3);
    expect(isLarge(l3, "v:ai")).toBe(true);
    expect(isBlock(l3, "v:ai")).toBe(true);
    expect(isFence(l3, "v:ai")).toBe(false);
    expect(largeOf(l3, "a")).toBe("v:ai");
    expect(largeOf(l3, "missing")).toBeNull();
    expect(l3.placements["v:ai"]).toEqual({ m: "M", p: 0, c: 2, r: 1, w: 3, h: 3 });

    const persisted = normalizeLayout(JSON.parse(JSON.stringify(l3)));
    expect(persisted.folders["v:ai"].display).toBe("large");
    expect(persisted.placements["v:ai"]).toEqual({ m: "M", p: 0, c: 2, r: 1, w: 3, h: 3 });

    const l2 = setLargeFolder(l3, grids, "v:ai", 2, 2);
    expect(l2.placements["v:ai"]).toEqual({ m: "M", p: 0, c: 2, r: 1, w: 2, h: 2 });

    const small = updateFolder(l2, grids, "v:ai", { display: null });
    expect(isLarge(small, "v:ai")).toBe(false);
    expect(small.placements["v:ai"]).toEqual({ m: "M", p: 0, c: 2, r: 1 });
  });

  it("changes preview density without resizing a desktop group or its occupied cells", () => {
    const pl = { m: "M", p: 0, c: 2, r: 1, w: 3, h: 3 };
    const dense = largeFolderGeometry(g, pl, 3, true);
    const roomy = largeFolderGeometry(g, pl, 2, true);
    expect(roomy).toMatchObject({ cols: 2, rows: 2, cardW: dense.cardW, cardH: dense.cardH });
    expect(roomy.iconSize).toBeGreaterThan(dense.iconSize);
    expect(planLargePage(roomy.cols, roomy.rows, 11, 0, false).directCount).toBe(3);
  });

  it("uses the full shape slider on wide desktop cards", () => {
    expect([0, 0.21, 0.3, 0.5].map((r) => largeCardRadius(220, 240, r))).toEqual([0, 46, 66, 110]);
  });

  it("shifts inward near edges and computes clean slot grids", () => {
    const l = emptyLayout();
    l.folders["v:ai"] = { id: "v:ai", name: "AI", color: null, children: ["a", "b"] };
    l.placements["v:ai"] = { m: "M", p: 0, c: 9, r: 5 };

    const l3 = setLargeFolder(l, grids, "v:ai", 3, 3);
    expect(l3.placements["v:ai"]).toEqual({ m: "M", p: 0, c: 7, r: 3, w: 3, h: 3 });

    const geo3 = largeFolderGeometry(g, l3.placements["v:ai"], 3, true);
    expect(geo3.cols).toBe(3);
    expect(geo3.rows).toBe(3);
    expect(geo3.iconSize).toBeGreaterThanOrEqual(32);

    const geo2 = largeFolderGeometry(g, { m: "M", p: 0, c: 0, r: 0, w: 2, h: 2 }, 3, true);
    expect(geo2.cols).toBe(2);
    expect(geo2.rows).toBe(2);

    // large folders allow multi-shape spans (2×1, 1×2, 3×2, 2×3, 3×4) while refusing 1×1
    const snapped = snapResize(l3, grids, "v:ai", 700 + 80, 300 + 80);
    expect(snapped && snapped.w * snapped.h).toBeGreaterThanOrEqual(2);

    const geoStrip = largeFolderGeometry(g, { m: "M", p: 0, c: 0, r: 0, w: 2, h: 1 }, 2, true);
    expect(geoStrip.cols).toBe(2);
    expect(geoStrip.rows).toBe(1);
    expect(geoStrip.iconSize).toBeGreaterThanOrEqual(24);
  });

  it("plans in-card pagination and 2×2 first-icon highlight grids accurately", () => {
    expect(supportsHighlightFirst(2, 1)).toBe(false);
    expect(supportsHighlightFirst(2, 2)).toBe(false);
    expect(supportsHighlightFirst(3, 2)).toBe(true);
    expect(supportsHighlightFirst(3, 3)).toBe(true);

    // Standard 3×3 with 15 items: page 0 shows 8 direct + 2×2 overflow; page 1 shows remaining 7
    const p0 = planLargePage(3, 3, 15, 0, false);
    expect(p0).toEqual({
      page: 0,
      pageCount: 2,
      start: 0,
      directCount: 8,
      hasOverflow: true,
      highlightActive: false,
    });
    const p1 = planLargePage(3, 3, 15, 1, false);
    expect(p1).toEqual({
      page: 1,
      pageCount: 2,
      start: 8,
      directCount: 7,
      hasOverflow: false,
      highlightActive: false,
    });

    // Highlight-first 3×3 (page 0 holds 6 items total: 1× 2×2 + 5× 1×1, or 5 direct + overflow)
    const h0 = planLargePage(3, 3, 10, 0, true);
    expect(h0.highlightActive).toBe(true);
    expect(h0.directCount).toBe(5);
    expect(h0.hasOverflow).toBe(true);
    expect(h0.pageCount).toBe(2);

    const h1 = planLargePage(3, 3, 10, 1, true);
    expect(h1.highlightActive).toBe(false);
    expect(h1.start).toBe(5);
    expect(h1.directCount).toBe(5);
    expect(h1.hasOverflow).toBe(false);
  });

  it("sorts folder children by name, usage, and file type while keeping subfolders first", () => {
    const base = normalizeLayout({
      folders: {
        "v:apps": { id: "v:apps", name: "Apps", color: "#fff", children: ["z.txt", "a.exe", "m.png", "v:sub"] },
        "v:sub": { id: "v:sub", name: "Sub", color: "#888", children: [] },
      },
      placements: { "v:apps": { m: "M", p: 0, c: 0, r: 0 } },
    });
    const fid = "v:apps";
    const info = (id: string) => {
      if (id === "v:sub") return { name: "Sub", ext: "", usage: 1, isFolder: true };
      if (id === "z.txt") return { name: "Zeta", ext: "txt", usage: 5, isFolder: false };
      if (id === "a.exe") return { name: "Alpha", ext: "exe", usage: 2, isFolder: false };
      return { name: "Mid", ext: "png", usage: 12, isFolder: false };
    };
    expect(sortFolderChildren(base, fid, "name", info).folders[fid].children).toEqual(["v:sub", "a.exe", "m.png", "z.txt"]);
    expect(sortFolderChildren(base, fid, "usage", info).folders[fid].children).toEqual(["v:sub", "m.png", "z.txt", "a.exe"]);
    expect(sortFolderChildren(base, fid, "type", info).folders[fid].children).toEqual(["v:sub", "a.exe", "m.png", "z.txt"]);
    // Already sorted -> returns identical reference (no wasted commit/undo step)
    const sorted = sortFolderChildren(base, fid, "usage", info);
    expect(sortFolderChildren(sorted, fid, "usage", info)).toBe(sorted);
  });
});
