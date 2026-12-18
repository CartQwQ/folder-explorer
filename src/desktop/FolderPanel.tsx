import { Archive, ChevronLeft, ChevronRight, FolderOpen, Hourglass, Lock, Plus, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { t } from "../i18n";
import { primaryGrid, ICON_TOP, type GridInfo } from "../layout/grid";
import { largeCardRadius } from "../layout/blocks";
import { createFolderAt, holdsChildren, renameFolder } from "../layout/model";
import { visibleRows } from "./tools";
import { activeTabOf, DEFAULT_TEMP_DAYS, setActiveTab, staleItems, tabsOf, type Tab } from "../layout/smart";
import { groupBoxStyle, spring } from "../settings";
import { closePanel, cycleSiblingFolder, finishClosePanel, openFolder, openId, panelGoTo, siblingFoldersOf } from "./actions";
import { closeWaveLevel, coloros, colorosStyleProfile, folderQuadrant } from "./colorosMotion";
import { useDrag } from "./dnd";
import { DropSlot } from "./DragLayer";
import { FolderName } from "./FolderName";
import { openStyleOf, panelMotion } from "./fx";
import { EntryTile, entryId, useFrequentIds, useLiveKeys, type Entry } from "./GroupContent";
import { archiveStale, bubbleCols, FAN_MAX } from "./kinds";
import { useLive, useLiveFailed, useLiveItems } from "./live";
import { requestUnlock, useContentHidden } from "./locks";
import { panelGrid, rectOf, type LargeSlotRect } from "./registry";
import { StackFan } from "./StackView";
import { commit, displayName, replaceLayout, toast, undoEntry, useDesk, useReducedMotion, type PanelState } from "./store";
import { Positioned, Tile, useFolderLook, useGroupBox } from "./Tile";
import { Icon } from "../ui/Icons";
import { useLiquidGlass } from "../ui/LiquidGlass";
import { ChoiceTrack } from "../ui/ChoiceTrack";

/**
 * Single-source-of-truth panel host keyed by monotonic `panel.session`:
 * - Interrupting the SAME folder flips `panel.closing` back to `false` on the same mounted instance
 *   so springs reverse smoothly while preserving current velocity.
 * - Switching to a DIFFERENT folder increments `panel.session`, synchronously unmounting the old
 *   instance in 0ms with zero AnimatePresence exit lock, zero ghosting, and zero stale-key freeze.
 */
export function FolderPanel() {
  const panel = useDesk((s) => s.panel);
  return panel ? <PanelInner key={panel.session} panel={panel} /> : null;
}

const NO_IDS: string[] = [];
type Matcher = typeof import("../search/match");
let loadedMatcher: Matcher | undefined;
const PAD_X = 18;
const PAD_Y = 16;
const TABS_H = 40;
const NOTE_H = 36;

/** What the open group shows: its children, a tab's, a frequent group's picks or a live folder's entries. */
type Content = {
  entries: Entry[];
  /** the group a drop in the grid goes into (a tabs group's open tab may be a child group) */
  gridFolder: string;
  /** the shown ids when they are not exactly gridFolder's children ("Genel" tab) */
  items: string[] | null;
  tabs: Tab[] | null;
  activeTab: string | null;
  readOnly: boolean;
  /** a locked child group's tab: its content stays hidden until verified */
  hidden: string | null;
  stale: number;
  tempDays: number;
  liveSource: string | null;
  empty: string;
};

function usePanelContent(folderId: string): Content {
  const layout = useDesk((s) => s.layout);
  const folder = layout.folders[folderId];
  const tabsMode = !!folder && folder.display === "tabs" && holdsChildren(folder);
  const tabs = tabsMode ? tabsOf(layout, folderId) : null;
  const activeTab = tabsMode ? activeTabOf(layout, folderId) : null;
  const tab = tabs?.find((x) => x.id === activeTab) ?? null;
  const viewId = tab?.folderId ?? folderId;
  const view = layout.folders[viewId];
  const liveSource = view?.kind === "live" ? view.source ?? null : null;
  const liveItems = useLiveItems(liveSource);
  const liveFailed = useLiveFailed(liveSource);
  const freq = useFrequentIds(view);
  const lockedTab = useContentHidden(viewId) && viewId !== folderId;

  const base = {
    gridFolder: viewId,
    items: tab && !tab.folderId ? tab.items : null,
    tabs,
    activeTab,
    hidden: lockedTab ? viewId : null,
    stale: view?.kind === "temp" ? staleItems(view).length : 0,
    tempDays: view?.tempDays ?? DEFAULT_TEMP_DAYS,
    liveSource: null,
    readOnly: false,
    empty: tabsMode ? t.grp.tabEmpty : t.emptyFolder,
  };
  if (!view || lockedTab) return { ...base, entries: [] };
  if (view.kind === "frequent") {
    return { ...base, readOnly: true, entries: freq.map((id) => ({ kind: "ref", id })), empty: t.grp.frequentEmpty };
  }
  if (view.kind === "live") {
    return {
      ...base,
      readOnly: true,
      entries: (liveItems ?? []).map((item) => ({ kind: "live", item })),
      liveSource,
      empty: !liveSource ? t.grp.liveNoSource : liveFailed ? t.grp.liveMissing : liveItems ? t.grp.liveEmpty : t.loading,
    };
  }
  const ids = tab ? tab.items : view.children;
  return { ...base, entries: ids.map((id) => ({ kind: "child", id })) };
}

function PanelInner({ panel }: { panel: PanelState }) {
  const rootId = panel.stack[0];
  const grids = useDesk((s) => s.grids);
  const rootDisplay = useDesk((s) => s.layout.folders[rootId]?.display);
  const folderId = panel.stack[panel.stack.length - 1];
  const content = usePanelContent(folderId);
  useLiveKeys(content.entries.some((e) => e.kind === "live"));

  const g = grids[panel.monitorId] ?? primaryGrid(grids);
  // a stack opens as a fan from its tile (a grid bubble when it holds more), a panel without one
  const stackMode = rootDisplay === "stack" && panel.stack.length === 1;
  const tileRect = stackMode ? rectOf(panel.stack[0]) : null;
  if (stackMode && tileRect && !content.hidden && content.entries.length > 0 && content.entries.length <= FAN_MAX) {
    return <StackFan panel={panel} entries={content.entries} rect={tileRect} g={g} />;
  }
  return (
    <PanelCard
      panel={panel}
      rootId={rootId}
      closing={panel.closing}
      folderId={folderId}
      content={content}
      g={g}
      bubble={stackMode && !!tileRect}
    />
  );
}

function PanelCard({
  panel,
  rootId,
  closing,
  folderId,
  content,
  g,
  bubble,
}: {
  panel: PanelState;
  rootId: string;
  closing: boolean;
  folderId: string;
  content: Content;
  g: GridInfo;
  /** a stack too big for a fan: a grid bubble anchored to its tile */
  bubble: boolean;
}) {
  const settings = useDesk((s) => s.settings);
  // the dragged ids and a reorder slot in this grid only: other target changes don't re-render the panel
  const dragIds = useDrag((d) => d.drag?.ids) ?? NO_IDS;
  const reorderAt = useDrag((d) => {
    const t = d.drag?.target;
    return t?.kind === "reorder" && t.folderId === content.gridFolder ? t.index : -1;
  });
  const liveQuiet = useDesk((s) => s.quiet.game || s.quiet.battery);
  const rootFolder = useDesk((s) => s.layout.folders[rootId]);
  const siblingCount = useDesk((s) => (panel.stack.length === 1 && !panel.from && s.layout.folders[rootId] ? siblingFoldersOf(rootId).length : 0));
  const ownOpenStyle = rootFolder?.look?.openStyle;
  const fromLarge = rootFolder?.display === "large" && !panel.from;
  const snap = fromLarge ? panel.largeSnapshot ?? null : null;
  // Lock quiet/openStyle/colorosMorph for the lifetime of this panel session so a transient
  // fullscreen overlay (e.g. screenshot tool) triggering `quiet-changed` never unmounts/remounts
  // `.panel-morph-bg` or replays the open animation mid-session.
  // All 5 open styles (`zoom`, `spring`, `blur`, `flip`, `fade`) and all 6 theme presets stay unified
  // on the ColorOS shared-element fluid engine whenever opening a large folder.
  const lockedRef = useRef<{ quiet: boolean; openStyle: ReturnType<typeof openStyleOf>; colorosMorph: boolean } | null>(null);
  if (!lockedRef.current) {
    const initialOpenStyle = openStyleOf(settings, { openStyle: ownOpenStyle }, liveQuiet);
    lockedRef.current = {
      quiet: liveQuiet,
      openStyle: initialOpenStyle,
      colorosMorph: !!snap && !bubble,
    };
  }
  const quiet = lockedRef.current.quiet;
  const openStyle = lockedRef.current.openStyle;
  const colorosMorph = lockedRef.current.colorosMorph;
  const styleProfile = colorosStyleProfile(openStyle, settings);
  const reduced = useReducedMotion();

  // Live in-panel quick filter (type directly while open, or click search button)
  const [filterText, setFilterText] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const filterInputRef = useRef<HTMLInputElement>(null);
  const [filterFocused, setFilterFocused] = useState(false);
  const [cursor, setCursor] = useState(0);
  // 搜索窗口仍直接加载匹配器；常驻桌面等用户打开筛选栏再解析拼音词典。
  const [matcher, setMatcher] = useState(loadedMatcher);
  useEffect(() => {
    if (!filterOpen || matcher) return;
    let active = true;
    import("../search/match").then((module) => {
      loadedMatcher = module;
      if (active) setMatcher(module);
    }).catch(() => {
      if (active) {
        dismissFilter();
        toast(t.operationFailed);
      }
    });
    return () => { active = false; };
  }, [filterOpen, matcher]);
  const normFilter = matcher?.fold(filterText.trim()) ?? "";

  function dismissFilter() {
    setFilterText("");
    setFilterOpen(false);
    setFilterFocused(false);
    setCursor(0);
  }

  // 关闭动画期间保留筛选结果，避免其它图标瞬间闪回。
  useLayoutEffect(() => {
    if (!closing) dismissFilter();
  }, [folderId, content.activeTab, closing, content.hidden]);

  useLayoutEffect(() => {
    const input = filterInputRef.current;
    if (filterOpen && input) {
      input.focus();
      setFilterFocused(document.activeElement === input);
    }
  }, [filterOpen]);

  // Guaranteed close completion: finish immediately on reducedMotion, otherwise hard ceiling fallback
  // alongside the morph surface / card onAnimationComplete callback.
  useEffect(() => {
    if (!closing) return;
    if (reduced) {
      finishClosePanel(panel.session);
      return;
    }
    const maxMs = Math.round(520 / Math.max(0.25, settings.animation.speed));
    const timer = window.setTimeout(() => finishClosePanel(panel.session), maxMs);
    return () => window.clearTimeout(timer);
  }, [closing, reduced, settings.animation.speed, panel.session]);

  // Only run the shared-element open flight on the panel's initial mount; subsequent item remounts
  // (e.g. dropping an icon after in-panel drag reorder) defer to <Positioned>'s takeFlyFrom flight!
  const initialMountRef = useRef(true);
  useEffect(() => {
    initialMountRef.current = false;
  }, []);

  // Enable scroll clipping only once the open flight settles, so flying icons are never clipped mid-flight.
  const scrollTopRef = useRef(0);
  const [firstRow,setFirstRow]=useState(0);
  const [scrollReady, setScrollReady] = useState(reduced);
  useEffect(() => {
    if (closing || reduced) {
      setScrollReady(reduced);
      return;
    }
    const ms = Math.round(320 / Math.max(0.25, settings.animation.speed));
    const timer = window.setTimeout(() => setScrollReady(true), ms);
    return () => window.clearTimeout(timer);
  }, [closing, reduced, settings.animation.speed]);

  // the top-level folder decides how the panel opens; the current one how see-through it is
  const rootLook = useFolderLook(panel.stack[0]);
  const look = useFolderLook(folderId);
  const box = useGroupBox(folderId);
  const style = bubble ? "android" : rootLook.panelStyle;
  const centered = style !== "android";
  const liquid = style === "liquid";
  const pOpacity = look.panelOpacity;
  const pEdge = Math.min(1, pOpacity / 0.2);

  const matches = useMemo(() => normFilter && matcher
    ? matcher.best(content.entries, normFilter, (e) => e.kind === "live" ? e.item.name : displayName(e.id))
    : content.entries, [content.entries, normFilter, matcher]);
  const shown = useMemo(() => {
    if (!dragIds.length) return matches;
    const hidden = new Set(dragIds);
    return matches.filter((e) => e.kind !== "child" || !hidden.has(e.id));
  }, [matches, dragIds]);
  const resultIndex = Math.min(cursor, shown.length - 1);
  const active = normFilter && filterFocused ? resultIndex : -1;
  const gridContent = { ...content, entries: matches, filtered: !!normFilter };
  const gap = content.readOnly || !!normFilter ? -1 : reorderAt;
  const slots = shown.length + (gap >= 0 ? 1 : 0);
  const stable = Math.max(content.entries.length, slots, 1);

  useLayoutEffect(() => {
    if (closing || dragIds.length) return;
    const { selection } = useDesk.getState();
    const { sel } = useLive.getState();
    if (!selection.size && !sel) return;
    const visible = new Set(matches.map(entryId));
    const kept = [...selection].filter((id) => visible.has(id));
    if (kept.length !== selection.size) useDesk.setState({ selection: new Set(kept) });
    if (sel && !visible.has(sel)) useLive.setState({ sel: null });
  }, [closing, dragIds, matches]);

  useEffect(() => {
    if (closing || content.hidden || dragIds.length) return;
    const onKey = (e: KeyboardEvent) => {
      const st = useDesk.getState();
      if (st.dialog || st.rename || panel.editTitle || e.isComposing || e.keyCode === 229 || e.defaultPrevented) return;
      const input = filterInputRef.current;
      const inFilter = !!input && e.target === input;
      if (!inFilter && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFilterOpen(true);
        input?.focus();
        input?.select();
        return;
      }
      if (e.key === "Escape" && filterOpen) {
        e.preventDefault();
        dismissFilter();
        return;
      }
      if (inFilter) {
        if (!normFilter || !shown.length || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          setFilterFocused(true);
          setCursor((resultIndex + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (e.repeat) return;
          const id = entryId(shown[resultIndex]);
          if (st.layout.folders[id]) openFolder(id);
          else {
            openId(id);
            closePanel();
          }
        }
        return;
      }
      if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !filterOpen && !e.shiftKey &&
            !st.selection.size && !useLive.getState().sel && siblingCount > 1) {
          e.preventDefault();
          cycleSiblingFolder(e.key === "ArrowRight" ? 1 : -1);
          return;
        }
        if (e.key.length === 1 && e.key !== " ") {
          e.preventDefault();
          setFilterOpen(true);
          setCursor(0);
          setFilterText((prev) => prev + e.key);
          input?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closing, content.hidden, dragIds, panel.editTitle, siblingCount, filterOpen, normFilter, shown, resultIndex]);

  const cellW = g.cellW + 6;
  const cellH = g.cellH + 4;
  // 桌面预览只决定飞行动画起点。展开后按用户列数排列，仅在屏幕装不下时收窄。
  const fit = Math.max(1, Math.floor((g.workWidth - 24 - PAD_X * 2) / cellW));
  const cols = Math.min(fit, bubble ? bubbleCols(stable) : settings.folders.panelColumns);
  const minLargeRows = colorosMorph ? 2 : 1;
  const rows = Math.max(minLargeRows, Math.ceil(stable / cols));
  const titleH = style === "android" ? (filterOpen ? 82 : 46) : 0;
  const tabsH = content.tabs ? TABS_H : 0;
  const noteH = content.stale > 0 || content.liveSource ? NOTE_H : 0;
  const headerH = titleH + tabsH + noteH;
  const contentH = (normFilter ? Math.max(1, Math.ceil(slots / cols)) : rows) * cellH + PAD_Y * 2;
  const maxH = g.workHeight * (centered ? 0.6 : 0.55);
  const cardW = Math.max(cols * cellW + PAD_X * 2, tabsH || noteH ? 360 : 0);
  const cardH = Math.min(rows * cellH + PAD_Y * 2, maxH) + headerH;
  const padX = (cardW - cols * cellW) / 2;
  const scrollable = contentH > maxH + 1;
  const [startIndex,endIndex]=visibleRows(shown.length,cols,cellH,cardH-headerH,firstRow*cellH);

  useLayoutEffect(() => {
    const el = panelGrid.el;
    if (!el || closing || !scrollReady) return;
    if (active < 0) {
      if (filterFocused) el.scrollTop = 0;
      return;
    }
    const y = Math.floor(active / cols) * cellH;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + cellH + PAD_Y * 2 > el.scrollTop + el.clientHeight) {
      el.scrollTop = y + cellH + PAD_Y * 2 - el.clientHeight;
    }
  }, [active, cols, cellH, closing, filterFocused, scrollReady, normFilter]);

  // ------------------------------------------------ placement (window coords)
  const monLeft = g.left + g.workLeft;
  const monTop = g.top + g.workTop;
  let left: number;
  let top: number;
  const o = panel.origin;
  // a group opened from a fence grows out of its own tile in the fence, not the fence's title
  const tile = snap ? null : rectOf(panel.from ?? panel.stack[0]);
  if (bubble && tile) {
    left = tile.left + tile.width / 2 - cardW / 2;
    top = tile.top - cardH - 12;
    // below the tile: under its label
    if (top < monTop + 12) top = tile.bottom + Math.max(12, g.cellH - g.iconSize);
  } else if (style === "android" && o) {
    left = o.x + o.w / 2 - cardW / 2;
    top = o.y + o.h + 10;
    if (top + cardH > monTop + g.workHeight - 12) top = o.y - cardH - 10;
  } else {
    left = monLeft + (g.workWidth - cardW) / 2;
    top = monTop + (g.workHeight - cardH) / 2 + (centered ? 24 : 0);
  }
  left = Math.max(monLeft + 12, Math.min(left, monLeft + g.workWidth - cardW - 12));
  const topMargin = centered ? (filterOpen && panel.stack.length > 1 ? 126 : 96) : 12;
  top = Math.max(monTop + topMargin, Math.min(top, monTop + g.workHeight - cardH - 12));

  const cardRadius = liquid ? Math.min(46, cardH / 3) : centered ? 38 : 26;
  const lens = useLiquidGlass(liquid, cardW, cardH, cardRadius, settings.transparency.panelBlur, pOpacity, reduced, liveQuiet);
  const tileRect = snap
    ? { left: snap.card.left, top: snap.card.top, width: snap.card.width, height: snap.card.height }
    : tile ?? (o ? { left: o.x, top: o.y, width: o.w, height: o.h } : null);
  const from = tileRect
    ? {
        scale: tileRect.width / cardW,
        x: tileRect.left + tileRect.width / 2 - (left + cardW / 2),
        y: tileRect.top + tileRect.height / 2 - (top + cardH / 2),
        radius: fromLarge
          ? largeCardRadius(tileRect.width, tileRect.height, rootLook.radius) / Math.max(0.05, tileRect.width / cardW)
          : rootLook.radius * cardW,
      }
    : null;
  // open style (zoom / spring / flip / blur / fade; the group's own first): closing mirrors it
  const open = panelMotion(openStyle, settings, from, cardRadius);

  // Resolve theme CSS RGB variables to literal rgba() strings so Motion smoothly interpolates
  // backgroundColor & borderColor between the desktop large card and the open panel with zero flash.
  const rootCs = typeof window !== "undefined" ? window.getComputedStyle(document.documentElement) : null;
  const glassRgb = rootCs?.getPropertyValue("--glass-rgb").trim() || "24, 24, 28";
  const fgRgb = rootCs?.getPropertyValue("--panel-fg-rgb").trim() || "255, 255, 255";
  const panelBg = `rgba(${glassRgb}, ${pOpacity})`;
  const panelBorder = `rgba(${fgRgb}, ${+(0.16 * pEdge).toFixed(3)})`;

  // ColorOS independent glass surface morph geometry (pure GPU numeric & single-RGBA springs only;
  // ColorOS independent glass surface morph geometry unified with the active openStyle effect
  // (`zoom` / `spring` / `blur` / `flip` / `fade`) and theme groupBox (gradient / neon glow / border).
  const morphBg = colorosMorph && snap
    ? (() => {
        const c = snap.card;
        const sx = Math.max(0.05, c.width / cardW);
        const sy = Math.max(0.05, c.height / cardH);
        const dx = c.left + c.width / 2 - (left + cardW / 2);
        const dy = c.top + c.height / 2 - (top + cardH / 2);
        // 底板横纵缩放不同，按轴反算，确保交回桌面时两轴都是原卡片的圆角。
        const startRadius = `${c.radius / sx}px / ${c.radius / sy}px`;
        return {
          backdrop: c.backdrop || undefined,
          hidden: {
            x: dx,
            y: dy,
            scaleX: sx,
            scaleY: sy,
            borderRadius: startRadius,
            backgroundColor: c.bg,
            ...(box.border ? null : { borderColor: c.border }),
            ...styleProfile.bgHiddenExtra,
          },
          shown: {
            x: 0,
            y: 0,
            scaleX: 1,
            scaleY: 1,
            borderRadius: `${cardRadius}px / ${cardRadius}px`,
            backgroundColor: panelBg,
            ...(box.border ? null : { borderColor: panelBorder }),
            ...styleProfile.bgShownExtra,
          },
          exit: {
            x: dx,
            y: dy,
            scaleX: sx,
            scaleY: sy,
            borderRadius: startRadius,
            backgroundColor: c.bg,
            ...(box.border ? null : { borderColor: c.border }),
            ...styleProfile.bgHiddenExtra,
          },
          open: styleProfile.openFlight,
          close: styleProfile.closeSurface,
        };
      })()
    : null;

  // ColorOS closing quadrant wave (per-icon bounce 0.16 → 0.10 based on folder screen third)
  const flyPerIcon = colorosMorph && !reduced && panel.stack.length === 1 && !content.tabs && !content.hidden;
  const quad = snap
    ? folderQuadrant(
        snap.card.left + snap.card.width / 2,
        snap.card.top + snap.card.height / 2,
        monLeft,
        monTop,
        g.workWidth,
        g.workHeight,
      )
    : { nx: 2 as const, ny: 2 as const };
  const maxRowIdx = Math.max(0, rows - 1);
  const maxColIdx = Math.max(0, cols - 1);
  const maxWaveLevel = Math.max(1, maxRowIdx + maxColIdx);
  const overflowAnchor: LargeSlotRect | null = snap
    ? snap.overflow ?? {
        cx: snap.card.left + snap.card.width / 2,
        cy: snap.card.top + snap.card.height / 2,
        size: Math.min(snap.card.width, snap.card.height) * 0.28,
      }
    : null;

  const glassStyle = {
    backgroundColor: `rgba(var(--glass-rgb), ${pOpacity})`,
    ...(box.border ? null : { borderColor: `rgba(var(--panel-fg-rgb), ${0.16 * pEdge})` }),
    boxShadow: pOpacity > 0.005 ? undefined : "none",
    backdropFilter: lens.backdrop ?? (pOpacity > 0.005 ? undefined : "none"),
    ...groupBoxStyle(box, pOpacity > 0.005 ? "var(--shadow-lg)" : undefined),
  };

  const searchButton = !content.hidden && (
    <button
      type="button"
      className={`panel-nav-btn${filterOpen ? " active" : ""}`}
      title={`${t.cm.panelFilterPlaceholder} (Ctrl+F)`}
      aria-expanded={filterOpen}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => filterOpen ? dismissFilter() : setFilterOpen(true)}
    >
      <Search size={14} />
    </button>
  );
  const searchBar = filterOpen && !content.hidden && (
    <div
      className="panel-filter-wrap"
      style={centered ? { left, width: cardW, top: top - 36 } : { left: 0, right: 0, top: 46 }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="panel-filter-pill">
        <Search size={13} className="panel-filter-icon" />
        <input
          ref={filterInputRef}
          className="panel-filter-input"
          value={filterText}
          aria-label={t.cm.panelFilterPlaceholder}
          placeholder={t.cm.panelFilterPlaceholder}
          spellCheck={false}
          onFocus={() => setFilterFocused(true)}
          onBlur={() => setFilterFocused(false)}
          onChange={(e) => {
            setCursor(0);
            setFilterText(e.target.value);
          }}
        />
        {normFilter && (
          <span className="panel-filter-count" aria-live="polite">
            {active >= 0 ? `${active + 1} / ` : ""}{shown.length}
          </span>
        )}
        {filterText && (
          <button
            type="button"
            className="panel-filter-clear"
            aria-label={t.cm.panelFilterClear}
            onClick={() => {
              setFilterText("");
              setCursor(0);
              filterInputRef.current?.focus();
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="panel-overlay"
      data-style={style}
      data-closing={closing || undefined}
      data-reduced={reduced || undefined}
      style={{ zIndex: 30, pointerEvents: closing ? "none" : undefined }}
    >
      <motion.div
        className="panel-overlay panel-scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: closing ? 0 : 1 }}
        transition={coloros.scrimBlur(settings)}
        style={{
          background: centered ? "rgba(28, 38, 52, 0.24)" : "rgba(0, 0, 0, 0.12)",
          backdropFilter: style === "ios" && !quiet ? "blur(14px) saturate(1.28)" : undefined,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.button === 0) closePanel();
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
      />

      {centered && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={closing ? { opacity: 0, y: 4 } : { opacity: 1, y: 0 }}
          transition={closing ? coloros.headerClose(settings) : coloros.headerOpen(settings)}
        >
          {panel.stack.length > 1 && (
            <Crumbs stack={panel.stack} style={{ left: left - 80, width: cardW + 160, top: top - (filterOpen ? 116 : 96) }} />
          )}
          <div className="panel-title" style={{ left, width: cardW, top: top - (filterOpen ? 82 : 56) }}>
            <div className="panel-title-left" inert={panel.editTitle}>
              {siblingCount > 1 && panel.stack.length === 1 && (
                <button
                  type="button"
                  className="panel-nav-btn"
                  title={t.cm.panelPrevGroup}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleSiblingFolder(-1);
                  }}
                >
                  <ChevronLeft size={15} />
                </button>
              )}
            </div>
            <div className="panel-title-center">
              <Title folderId={folderId} edit={panel.editTitle} />
            </div>
            <div className="panel-title-right" inert={panel.editTitle}>
              {searchButton}
              <EditButton folderId={folderId} />
              {siblingCount > 1 && panel.stack.length === 1 && (
                <button
                  type="button"
                  className="panel-nav-btn"
                  title={t.cm.panelNextGroup}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleSiblingFolder(1);
                  }}
                >
                  <ChevronRight size={15} />
                </button>
              )}
            </div>
          </div>
          {searchBar}
        </motion.div>
      )}

      {morphBg && (
        <motion.div
          className="panel-morph-bg"
          initial={morphBg.hidden}
          animate={closing ? morphBg.exit : morphBg.shown}
          transition={closing ? morphBg.close : morphBg.open}
          onAnimationComplete={() => {
            if (closing) finishClosePanel(panel.session);
          }}
          style={{
            left,
            top,
            width: cardW,
            height: cardH,
            transformPerspective: styleProfile.perspective,
            ...groupBoxStyle(box, pOpacity > 0.005 ? "var(--shadow-lg)" : undefined),
            ...(box.border ? null : { borderColor: undefined }),
            backdropFilter: lens.backdrop ?? morphBg.backdrop ?? (pOpacity > 0.005 ? undefined : "none"),
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            useDesk.setState({ selection: new Set() });
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {lens.skin}
        </motion.div>
      )}

      <motion.div
        className="panel-card"
        {...lens.track}
        data-coloros-morph={colorosMorph || undefined}
        data-exiting={closing || undefined}
        onPointerDown={(e) => {
          e.stopPropagation();
          useDesk.setState({ selection: new Set() });
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        initial={colorosMorph ? (styleProfile.perspective ? styleProfile.cardHiddenExtra : false) : open.hidden}
        animate={
          colorosMorph
            ? {
                left,
                top,
                width: cardW,
                height: cardH,
                ...(closing ? styleProfile.cardHiddenExtra : styleProfile.cardShownExtra),
              }
            : closing
              ? { ...open.exit, left, top, width: cardW, height: cardH }
              : { ...open.shown, left, top, width: cardW, height: cardH }
        }
        transition={
          colorosMorph
            ? closing
              ? styleProfile.closeSurface
              : styleProfile.openFlight
            : closing
              ? open.close
              : open.open
        }
        onAnimationComplete={() => {
          if (closing && !morphBg) finishClosePanel(panel.session);
        }}
        style={
          colorosMorph
            ? {
                left,
                top,
                width: cardW,
                height: cardH,
                borderRadius: cardRadius,
                transformPerspective: styleProfile.perspective,
              }
            : {
                ...open.style,
                left,
                top,
                width: cardW,
                height: cardH,
                ...glassStyle,
              }
        }
        ref={(el) => {
          if (el) panelGrid.panelEl = el;
          else if (panelGrid.panelEl && !panelGrid.panelEl.isConnected) panelGrid.panelEl = null;
        }}
      >
        {!morphBg && lens.skin}
        {style === "android" && (
          <motion.div
            className="panel-heading"
            style={{ height: titleH }}
            initial={colorosMorph ? { opacity: 0 } : false}
            animate={{ opacity: closing ? 0 : 1 }}
            transition={colorosMorph ? (closing ? coloros.headerClose(settings) : coloros.headerOpen(settings)) : undefined}
          >
            <div className="panel-inner-title">
              <Title folderId={folderId} edit={panel.editTitle} />
              <div className="panel-title-actions" inert={panel.editTitle}>
                {searchButton}
                <EditButton folderId={folderId} />
                {panel.stack.length > 1 && (
                  <Crumbs stack={panel.stack} style={{ position: "static", marginLeft: "auto" }} compact />
                )}
              </div>
            </div>
            {searchBar}
          </motion.div>
        )}
        {content.tabs && <TabBar ownerId={folderId} tabs={content.tabs} active={content.activeTab} />}
        {noteH > 0 &&
          (content.liveSource ? (
            <LiveNote source={content.liveSource} count={content.entries.length} />
          ) : (
            <TempNote folderId={content.gridFolder} stale={content.stale} days={content.tempDays} />
          ))}
        <AnimatePresence custom={panel.dir} mode="popLayout">
          <motion.div
            key={folderId}
            className="panel-grid-frame"
            custom={panel.dir}
            variants={{
              enter: (d: number) => (d === 0 ? { x: 0, opacity: 1 } : { x: d * cardW * 0.4, opacity: 0 }),
              center: { x: 0, opacity: 1 },
              exit: (d: number) => ({ x: -d * cardW * 0.4, opacity: 0 }),
            }}
            initial="enter"
            animate="center"
            exit="exit"
            transition={spring(settings, 0.4, 0.08)}
            style={{ position: "absolute", left: 0, right: 0, top: headerH, bottom: 0 }}
          >
            <div
              className="panel-scroll"
              style={{
                overflowY: scrollable && (!colorosMorph || (scrollReady && !closing)) ? "auto" : "visible",
                overflowX: colorosMorph && (!scrollable || !scrollReady || closing) ? "visible" : "hidden",
              }}
              onScroll={(e) => {
                scrollTopRef.current = e.currentTarget.scrollTop;
                setFirstRow(Math.floor(scrollTopRef.current/cellH));
              }}
              ref={(el) => {
                if (el) {
                  owner = folderId;
                  panelGrid.el = el;
                  syncGrid(gridContent, cols, cellW, cellH, g.iconSize, padX);
                }
              }}
            >
              <PanelGeometrySync folderId={folderId} content={gridContent} cols={cols} cellW={cellW} cellH={cellH} iconSize={g.iconSize} padX={padX} />
              {content.hidden ? (
                <LockedContent folderId={content.hidden} />
              ) : (
                <div style={{ position: "relative", height: contentH, minHeight: "100%" }}>
                  {gap >= 0 && (
                    <DropSlot
                      x={padX + (gap % cols) * cellW + (cellW - g.iconSize) / 2}
                      y={PAD_Y + Math.floor(gap / cols) * cellH + ICON_TOP}
                      size={g.iconSize}
                    />
                  )}
                  {shown.length === 0 && gap < 0 && (
                    <div className="panel-empty" style={{ whiteSpace: "pre-line" }}>
                      {normFilter ? t.cm.panelFilterEmpty : content.empty}
                    </div>
                  )}
                  {shown.slice(startIndex,endIndex).map((e, offset) => {
                    const i=startIndex+offset;
                    const slot = gap >= 0 && i >= gap ? i + 1 : i;
                    const col = slot % cols;
                    const row = Math.floor(slot / cols);
                    const x = padX + col * cellW;
                    const y = PAD_Y + row * cellH;
                    const id = entryId(e);
                    const tile =
                      e.kind === "child" ? (
                        <Tile id={id} cellW={cellW} cellH={cellH} size={g.iconSize} where="panel" />
                      ) : (
                        <EntryTile entry={e} cellW={cellW} cellH={cellH} size={g.iconSize} />
                      );
                    const tileNode = <div data-filter-active={i === active || undefined}>{tile}</div>;
                    if (!flyPerIcon || !snap) {
                      return (
                        <Positioned key={id} id={id} x={x} y={y}>
                          {tileNode}
                        </Positioned>
                      );
                    }
                    const scrollTop = closing ? scrollTopRef.current : 0;
                    const visibleH = cardH - headerH;
                    const scrolledOut = closing && (y - scrollTop < -cellH || y - scrollTop > visibleH + cellH * 0.5);
                    // On open: lift directly from the item's measured slot; on close: return to the item's
                    // post-edit grid slot index so reordered / added / removed items land with zero jump.
                    const directSlot = closing && !normFilter ? snap.orderedSlots[i - snap.pageStart] : snap.slots[id];
                    const anchor = directSlot ?? overflowAnchor!;
                    const targetCx = left + x + cellW / 2;
                    const targetCy = top + headerH + y - scrollTop + ICON_TOP + g.iconSize / 2;
                    const dx = anchor.cx - targetCx;
                    const dy = anchor.cy - targetCy;
                    const s0 = directSlot ? Math.max(0.2, directSlot.size / Math.max(1, g.iconSize)) : 0.22;
                    const waveLevel = closeWaveLevel(col, row, quad.nx, quad.ny, maxRowIdx, maxColIdx);
                    const openFlight = styleProfile.openFlight;
                    const closeFlight = styleProfile.closeIconWave(waveLevel, maxWaveLevel);
                    const blurStart = styleProfile.iconBlurPx > 0 ? `blur(${styleProfile.iconBlurPx}px)` : undefined;
                    const blurEnd = blurStart ? "blur(0px)" : undefined;
                    const openTransition = directSlot
                      ? openFlight
                      : {
                          ...openFlight,
                          opacity: coloros.alphaCritical(settings),
                        };
                    const closeTarget = scrolledOut
                      ? { x: 0, y: 0, scale: 0.75, opacity: 0, ...(blurStart ? { filter: blurStart } : null) }
                      : directSlot
                        ? { x: dx, y: dy, scale: s0, opacity: 1, ...(blurStart ? { filter: blurStart } : null) }
                        : { x: dx, y: dy, scale: 0.22, opacity: 0, ...(blurStart ? { filter: blurStart } : null) };
                    const closeTransition = scrolledOut
                      ? coloros.headerClose(settings)
                      : directSlot
                        ? closeFlight
                        : {
                            ...closeFlight,
                            opacity: coloros.headerClose(settings),
                          };
                    return (
                      <Positioned key={id} id={id} x={x} y={y}>
                        <motion.div
                          className="panel-fly-item"
                          style={{
                            width: cellW,
                            height: cellH,
                            transformOrigin: `${cellW / 2}px ${ICON_TOP + g.iconSize / 2}px`,
                          }}
                          initial={
                            initialMountRef.current
                              ? { x: dx, y: dy, scale: s0, opacity: directSlot ? 1 : 0, ...(blurStart ? { filter: blurStart } : null) }
                              : false
                          }
                          animate={
                            closing
                              ? closeTarget
                              : { x: 0, y: 0, scale: 1, opacity: 1, ...(blurEnd ? { filter: blurEnd } : null) }
                          }
                          transition={closing ? closeTransition : openTransition}
                        >
                          {tileNode}
                        </motion.div>
                      </Positioned>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/** The panel whose grid geometry dnd reads (an exiting panel must not overwrite it). */
let owner: string | null = null;

type GridContent = Content & { filtered: boolean };

function syncGrid(content: GridContent, cols: number, cellW: number, cellH: number, iconSize: number, padX: number) {
  panelGrid.cols = cols;
  panelGrid.cellW = cellW;
  panelGrid.cellH = cellH;
  panelGrid.iconSize = iconSize;
  panelGrid.padX = padX;
  panelGrid.padY = PAD_Y;
  panelGrid.folderId = content.gridFolder;
  panelGrid.items = content.items;
  panelGrid.tabsOwner = content.tabs ? owner : null;
  panelGrid.shown = content.entries.map(entryId);
  panelGrid.filtered = content.filtered;
}

/** Keeps the shared hit-test geometry in sync when the panel re-renders without remounting. */
function PanelGeometrySync({
  folderId,
  content,
  cols,
  cellW,
  cellH,
  iconSize,
  padX,
}: {
  folderId: string;
  content: GridContent;
  cols: number;
  cellW: number;
  cellH: number;
  iconSize: number;
  padX: number;
}) {
  useLayoutEffect(() => {
    if (owner === folderId) syncGrid(content, cols, cellW, cellH, iconSize, padX);
  });
  return null;
}

// ---------------------------------------------------------------- tabs, notes

function TabBar({ ownerId, tabs, active }: { ownerId: string; tabs: Tab[]; active: string | null }) {
  const folders = useDesk((s) => s.layout.folders);
  const target = useDrag((d) => d.drag?.target ?? null);
  const [editing, setEditing] = useState<string | null>(null);
  const select = (id: string) => replaceLayout(setActiveTab(useDesk.getState().layout, ownerId, id));
  const add = () => {
    const { layout, grids } = useDesk.getState();
    const f = layout.folders[ownerId];
    if (!f) return;
    const r = createFolderAt(layout, grids, { folderId: ownerId, index: f.children.length }, t.grp.newTab, null);
    commit(setActiveTab(r.layout, ownerId, r.folderId));
    setEditing(r.folderId);
  };
  return (
    <div className="group-tabs" style={{ height: TABS_H }} onPointerDown={(e) => e.stopPropagation()}>
      <ChoiceTrack value={active} />
      {tabs.map((tab) => {
        const fid = tab.folderId ?? ownerId;
        const drop = target?.kind === "into" && target.folderId === fid;
        return (
          <button
            key={tab.id}
            className="group-tab"
            data-active={tab.id === active}
            data-drop={drop}
            ref={(el) => {
              if (el) panelGrid.tabs.set(tab.id, { el, folderId: fid });
              else panelGrid.tabs.delete(tab.id);
            }}
            onClick={() => select(tab.id)}
            onDoubleClick={() => tab.folderId && setEditing(tab.folderId)}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (tab.folderId) useDesk.setState({ dialog: { kind: "customize", id: tab.folderId } });
            }}
          >
            {editing && editing === tab.folderId ? (
              <TabRename id={tab.folderId} onDone={() => setEditing(null)} />
            ) : tab.folderId ? (
              folders[tab.folderId]?.name ?? ""
            ) : (
              t.grp.tabGeneral
            )}
          </button>
        );
      })}
      <button className="group-tab-add" title={t.grp.newTab} aria-label={t.grp.newTab} onClick={add}>
        <Plus size={16} />
      </button>
    </div>
  );
}

function TabRename({ id, onDone }: { id: string; onDone: () => void }) {
  const name = useDesk((s) => s.layout.folders[id]?.name ?? "");
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    const v = ref.current?.value.trim() ?? "";
    if (save && v && v !== name) commit(renameFolder(useDesk.getState().layout, id, v));
    onDone();
  };
  return (
    <input
      ref={ref}
      defaultValue={name}
      spellCheck={false}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === "Enter") finish(true);
        else if (e.key === "Escape") finish(false);
      }}
      onBlur={() => finish(true)}
    />
  );
}

function TempNote({ folderId, stale, days }: { folderId: string; stale: number; days: number }) {
  const archive = () => {
    const { layout, grids, settings } = useDesk.getState();
    const r = archiveStale(layout, grids, folderId, t.grp.archiveName, settings.folders.defaultColor);
    if (!r.moved) return;
    const entry = commit(r.layout);
    toast(t.grp.archived(r.moved), { label: t.undo, run: () => undoEntry(entry) });
  };
  return (
    <div className="group-note" style={{ height: NOTE_H }} onPointerDown={(e) => e.stopPropagation()}>
      <Hourglass size={14} />
      <span>{t.grp.staleNotice(stale, days)}</span>
      <button onClick={archive}>
        <Archive size={13} />
        {t.grp.archiveAction}
      </button>
    </div>
  );
}

function LiveNote({ source, count }: { source: string; count: number }) {
  return (
    <div className="group-note" style={{ height: NOTE_H }} onPointerDown={(e) => e.stopPropagation()}>
      <FolderOpen size={14} />
      <span>
        <button className="path" title={source} onClick={() => api.openItem(source).catch(() => toast(t.operationFailed))}>
          {source}
        </button>
      </span>
      {count >= 500 && <small style={{ opacity: 0.7 }}>{t.grp.liveShowing(count)}</small>}
    </div>
  );
}

function LockedContent({ folderId }: { folderId: string }) {
  return (
    <div className="panel-locked">
      <Lock size={30} />
      <div>{t.ql.locked}</div>
      <button className="btn" onPointerDown={(e) => e.stopPropagation()} onClick={() => requestUnlock(folderId, () => {})}>
        {t.grp.open}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- title

function Crumbs({ stack, style, compact }: { stack: string[]; style: React.CSSProperties; compact?: boolean }) {
  const folders = useDesk((s) => s.layout.folders);
  const items = compact ? stack.slice(0, -1) : stack;
  return (
    <div className="crumbs" style={style} onPointerDown={(e) => e.stopPropagation()}>
      <button className="crumb" onClick={() => panelGoTo(-1)}>
        {t.home}
      </button>
      {items.map((id, i) => (
        <span key={id} style={{ display: "contents" }}>
          <span style={{ opacity: 0.7 }}>›</span>
          <button className="crumb" data-current={i === stack.length - 1} onClick={() => panelGoTo(i)}>
            {folders[id]?.name ?? ""}
          </button>
        </span>
      ))}
    </div>
  );
}

/** Small round button next to the title: opens the folder's own settings. */
function EditButton({ folderId }: { folderId: string }) {
  return (
    <button
      className="panel-edit"
      title={t.editFolder}
      aria-label={t.editFolder}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => useDesk.setState({ dialog: { kind: "customize", id: folderId } })}
    >
      <Icon name="sliders" size={15} />
    </button>
  );
}

function Title({ folderId, edit }: { folderId: string; edit: boolean }) {
  const name = useDesk((s) => s.layout.folders[folderId]?.name ?? "");
  const setEdit = (editTitle: boolean) => {
    const p = useDesk.getState().panel;
    if (p && p.stack.at(-1) === folderId) useDesk.setState({ panel: { ...p, editTitle } });
  };
  return (
    <FolderName
      key={folderId}
      name={name}
      edit={edit}
      onEdit={() => setEdit(true)}
      onFinish={(v) => {
        if (v && v !== name) commit(renameFolder(useDesk.getState().layout, folderId, v));
        setEdit(false);
      }}
    />
  );
}
