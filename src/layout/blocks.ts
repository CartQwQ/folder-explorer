// Fences (groups shown as an always-open box over w × h cells) and headings / dividers on the
// desktop grid: geometry, hit testing and placement. Pure; every operation returns a new layout.

import type { Heading, Layout, Placement } from "../types";
import { cellKey, cellXY, primaryGrid, type GridInfo, type GridMap } from "./grid";
import {
  canPlace,
  createFolderAt,
  createHeadingAt,
  DEFAULT_FENCE_SIZE,
  DEFAULT_LARGE_SIZE,
  isFolderId,
  isHeadingId,
  nearestFree,
  occupancy,
  resizePlacement,
  spanOf,
  withSpan,
} from "./model";

/** The box sits this far inside its cells. */
export const FENCE_INSET = 4;
export const FENCE_TITLE = 28;
/** Padding of the children grid inside the body. */
export const FENCE_PAD_X = 4;
export const FENCE_PAD_Y = 2;

/** Large folder tile inset and bottom label reserve. */
export const LARGE_INSET = 5;
export const LARGE_LABEL_H = 22;
export const LARGE_LABEL_GAP = 4;

/** Sizes a new fence or large folder tries, largest first. */
export const FENCE_SIZES = [DEFAULT_FENCE_SIZE, { w: 2, h: 2 }, { w: 2, h: 1 }];
export const LARGE_SIZES = [
  DEFAULT_LARGE_SIZE,
  { w: 2, h: 2 },
  { w: 3, h: 2 },
  { w: 2, h: 3 },
  { w: 2, h: 1 },
  { w: 1, h: 2 },
  { w: 3, h: 4 },
];
export const HEADING_WIDTH = 3;
export const DIVIDER_MAX_WIDTH = 6;

type BlockLayout = Pick<Layout, "folders" | "placements" | "headings">;

/** A group with display "fence" that sits on the desktop. */
export const isFence = (l: BlockLayout, id: string) =>
  isFolderId(id) && l.folders[id]?.display === "fence" && !!l.placements[id];

/** A group with display "large" (phone-style big folder) that sits on the desktop. */
export const isLarge = (l: BlockLayout, id: string) =>
  isFolderId(id) && l.folders[id]?.display === "large" && !!l.placements[id];

/** Fences, large folders and headings: drawn as blocks over their cells, moved / resized by their own handles. */
export const isBlock = (l: BlockLayout, id: string) => (isHeadingId(id) && !!l.headings[id]) || isFence(l, id) || isLarge(l, id);

/** The fence `id` is a direct child of, else null. */
export function fenceOf(l: Layout, id: string): string | null {
  for (const f of Object.values(l.folders)) {
    if (f.children.includes(id)) return isFence(l, f.id) ? f.id : null;
  }
  return null;
}

/** The desktop large folder `id` is a direct child of, else null. */
export function largeOf(l: Layout, id: string): string | null {
  for (const f of Object.values(l.folders)) {
    if (f.children.includes(id)) return isLarge(l, f.id) ? f.id : null;
  }
  return null;
}

// ---------------------------------------------------------------- geometry

export type FenceGeometry = {
  /** the box, relative to the monitor surface */
  x: number;
  y: number;
  w: number;
  h: number;
  /** top of the body (below the title bar), relative to the monitor surface */
  bodyY: number;
  bodyH: number;
  /** the children grid */
  cols: number;
  cellW: number;
  cellH: number;
};

export function fenceGeometry(g: GridInfo, pl: Placement, collapsed = false): FenceGeometry {
  const span = spanOf(pl);
  const { x, y } = cellXY(g, pl.c, pl.r);
  const w = span.w * g.cellW - FENCE_INSET * 2;
  const full = span.h * g.cellH - FENCE_INSET * 2;
  const h = collapsed ? Math.min(full, FENCE_TITLE) : full;
  const inner = Math.max(1, w - FENCE_PAD_X * 2);
  const cols = Math.max(1, Math.round(inner / g.cellW));
  return {
    x: x + FENCE_INSET,
    y: y + FENCE_INSET,
    w,
    h,
    bodyY: y + FENCE_INSET + FENCE_TITLE,
    bodyH: Math.max(0, h - FENCE_TITLE),
    cols,
    cellW: inner / cols,
    cellH: g.cellH,
  };
}

/** Height of a fence's children grid with `count` children. */
export const fenceContentHeight = (geo: FenceGeometry, count: number) =>
  Math.ceil(count / geo.cols) * geo.cellH + FENCE_PAD_Y * 2;

/** Top-left of child slot `i`, relative to the children grid (scrolling included). */
export const fenceSlotXY = (geo: FenceGeometry, i: number) => ({
  x: FENCE_PAD_X + (i % geo.cols) * geo.cellW,
  y: FENCE_PAD_Y + Math.floor(i / geo.cols) * geo.cellH,
});

/**
 * The slot under a point of a children grid of `count` items plus one free slot; `bx` / `by` are
 * measured from the grid's first cell (scrolling included).
 */
export function slotAt(bx: number, by: number, cols: number, cellW: number, cellH: number, count: number) {
  const col = Math.min(cols - 1, Math.max(0, Math.floor(bx / cellW)));
  const row = Math.max(0, Math.floor(by / cellH));
  return { col, row, slot: Math.min(Math.max(0, count), row * cols + col) };
}

/**
 * Where a point (relative to the monitor surface) falls in a fence: the title bar (also the margin
 * around the box and a collapsed body) or the body, with the point in children-grid coordinates.
 */
export function fenceHit(geo: FenceGeometry, lx: number, ly: number, scrollTop = 0) {
  const body = geo.bodyH > 0 && ly >= geo.bodyY;
  return {
    part: body ? ("body" as const) : ("title" as const),
    bx: lx - geo.x - FENCE_PAD_X,
    by: ly - geo.bodyY - FENCE_PAD_Y + scrollTop,
  };
}

// ---------------------------------------------------------------- placement

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Where a new block goes for a click on `cell`: the first of `sizes` that fits with the clicked
 * cell inside it (the cell as its top-left corner first, else shifted left / up), else the
 * nearest free spot for the first size.
 */
export function blockNear(
  occ: Map<string, string>,
  grids: GridMap,
  cell: Placement,
  sizes: { w: number; h: number }[],
): Placement {
  const g = grids[cell.m] ?? primaryGrid(grids);
  for (const s of sizes) {
    const w = Math.min(s.w, g.cols);
    const h = Math.min(s.h, g.rows);
    for (let dc = 0; dc < w; dc++) {
      for (let dr = 0; dr < h; dr++) {
        const pl = withSpan({ m: g.monitorId, p: cell.p, c: cell.c - dc, r: cell.r - dr }, w, h);
        if (pl.c >= 0 && pl.r >= 0 && canPlace(occ, grids, pl)) return pl;
      }
    }
  }
  const first = sizes[0] ?? { w: 1, h: 1 };
  return nearestFree(occ, grids, withSpan({ ...cell, m: g.monitorId }, first.w, first.h));
}

/** Free cells on `pl`'s row from `pl` to the right (0 when `pl` is taken), at most `max`. */
export function freeRun(occ: Map<string, string>, g: GridInfo, pl: Placement, max: number) {
  let n = 0;
  while (n < max && pl.c + n < g.cols && !occ.has(cellKey(pl.m, pl.p, pl.c + n, pl.r))) n++;
  return n;
}

/** A new empty group shown as a fence near `cell` (see `blockNear`). */
export function createFenceAt(
  l0: Layout,
  grids: GridMap,
  cell: Placement,
  name: string,
  color: string | null,
): { layout: Layout; folderId: string } {
  const pl = blockNear(occupancy(l0), grids, cell, FENCE_SIZES);
  // the block is free, so the group's single cell lands on its top-left corner
  const r = createFolderAt(l0, grids, { placement: withSpan(pl) }, name, color);
  r.layout.folders[r.folderId] = { ...r.layout.folders[r.folderId], display: "fence" };
  r.layout.placements[r.folderId] = pl;
  return r;
}

/**
 * A new heading (3 cells wide where that fits) or divider (the free run to the right, up to 6
 * cells) at `cell`; a shorter one when less is free, the nearest free spot when the cell is taken.
 */
export function createHeadingNear(
  l0: Layout,
  grids: GridMap,
  cell: Placement,
  style: Heading["style"],
): { layout: Layout; headingId: string } {
  const g = grids[cell.m] ?? primaryGrid(grids);
  const at = { m: g.monitorId, p: cell.p, c: cell.c, r: cell.r };
  const max = Math.min(style === "divider" ? DIVIDER_MAX_WIDTH : HEADING_WIDTH, g.cols);
  const run = freeRun(occupancy(l0), g, at, max);
  return createHeadingAt(l0, grids, { style, text: "" }, withSpan(at, run || max, 1));
}

/**
 * Where a moved block lands when its top-left corner is held at (lx, ly) on monitor `g`'s
 * surface, page `page`: the nearest cell (kept on the grid), else the nearest spot where the whole
 * block fits — what `moveToCell` will do on the drop.
 */
export function snapMove(
  l: Layout, grids: GridMap, id: string, g: GridInfo, page: number, lx: number, ly: number, cells?: ReadonlyMap<string, string>,
): Placement | null {
  const pl = l.placements[id];
  if (!pl) return null;
  const { w, h } = spanOf(pl);
  const c = clamp(Math.round((lx - g.originX) / g.cellW), 0, Math.max(0, g.cols - w));
  const r = clamp(Math.round((ly - g.originY) / g.cellH), 0, Math.max(0, g.rows - h));
  const want = withSpan({ m: g.monitorId, p: page, c, r }, w, h);
  const occ = cells ?? occupancy(l, new Set([id]));
  return canPlace(occ, grids, want) ? want : nearestFree(occ, grids, want);
}

export type LargeGeometry = {
  /** inset from the spanned cell edges */
  inset: number;
  /** outer box within the spanned cells, relative to the block origin */
  w: number;
  h: number;
  /** rounded glass card size (sits above the bottom label when labels are shown) */
  cardW: number;
  cardH: number;
  /** inner icon grid */
  cols: number;
  rows: number;
  pad: number;
  gap: number;
  /** interactive slot size (px) */
  slotSize: number;
  /** actual icon glyph size inside each slot (px) */
  iconSize: number;
};

/** Corner radius of a large-folder card (shared by the card itself and the iOS panel open morph). */
export function largeCardRadius(w: number, h: number, radiusRatio: number): number {
  return Math.round(Math.min(w, h) * clamp(radiusRatio, 0, 0.5));
}

/** 只改变卡片内的密度；条形与小卡保留原容量，加大的卡片仍能多显示一行或一列。 */
export function largePreview(span: { w: number; h: number }, preview: 2 | 3) {
  const count = (n: number) => clamp(preview === 2 && n >= 3 ? n - 1 : n, 1, 6);
  return { cols: count(span.w), rows: count(span.h) };
}

/** Whether a large folder's inner grid is roomy enough for ColorOS HighLightGrid (first icon 2×2). */
export const supportsHighlightFirst = (cols: number, rows: number) => cols >= 2 && rows >= 2 && cols * rows >= 6;

export type LargePagePlan = {
  /** Clamped current page index (0-based). */
  page: number;
  /** Total number of in-card pages (>= 1). */
  pageCount: number;
  /** Start index into the folder's full item list for the current page. */
  start: number;
  /** Number of direct-launch icons rendered on the current page. */
  directCount: number;
  /** Whether the bottom-right corner renders the 2×2 overflow ("more") cluster on the current page. */
  hasOverflow: boolean;
  /** Whether slot 0 on this page renders as a 2×2 highlight icon. */
  highlightActive: boolean;
};

/**
 * Pure pagination & slot capacity planner for ColorOS-style large folders (including 2×1 / 1×2 /
 * 2×2 / 3×2 / 2×3 / 3×3 / 3×4 shapes, HighLightGrid 2×2 first icon, and in-card pagination).
 */
export function planLargePage(
  cols: number,
  rows: number,
  totalItems: number,
  requestedPage: number,
  highlightFirst: boolean,
): LargePagePlan {
  const cells = Math.max(2, cols * rows);
  const canHighlight = highlightFirst && supportsHighlightFirst(cols, rows);
  const firstCap = canHighlight ? cells - 3 : cells;

  if (totalItems <= firstCap) {
    return {
      page: 0,
      pageCount: 1,
      start: 0,
      directCount: totalItems,
      hasOverflow: false,
      highlightActive: canHighlight && totalItems > 0,
    };
  }

  // Page 0 shows `firstDirect` direct items + 2×2 overflow button. Subsequent pages show `otherDirect`
  // items + overflow while more items follow; the final page fills up to `cells` cleanly without overflow.
  const firstDirect = Math.max(1, firstCap - 1);
  const otherDirect = Math.max(1, cells - 1);
  // 首尾两页容量已知，中间页都要留一格给“更多”，无需逐页构建索引。
  const middleItems = Math.max(0, totalItems - firstDirect - cells);
  const pageCount = 2 + Math.ceil(middleItems / otherDirect);
  const page = clamp(Math.floor(requestedPage), 0, pageCount - 1);
  const start = page === 0 ? 0 : firstDirect + (page - 1) * otherDirect;
  const isLast = page === pageCount - 1;
  const maxOnPage = page === 0 ? firstCap : cells;
  const remaining = Math.max(0, totalItems - start);
  const hasOverflow = !isLast && remaining > maxOnPage;
  const directCount = hasOverflow ? (page === 0 ? firstDirect : otherDirect) : Math.min(remaining, maxOnPage);
  return {
    page,
    pageCount,
    start,
    directCount,
    hasOverflow,
    highlightActive: page === 0 && canHighlight && totalItems > 0,
  };
}

/**
 * Geometry of a phone-style large folder spanning `pl.w × pl.h` cells.
 * Supports ColorOS multi-shape grids: 2×1, 1×2, 2×2, 3×2, 2×3, 3×3, 3×4.
 */
export function cardGeometry(g: GridInfo, pl: Placement, showLabel: boolean) {
  const span = spanOf(pl);
  const w = Math.max(48, span.w * g.cellW - LARGE_INSET * 2);
  const h = Math.max(48, span.h * g.cellH - LARGE_INSET * 2);
  const cardH = showLabel ? Math.max(44, h - LARGE_LABEL_H - LARGE_LABEL_GAP) : h;
  return { inset: LARGE_INSET, w, h, cardW: w, cardH };
}

export function largeFolderGeometry(g: GridInfo, pl: Placement, preview: 2 | 3, showLabel: boolean, radius = 0.26): LargeGeometry {
  const span = spanOf(pl);
  const card = cardGeometry(g, pl, showLabel);
  const { cardW, cardH } = card;
  const base = Math.min(cardW, cardH);
  const { cols, rows } = largePreview(span, preview);
  const strip = cols === 1 || rows === 1;
  // 近圆形时要留出圆弧切掉的角，拖拽命中与显示共用这一套间距。
  const corner = largeCardRadius(cardW, cardH, radius) * (1 - Math.SQRT1_2);
  const pad = Math.round(Math.max(corner, clamp(base * (strip ? 0.11 : cols >= 3 || rows >= 3 ? 0.08 : 0.1), 6, 22)));
  const gap = Math.round(clamp(base * (strip ? 0.07 : cols >= 3 || rows >= 3 ? 0.042 : 0.06), 4, 14));
  const cellW = (cardW - pad * 2 - gap * Math.max(0, cols - 1)) / cols;
  const cellH = (cardH - pad * 2 - gap * Math.max(0, rows - 1)) / rows;
  const slotSize = Math.max(20, Math.floor(Math.min(cellW, cellH)));
  const iconSize = Math.max(16, Math.round(slotSize * (strip ? 0.86 : 0.84)));
  return { ...card, cols, rows, pad, gap, slotSize, iconSize };
}

/** 图标中心以卡片最终尺寸为准，不依赖正在动画中的外框。首图占据左上 2×2。 */
export function largeSlotCenter(geo: LargeGeometry, index: number, highlight: boolean) {
  const { cols, rows, slotSize, gap, cardW, cardH } = geo;
  // 首图之后先填第一行右侧，再跳过第二行被首图占据的两格。
  const cell = !highlight || index === 0 ? index : index < cols - 1 ? index + 1 : index + 3;
  const first = highlight && index === 0;
  const col = first ? 0.5 : cell % cols;
  const row = first ? 0.5 : Math.floor(cell / cols);
  return {
    x: cardW / 2 + (col - (cols - 1) / 2) * (slotSize + gap),
    y: cardH / 2 + (row - (rows - 1) / 2) * (slotSize + gap),
  };
}

/**
 * Size of a block whose bottom-right handle is dragged to (lx, ly) on its monitor's surface:
 * whole cells, at least 1 × 1 (for large folders any shape with w * h >= 2 such as 2×1, 1×2, 2×2,
 * 3×2, 2×3, 3×3, 3×4), kept on the grid ("x": only the width changes).
 * Null when the block would cover another entry.
 */
export function snapResize(
  l: Layout,
  grids: GridMap,
  id: string,
  lx: number,
  ly: number,
  axis: "xy" | "x" = "xy",
  cells?: ReadonlyMap<string, string>,
  preview?: { w: number; h: number },
): { w: number; h: number } | null {
  const pl = l.placements[id];
  const g = pl ? grids[pl.m] : undefined;
  if (!pl || !g) return null;
  const cur = spanOf(pl);
  const large = isLarge(l, id);
  const { x, y } = cellXY(g, pl.c, pl.r);
  // 以最后一次有效预览为准，越过半格再多走 6px 才换档，避免边界处反复换行。
  const dw = (lx - x) / g.cellW;
  const dh = (ly - y) / g.cellH;
  const widget = l.headings[id]?.widget;
  const hold = large || widget ? preview : undefined;
  const cols = hold && Math.abs(dw - hold.w) <= 0.5 + 6 / g.cellW ? hold.w : Math.round(dw);
  const rows = hold && Math.abs(dh - hold.h) <= 0.5 + 6 / g.cellH ? hold.h : Math.round(dh);
  let w = clamp(cols, 1, Math.max(1, g.cols - pl.c));
  let h = axis === "x" ? cur.h : clamp(rows, 1, Math.max(1, g.rows - pl.r));
  if (widget) w = Math.max(w, Math.min(2, g.cols - pl.c));
  // Large folders span at least 2 cells total (allowing 2×1, 1×2, 2×2, 3×2, 2×3, 3×3, 3×4)
  if (large && w * h < 2) {
    const keepStrip = hold && hold.w * hold.h === 2 && Math.abs(dw - dh) * Math.min(g.cellW, g.cellH) <= 6;
    if ((keepStrip ? hold.w === 2 : dw >= dh) && g.cols - pl.c >= 2) w = 2;
    else if (g.rows - pl.r >= 2) h = 2;
    else if (g.cols - pl.c >= 2) w = 2;
  }
  if (w === cur.w && h === cur.h) return cur;
  return resizePlacement(l, grids, id, w, h, cells) ? { w, h } : null;
}

/** Fold a fence to its title bar or open it again (its cells stay reserved). */
export function setCollapsed(l0: Layout, id: string, collapsed: boolean): Layout {
  const f = l0.folders[id];
  if (!f || !!f.collapsed === collapsed) return l0;
  const next = { ...f };
  if (collapsed) next.collapsed = true;
  else delete next.collapsed;
  return { ...l0, folders: { ...l0.folders, [id]: next } };
}
