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
};

/** Scrolling body of each fence on screen, keyed by its group id. */
export const fenceBodies = new Map<string, HTMLElement>();

/**
 * Window-space points icons should fly in from on their next mount/move
 * (e.g. where the user dropped them).
 */
export const flyFrom = new Map<string, { x: number; y: number; at: number }>();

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
  card: { left: number; top: number; width: number; height: number; radius: number };
  slots: Record<string, LargeSlotRect>;
  /** Slots ordered top-to-bottom, left-to-right matching large folder grid order for post-reorder close landing. */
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

export function getLastLargeSnapshot(folderId: string): LargeFolderSnapshot | null {
  return lastLargeSnapshots.get(folderId) ?? null;
}

/** Measures a large folder's exact glass card & per-icon preview slots in window coordinates. */
export function captureLargeSnapshot(folderId: string): LargeFolderSnapshot | null {
  const cardEl = iconEls.get(folderId);
  if (!cardEl || !cardEl.isConnected) return null;
  const cr = cardEl.getBoundingClientRect();
  if (cr.width <= 0 || cr.height <= 0) return null;
  const cs = window.getComputedStyle(cardEl);
  const radius = Number.parseFloat(cs.borderTopLeftRadius) || 24;
  const slots: Record<string, LargeSlotRect> = {};
  const orderedSlots: LargeSlotRect[] = [];
  let overflow: LargeSlotRect | null = null;
  const map = largeSlotEls.get(folderId);
  if (map) {
    for (const [key, el] of map) {
      if (!el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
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
  orderedSlots.sort((a, b) => (Math.abs(a.cy - b.cy) > 10 ? a.cy - b.cy : a.cx - b.cx));
  const snap: LargeFolderSnapshot = {
    folderId,
    card: { left: cr.left, top: cr.top, width: cr.width, height: cr.height, radius },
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
