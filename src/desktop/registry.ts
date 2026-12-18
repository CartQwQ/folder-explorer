// Live DOM handles shared between components and the drag controller (not React state).

import { motionValue, type MotionValue } from "motion/react";

/** Icon tiles currently on screen, keyed by item id. */
export const iconEls = new Map<string, HTMLElement>();

/** Geometry of the grid inside the open folder panel. */
export const panelGrid: {
  el: HTMLElement | null; // scroll container
  panelEl: HTMLElement | null; // whole panel card
  cols: number;
  cellW: number;
  cellH: number;
  iconSize: number;
  padX: number;
  padY: number;
  /** the group whose children the grid shows (a tabs group's open tab may be a child group) */
  folderId: string | null;
  /** the ids the grid shows when they are not exactly `folderId`'s children (a tabs group's "Genel" tab) */
  items: string[] | null;
  /** tab headers of a tabs group: drop targets (into that tab's group) */
  tabs: Map<string, { el: HTMLElement; folderId: string }>;
  /** the tabs group the headers belong to */
  tabsOwner: string | null;
  /** every entry the grid shows, in order (children, a frequent group's picks, live entries): arrow keys */
  shown: string[];
  /** 筛选结果按匹配度排序，不能用当前格子推算原始插入位置。 */
  filtered: boolean;
} = {
  el: null,
  panelEl: null,
  cols: 1,
  cellW: 1,
  cellH: 1,
  iconSize: 1,
  padX: 0,
  padY: 0,
  folderId: null,
  items: null,
  tabs: new Map(),
  tabsOwner: null,
  shown: [],
  filtered: false,
};

/** Scrolling body of each fence on screen, keyed by its group id. */
export const fenceBodies = new Map<string, HTMLElement>();

/** 窗口坐标。图标记录中心和提起后的尺寸，整张卡片记录左上角。 */
export const flyFrom = new Map<string, { x: number; y: number; size?: number; at: number }>();

export function takeFlyFrom(id: string) {
  const f = flyFrom.get(id);
  if (!f) return null;
  flyFrom.delete(id);
  return Date.now() - f.at < 1500 ? f : null;
}

/** Window rect of an item's icon image (falls back to the whole tile). */
export function rectOf(id: string) {
  const el = iconEls.get(id);
  if (!el || !el.isConnected) return null;
  const icon = el.querySelector(".tile-icon") as HTMLElement | null;
  return (icon ?? el).getBoundingClientRect();
}

/** Exact window-space geometry of one preview icon inside a desktop large folder. */
export type LargeSlotRect = {
  cx: number;
  cy: number;
  size: number;
};

/** Snapshot captured right before opening a large folder for ColorOS shared-element morphing. */
export type LargeFolderSnapshot = {
  folderId: string;
  card: {
    left: number;
    top: number;
    width: number;
    height: number;
    radius: number;
    bg: string;
    border: string;
    shadow: string;
    backdrop: string;
  };
  cols: number;
  slots: Record<string, LargeSlotRect>;
  pageStart: number;
  /** 按预览中的实际排列顺序记录，放大的首图标中心可能比右侧图标更低。 */
  orderedSlots: LargeSlotRect[];
  overflow: LargeSlotRect | null;
};

/** Live icon-slot elements inside each desktop LargeFolder: folderId -> (slotKey -> element). */
const largeSlotEls = new Map<string, Map<string, HTMLElement>>();
const lastLargeSnapshots = new Map<string, LargeFolderSnapshot>();

export const LARGE_OVERFLOW_KEY = "__more__";

export function registerLargeSlot(folderId: string, key: string, el: HTMLElement | null) {
  let map = largeSlotEls.get(folderId);
  if (el) {
    if (!map) {
      map = new Map();
      largeSlotEls.set(folderId, map);
    }
    map.set(key, el);
  } else if (map) {
    if (map.get(key)) map.delete(key);
    if (map.size === 0) largeSlotEls.delete(folderId);
  }
}

export function largeSlotElOf(folderId: string, key: string): HTMLElement | null {
  return largeSlotEls.get(folderId)?.get(key) ?? null;
}

export function getLastLargeSnapshot(folderId: string): LargeFolderSnapshot | null {
  return lastLargeSnapshots.get(folderId) ?? null;
}

/** Measures a large folder's exact glass card & per-icon preview slots in window coordinates. */
export function captureLargeSnapshot(folderId: string): LargeFolderSnapshot | null {
  const cardEl = iconEls.get(folderId);
  if (!cardEl || !cardEl.isConnected) return null;
  const rawCr = cardEl.getBoundingClientRect();
  if (rawCr.width <= 0 || rawCr.height <= 0) return null;

  // Un-scale measurements if the enclosing DepthTrack (.page-track) is still mid-transition
  // (e.g. when interrupting folder A's close flight to immediately open folder B).
  let unscale = 1;
  let trackCx = 0;
  let trackCy = 0;
  const track = cardEl.closest(".page-track") as HTMLElement | null;
  if (track) {
    const tf = window.getComputedStyle(track).transform;
    const m = tf && tf.startsWith("matrix(") ? tf.slice(7, -1).split(",") : null;
    const sx = m ? Number.parseFloat(m[0]) : 1;
    if (Number.isFinite(sx) && sx > 0.5 && sx < 0.999) {
      unscale = 1 / sx;
      const tr = track.getBoundingClientRect();
      trackCx = tr.left + tr.width / 2;
      trackCy = tr.top + tr.height / 2;
    }
  }
  const fixRect = (r: DOMRect) => {
    if (unscale === 1) return { left: r.left, top: r.top, width: r.width, height: r.height };
    const cx = trackCx + (r.left + r.width / 2 - trackCx) * unscale;
    const cy = trackCy + (r.top + r.height / 2 - trackCy) * unscale;
    const width = r.width * unscale;
    const height = r.height * unscale;
    return { left: cx - width / 2, top: cy - height / 2, width, height };
  };

  const cr = fixRect(rawCr);
  const cs = window.getComputedStyle(cardEl);
  const radius = Number.parseFloat(cs.borderTopLeftRadius || "24");
  const bg = cs.backgroundColor || "rgba(255, 255, 255, 0.22)";
  const border = cs.borderTopColor || "rgba(255, 255, 255, 0.24)";
  const shadow = cs.boxShadow && cs.boxShadow !== "none" ? cs.boxShadow : "0px 0px 0px rgba(0, 0, 0, 0)";
  const backdrop = cs.backdropFilter && cs.backdropFilter !== "none" ? cs.backdropFilter : "";
  const cols = Math.max(1, Number.parseInt(cardEl.dataset.cols ?? "", 10) || 3);
  const slots: Record<string, LargeSlotRect> = {};
  const orderedSlots: LargeSlotRect[] = [];
  let overflow: LargeSlotRect | null = null;
  const map = largeSlotEls.get(folderId);
  if (map) {
    const entries = [...map].filter(([, el]) => el.isConnected);
    entries.sort(([, a], [, b]) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    for (const [key, el] of entries) {
      const rawR = el.getBoundingClientRect();
      if (rawR.width <= 0 || rawR.height <= 0) continue;
      const r = fixRect(rawR);
      const rec: LargeSlotRect = {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        size: (r.width + r.height) / 2,
      };
      if (key === LARGE_OVERFLOW_KEY) overflow = rec;
      else {
        slots[key] = rec;
        orderedSlots.push(rec);
      }
    }
  }
  const snap: LargeFolderSnapshot = {
    folderId,
    card: { left: cr.left, top: cr.top, width: cr.width, height: cr.height, radius, bg, border, shadow, backdrop },
    cols,
    pageStart: Number(cardEl.dataset.pageStart) || 0,
    slots,
    orderedSlots,
    overflow,
  };
  lastLargeSnapshots.set(folderId, snap);
  return snap;
}

const pagePositions = new Map<string, MotionValue<number>>();

/**
 * A monitor's page position, fractional while a page transition runs: the page track
 * (MonitorSurface) and the wallpaper parallax both follow it, so they always move together.
 */
export function pagePos(monitorId: string): MotionValue<number> {
  let v = pagePositions.get(monitorId);
  if (!v) {
    v = motionValue(0);
    pagePositions.set(monitorId, v);
  }
  return v;
}
