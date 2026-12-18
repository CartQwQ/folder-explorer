import { motion, useAnimate } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, mediaUrl } from "../api";
import { t } from "../i18n";
import { largeCardRadius, largeFolderGeometry, largeSlotCenter, planLargePage } from "../layout/blocks";
import type { GridInfo } from "../layout/grid";
import { isFolderId } from "../layout/model";
import { groupTileStyle } from "../settings";
import type { DesktopItem, Placement, VirtualFolder } from "../types";
import { commitRename, openFolder, openId, showItemMenu, startRename } from "./actions";
import { coloros } from "./colorosMotion";
import { FolderName } from "./FolderName";
import { beginBlockPointer, beginIconPointer, useBump, useDrag, type DropTarget } from "./dnd";
import { jigglePhase } from "./fx";
import { GlyphBadges, LiveImage, LockMark, useFrequentIds } from "./GroupContent";
import { armLongPress, JiggleBadge, jiggling, useJiggle } from "./Jiggle";
import { useLiveItems } from "./live";
import { requestUnlock, useContentHidden } from "./locks";
import { iconEls, LARGE_OVERFLOW_KEY, registerLargeSlot, takeFlyFrom } from "./registry";
import { cornerResizeArcPath } from "./squircle";
import { isPanelOpen, nameIn, toast, useAnimation, useDesk, useReducedMotion } from "./store";
import { FolderGlyph, ItemImage, useFolderLook } from "./Tile";
import { Icon } from "../ui/Icons";

type SlotEntry = { kind: "desk"; id: string } | { kind: "live"; item: DesktopItem };
type GridSlot = { kind: "entry"; entry: SlotEntry } | { kind: "gap" };

const dropTargetOf = (d: ReturnType<typeof useDrag.getState>): DropTarget => d.drag?.target ?? d.external;
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/** Debounce single-click launches inside large folders so a double-click habit never opens an app twice. */
let lastLaunch: { key: string; at: number } | null = null;
function launchOnce(key: string, run: () => void) {
  const now = Date.now();
  if (lastLaunch && lastLaunch.key === key && now - lastLaunch.at < 450) return;
  lastLaunch = { key, at: now };
  run();
}

function useLargeEntries(folder: VirtualFolder | undefined): SlotEntry[] {
  const live = useLiveItems(folder?.kind === "live" ? folder.source : null);
  const freq = useFrequentIds(folder);
  return useMemo(() => {
    if (!folder) return [];
    if (folder.kind === "live") return (live ?? []).map((item) => ({ kind: "live" as const, item }));
    if (folder.kind === "frequent") return freq.map((id) => ({ kind: "desk" as const, id }));
    return folder.children.map((id) => ({ kind: "desk" as const, id }));
  }, [folder, live, freq]);
}

/**
 * ColorOS 17 fluid large folder (2×1 / 1×2 / 2×2 / 3×2 / 2×3 / 3×3 / 3×4):
 * - Smooth super-ellipse (Squircle) glass card matching SmoothRoundDrawable.
 * - Direct icon launch, live spring in-card reordering (with fly-from landing), optional 2×2
 *   first-icon highlight (HighLightGrid), in-card wheel/dot pagination (COUIPageIndicator2),
 *   and concentric bottom-right glass resize arc (ResizeFrameStrokeManager).
 */
export function LargeFolder({ id, g, pl, moving }: { id: string; g: GridInfo; pl: Placement; moving: boolean }) {
  const folder = useDesk((s) => s.layout.folders[id]);
  const selected = useDesk((s) => s.selection.has(id));
  const renaming = useDesk((s) => s.rename?.id === id);
  const panelOpen = useDesk((s) => isPanelOpen(s.panel) && s.panel.stack[0] === id && !s.panel.from);
  const closingThis = useDesk((s) => !!s.panel && s.panel.closing && s.panel.stack[0] === id && !s.panel.from);
  const labels = useDesk((s) => s.settings.grid.labels);
  const lockLayout = useDesk((s) => s.settings.behavior.lockLayout);
  const defaultColor = useDesk((s) => s.settings.folders.defaultColor);
  const tint = useDesk((s) => s.settings.wallpaper.accentFromWallpaper);
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const jiggle = useJiggle((j) => j.on);
  const bump = useBump((b) => (b.id === id ? b.n : 0));
  const dragIds = useDrag((d) => d.drag?.ids);
  const resizing = useDrag((d) => d.block?.id === id && d.block.mode === "resize");
  const reorderAt = useDrag((d) => {
    const dt = d.drag?.target;
    return dt?.kind === "reorder" && dt.folderId === id ? dt.index : -1;
  });
  const into = useDrag((d) => {
    const dt = dropTargetOf(d);
    return dt?.kind === "into" && dt.folderId === id;
  });
  const look = useFolderLook(id);
  const hidden = useContentHidden(id);
  const entries = useLargeEntries(folder);
  const geo = largeFolderGeometry(g, pl, look.preview, labels, look.radius);
  const cardRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const prevAreaRef = useRef<number | null>(null);
  const [page, setPage] = useState(0);
  const [pagerFlash, setPagerFlash] = useState(false);
  const [hovered, setHovered] = useState(false);
  const wheelAtRef = useRef(0);
  const pagerTimerRef = useRef(0);
  const [innerScope, animateInner] = useAnimate();
  const [gridScope, animateGrid] = useAnimate();

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    iconEls.set(id, el);
    return () => {
      if (iconEls.get(id) === el) iconEls.delete(id);
    };
  }, [id]);

  // Imperative drop bounce: animates the inner wrapper WITHOUT remounting children (zero flicker!).
  useEffect(() => {
    if (!bump || reduced || !innerScope.current) return;
    void animateInner(
      innerScope.current,
      { scale: [1, 1.045, 1] },
      { duration: 0.28 / Math.max(0.25, animation.speed), ease: [0.2, 0, 0.2, 1] },
    );
  }, [bump, reduced, animateInner, innerScope, animation.speed]);

  // Clean up pager flash timer on unmount.
  useEffect(() => () => window.clearTimeout(pagerTimerRef.current), []);

  const area = geo.w * geo.cardH;
  const expanding = prevAreaRef.current === null ? true : area >= prevAreaRef.current;
  useEffect(() => {
    prevAreaRef.current = area;
  }, [area]);

  const highlightPref = !!folder?.look?.highlightFirst;
  const plan = planLargePage(geo.cols, geo.rows, entries.length, page, highlightPref);

  // Clamp local page state if items were removed or folder grew.
  useEffect(() => {
    if (!resizing && page !== plan.page) setPage(plan.page);
  }, [page, plan.page, resizing]);

  useEffect(() => {
    const el = plan.hasOverflow ? moreRef.current : null;
    registerLargeSlot(id, LARGE_OVERFLOW_KEY, el);
    return () => registerLargeSlot(id, LARGE_OVERFLOW_KEY, null);
  }, [id, plan.hasOverflow]);

  if (!folder) return null;

  const switchPage = (next: number) => {
    const clamped = Math.max(0, Math.min(plan.pageCount - 1, next));
    if (clamped === plan.page || resizing) return;
    // 仅主动翻页才滑动；缩放导致的临时页码收窄不触发翻页。
    if (!reduced && gridScope.current) {
      void animateGrid(gridScope.current, { x: [clamped > plan.page ? 22 : -22, 0], opacity: [0.35, 1] },
        coloros.openFlight({ animation }));
    }
    setPage(clamped);
    setPagerFlash(true);
    window.clearTimeout(pagerTimerRef.current);
    pagerTimerRef.current = window.setTimeout(() => setPagerFlash(false), 1400);
  };

  // OPPO OplusFolder touch-passthrough: while closing, hide visually (zero double-layer flash)
  // unless the user starts dragging this folder, and keep pointerEvents active so tapping
  // interrupts-and-reopens while dragging >=12px smoothly grabs & moves the folder!
  const morphHidden = panelOpen || (closingThis && !moving);
  const hiddenIds = dragIds?.length ? new Set(dragIds) : null;
  const visibleEntries = hiddenIds
    ? entries.filter((e) => !(e.kind === "desk" && hiddenIds.has(e.id)))
    : entries;

  const pageSlice = visibleEntries.slice(plan.start, plan.start + plan.directCount);
  const localGap =
    reorderAt >= 0 && reorderAt >= plan.start && reorderAt <= plan.start + plan.directCount
      ? reorderAt - plan.start
      : -1;
  const direct = localGap >= 0 && pageSlice.length >= plan.directCount ? pageSlice.slice(0, Math.max(0, plan.directCount - 1)) : pageSlice;
  const gridSlots: GridSlot[] = direct.map((entry) => ({ kind: "entry", entry }));
  if (localGap >= 0) {
    const gapIdx = Math.min(localGap, gridSlots.length);
    gridSlots.splice(gapIdx, 0, { kind: "gap" });
  }
  const overflowStart = plan.start + plan.directCount;
  const overflow = plan.hasOverflow ? entries.slice(overflowStart, overflowStart + 4) : [];

  const color = folder.color ?? defaultColor;
  const o = look.opacity;
  const visible = o > 0.005;
  const box = groupTileStyle({ color, opacity: o, box: look.box, dark: look.dark, tint });
  const radius = largeCardRadius(geo.w, geo.cardH, look.radius);
  const arcBox = 32;
  const arcPath = cornerResizeArcPath(arcBox, Math.min(24, radius), 4);
  const cornerInset = Math.max(0, Math.round(radius * (1 - Math.SQRT1_2)) - 7);

  const cardStyle: CSSProperties = {
    padding: Math.max(4, geo.pad - box.borderPx),
    ...box.style,
    backdropFilter: visible && look.blur > 0 ? `blur(${look.blur}px) saturate(1.5)` : "none",
  };

  const phase = jiggle ? jigglePhase(id) : null;
  const anim = { animation };
  const resizeCardSpring = reduced ? { duration: 0 } : coloros.resizeCard(anim, expanding);
  const resizeRadiusSpring = reduced ? { duration: 0 } : coloros.resizeRadius(anim);
  const dragHoverSpring = reduced ? { duration: 0 } : coloros.dragHover(anim);
  const moreRow = Math.floor(gridSlots.length / Math.max(1, geo.cols));
  const moreCol = gridSlots.length % Math.max(1, geo.cols);
  const moreWaveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, moreRow, moreCol, expanding);
  const featuredSlotSize = geo.slotSize * 2 + geo.gap;
  const featuredIconSize = Math.round(featuredSlotSize * 0.78);
  const slotStyle = (index: number, size: number): CSSProperties => {
    const { x, y } = largeSlotCenter(geo, index, plan.highlightActive);
    return {
      width: size,
      height: size,
      left: -size / 2,
      top: -size / 2,
      translate: `${x}px ${y}px`,
    };
  };
  const showDots = plan.pageCount > 1 && (pagerFlash || hovered) && !renaming && !moving && !resizing;
  const dotCount = Math.min(plan.pageCount, 7, Math.max(3, Math.floor((geo.cardW - 20) / 10)));
  const dotStart = Math.max(0, Math.min(plan.page - Math.floor(dotCount / 2), plan.pageCount - dotCount));

  const onCardPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    armLongPress(e, id);
    if (lockLayout) {
      if (e.button === 0 && !e.ctrlKey && !e.metaKey && !jiggling()) {
        useDesk.setState({ selection: new Set([id]) });
        openFolder(id);
      }
      return;
    }
    beginBlockPointer(e, id, "move", () => openFolder(id));
  };

  const onCardWheel = (e: React.WheelEvent) => {
    if (plan.pageCount <= 1 || e.ctrlKey || e.metaKey || panelOpen || moving) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 8) return;
    e.stopPropagation();
    const now = Date.now();
    if (now - wheelAtRef.current < 180) return;
    wheelAtRef.current = now;
    switchPage(plan.page + (delta > 0 ? 1 : -1));
  };

  return (
    <motion.div
      className="large-folder"
      data-hit="large-folder"
      data-selected={selected}
      data-drop={into}
      data-moving={moving}
      data-resizing={resizing || undefined}
      data-morph-hidden={morphHidden || undefined}
      data-wiggle={jiggle || undefined}
      initial={false}
      animate={{
        width: geo.w,
        height: geo.h,
      }}
      transition={resizeCardSpring}
      style={{
        left: geo.inset,
        top: geo.inset,
        opacity: morphHidden ? 0 : moving ? 0.16 : 1,
        pointerEvents: panelOpen ? "none" : undefined,
        ...(phase && { ["--jd" as string]: phase.delay, ["--jt" as string]: phase.duration }),
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        showItemMenu(id);
      }}
    >
      <motion.div
        ref={cardRef}
        className="large-card"
        data-cols={geo.cols}
        data-page={plan.page}
        data-page-start={plan.start}
        style={cardStyle}
        initial={false}
        animate={{
          height: geo.cardH,
          borderRadius: radius,
          scale: into ? 1.04 : 1,
        }}
        whileHover={reduced || resizing || into || moving || jiggle || morphHidden ? undefined : { scale: 1.008 }}
        transition={{
          height: resizeCardSpring,
          borderRadius: resizeRadiusSpring,
          scale: dragHoverSpring,
        }}
        onPointerDown={onCardPointerDown}
        onWheel={onCardWheel}
      >
        <div ref={innerScope} className="large-card-inner"
          style={!look.icon && !hidden && entries.length ? { position: "absolute", inset: -box.borderPx, width: "auto", height: "auto" } : undefined}>
          {look.icon ? (
            <img
              src={mediaUrl(look.icon)}
              alt=""
              draggable={false}
              decoding="async"
              className="large-custom-cover"
              style={{ borderRadius: Math.max(0, radius - box.borderPx) }}
            />
          ) : hidden ? (
            <div
              className="large-lock"
              onPointerDown={stop}
              onClick={(e) => {
                e.stopPropagation();
                void requestUnlock(id, () => openFolder(id));
              }}
            >
              <LockMark folderId={id} size={Math.min(geo.w, geo.cardH) * 0.52} />
            </div>
          ) : entries.length === 0 ? (
            <div className="large-empty">{t.fence.empty}</div>
          ) : (
            <div
              ref={gridScope}
              className="large-grid"
              style={{
                ["--slot-time" as string]: `${reduced ? 0 : 230 / Math.max(0.25, animation.speed)}ms`,
              }}
            >
              {gridSlots.map((slot, idx) => {
                const featured = plan.highlightActive && idx === 0;
                const cellSize = featured ? featuredSlotSize : geo.slotSize;
                const iconSz = featured ? featuredIconSize : geo.iconSize;
                if (slot.kind === "gap") {
                  return (
                    <motion.div
                      key="__gap__"
                      className="large-slot large-gap"
                      style={slotStyle(idx, cellSize)}
                      transition={dragHoverSpring}
                    />
                  );
                }
                const entry = slot.entry;
                const row = featured ? 0 : Math.floor(idx / Math.max(1, geo.cols));
                const col = featured ? 0 : idx % Math.max(1, geo.cols);
                return entry.kind === "desk" ? (
                  <LargeDeskSlot
                    key={entry.id}
                    folderId={id}
                    id={entry.id}
                    folder={folder}
                    row={row}
                    col={col}
                    featured={featured}
                    expanding={expanding}
                    style={slotStyle(idx, cellSize)}
                    iconSize={iconSz}
                  />
                ) : (
                  <LargeLiveSlot
                    key={entry.item.id}
                    folderId={id}
                    item={entry.item}
                    row={row}
                    col={col}
                    featured={featured}
                    expanding={expanding}
                    style={slotStyle(idx, cellSize)}
                    iconSize={iconSz}
                  />
                );
              })}
              {plan.hasOverflow && (
                <motion.button
                  ref={moreRef}
                  type="button"
                  className="large-more"
                  style={{ ...slotStyle(gridSlots.length, geo.iconSize), padding: geo.iconSize * 0.1 }}
                  title={folder.name}
                  whileHover={reduced ? undefined : { scale: 1.06 }}
                  whileTap={reduced ? undefined : { scale: 0.85, transition: coloros.iconPress(anim) }}
                  transition={moreWaveSpring}
                  onPointerDown={stop}
                  onClick={(e) => {
                    e.stopPropagation();
                    openFolder(id);
                  }}
                >
                  <div className="large-more-grid">
                    {overflow.map((entry) =>
                      entry.kind === "desk" ? (
                        <div className="large-more-mini" key={entry.id}>
                          {isFolderId(entry.id) ? (
                            <div className="mini-folder" />
                          ) : (
                            <ItemImage id={entry.id} size={Math.max(14, Math.floor(geo.slotSize * 0.36))} />
                          )}
                        </div>
                      ) : (
                        <div className="large-more-mini" key={entry.item.id}>
                          <LiveImage item={entry.item} size={Math.max(14, Math.floor(geo.slotSize * 0.36))} />
                        </div>
                      ),
                    )}
                  </div>
                  {entries.length - (plan.start + plan.directCount) > 4 && (
                    <span className="large-more-badge">+{entries.length - (plan.start + plan.directCount)}</span>
                  )}
                </motion.button>
              )}
            </div>
          )}
        </div>
        <GlyphBadges folder={folder} size={Math.min(geo.w, geo.cardH)} radius={radius} />
        {!jiggle && (
          <button
            type="button"
            className="large-expand-btn"
            style={{ top: 7 + cornerInset, right: 7 + cornerInset }}
            title={t.cm.open}
            aria-label={t.cm.open}
            onPointerDown={stop}
            onClick={(e) => {
              e.stopPropagation();
              openFolder(id);
            }}
          >
            <Icon name="maximize" size={11} />
          </button>
        )}
        {jiggle && <JiggleBadge id={id} />}
        {!lockLayout && !jiggle && (
          <div
            className="large-resize-arc"
            style={{ bottom: cornerInset, right: cornerInset }}
            onPointerDown={(e) => {
              e.stopPropagation();
              beginBlockPointer(e, id, "resize");
            }}
          >
            <svg width={arcBox} height={arcBox} viewBox={`0 0 ${arcBox} ${arcBox}`} aria-hidden="true">
              <path d={arcPath} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
            </svg>
          </div>
        )}
      </motion.div>

      {(renaming || labels || showDots) && (
          <div className="large-footer">
            {(labels || renaming) && (
              <div className="large-label">
                <FolderName
                  name={folder.name}
                  edit={renaming}
                  onGrab={(e) => beginBlockPointer(e, id, "move")}
                  onEdit={() => startRename(id)}
                  onFinish={(value) => {
                    if (value) void commitRename(id, value);
                    else useDesk.setState({ rename: null });
                  }}
                />
              </div>
            )}
            {showDots && (
              <div
                className="large-pager"
                onPointerDown={stop}
                onClick={stop}
              >
                {Array.from({ length: dotCount }, (_, i) => dotStart + i).map((i) => (
                  <button
                    key={i}
                    type="button"
                    className="large-pager-dot"
                    data-active={i === plan.page || undefined}
                    onClick={() => switchPage(i)}
                    aria-label={`${i + 1} / ${plan.pageCount}`}
                  />
                ))}
              </div>
            )}
          </div>
      )}
    </motion.div>
  );
}

/** 换格时从当前可见尺寸继续缩放；单独用 scale，避免干扰点击时的 transform。 */
function useSlotIcon(folderId: string, id: string, size: number, duration: number) {
  const [scope, animateIcon] = useAnimate<HTMLDivElement>();
  const previous = useRef(size);
  const running = useRef<{ animation: Animation; from: number } | null>(null);
  useLayoutEffect(() => {
    const el = scope.current;
    const last = running.current;
    const progress = last?.animation.effect?.getComputedTiming().progress ?? 1;
    const from = previous.current + ((last?.from ?? previous.current) - previous.current) * (1 - progress);
    last?.animation.cancel();
    running.current = null;
    previous.current = size;
    if (!el || !duration || Math.abs(from - size) < 0.5) return;
    const animation = el.animate([{ scale: String(from / size) }, { scale: "1" }], {
      duration, easing: "cubic-bezier(0.2, 0, 0.15, 1)",
    });
    running.current = { animation, from };
    animation.onfinish = () => {
      if (running.current?.animation === animation) running.current = null;
    };
  }, [scope, size, duration]);
  useEffect(() => {
    registerLargeSlot(folderId, id, scope.current);
    return () => registerLargeSlot(folderId, id, null);
  }, [folderId, id, scope]);
  return [scope, animateIcon] as const;
}

function LargeDeskSlot({
  folderId,
  id,
  folder,
  row,
  col,
  featured,
  expanding,
  style,
  iconSize,
}: {
  folderId: string;
  id: string;
  folder: VirtualFolder;
  row: number;
  col: number;
  featured: boolean;
  expanding: boolean;
  style: CSSProperties;
  iconSize: number;
}) {
  const name = useDesk((s) => nameIn(s, id));
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [slotScope, animateSlot] = useAnimate();
  const [iconScope, animateIcon] = useSlotIcon(folderId, id, iconSize, reduced ? 0 : 230 / Math.max(0.25, animation.speed));
  const isChildFolder = isFolderId(id);
  const canDrag = folder.kind !== "frequent";
  const anim = { animation };
  const waveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, row, col, expanding);

  // Smooth spring landing when an icon is dropped/reordered back into this large folder (zero snap!).
  useLayoutEffect(() => {
    // 打开面板时由面板中的图标接管落位，避免被底下隐藏的卡片抢走。
    if (slotScope.current?.closest('[data-morph-hidden="true"]')) return;
    const from = takeFlyFrom(id);
    const el = slotScope.current as HTMLElement | null;
    if (reduced || !from || !el) return;
    const rect = el.getBoundingClientRect();
    const dx = from.x - rect.left - rect.width / 2;
    const dy = from.y - rect.top - rect.height / 2;
    const scale = (from.size ?? iconSize) / iconSize;
    void animateSlot(el, { x: [dx, 0], y: [dy, 0], scale: [scale, 1] }, coloros.openFlight(anim));
    // Only run on mount (when the dragged icon returns into the folder grid).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const launch = () => {
    if (!reduced && iconScope.current) {
      void animateIcon(
        iconScope.current,
        { scale: [0.86, 1.04, 1] },
        { duration: 0.24 / Math.max(0.25, animation.speed), ease: [0.2, 0, 0.2, 1] },
      );
    }
    launchOnce(id, () => openId(id));
  };

  return (
    <motion.div
      ref={slotScope}
      className="large-slot"
      data-hit="tile"
      data-featured={featured || undefined}
      title={name}
      style={style}
      initial={false}
      whileHover={
        reduced
          ? undefined
          : animation.hover === "magnify"
            ? { scale: featured ? 1.07 : 1.15, y: -2 }
            : animation.hover === "lift"
              ? { scale: featured ? 1.05 : 1.08, y: -4 }
              : animation.hover === "none"
                ? { scale: featured ? 1.02 : 1.03 }
                : { scale: featured ? 1.04 : 1.08 }
      }
      whileTap={reduced ? undefined : { scale: 0.85, transition: coloros.iconPress(anim) }}
      transition={waveSpring}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0) return;
        if (canDrag) {
          beginIconPointer(e, id, false, launch);
        } else if (!e.ctrlKey && !e.metaKey && !jiggling()) {
          launch();
        }
      }}
      onDoubleClick={stop}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        showItemMenu(id);
      }}
    >
      <div ref={iconScope} className="large-slot-icon" style={{ width: iconSize, height: iconSize }}>
        {isChildFolder ? <FolderGlyph folderId={id} size={iconSize} /> : <ItemImage id={id} size={iconSize} plate />}
      </div>
    </motion.div>
  );
}

function LargeLiveSlot({
  folderId,
  item,
  row,
  col,
  featured,
  expanding,
  style,
  iconSize,
}: {
  folderId: string;
  item: DesktopItem;
  row: number;
  col: number;
  featured: boolean;
  expanding: boolean;
  style: CSSProperties;
  iconSize: number;
}) {
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [iconScope, animateIcon] = useSlotIcon(folderId, item.id, iconSize, reduced ? 0 : 230 / Math.max(0.25, animation.speed));
  const anim = { animation };
  const waveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, row, col, expanding);

  return (
    <motion.div
      className="large-slot"
      data-hit="tile"
      data-featured={featured || undefined}
      title={item.name}
      style={style}
      initial={false}
      whileHover={
        reduced
          ? undefined
          : animation.hover === "magnify"
            ? { scale: featured ? 1.07 : 1.15, y: -2 }
            : animation.hover === "lift"
              ? { scale: featured ? 1.05 : 1.08, y: -4 }
              : animation.hover === "none"
                ? { scale: featured ? 1.02 : 1.03 }
                : { scale: featured ? 1.04 : 1.08 }
      }
      whileTap={reduced ? undefined : { scale: 0.85, transition: coloros.iconPress(anim) }}
      transition={waveSpring}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0 || jiggling()) return;
        if (!reduced && iconScope.current) {
          void animateIcon(
            iconScope.current,
            { scale: [0.86, 1.04, 1] },
            { duration: 0.24 / Math.max(0.25, animation.speed), ease: [0.2, 0, 0.2, 1] },
          );
        }
        launchOnce(item.id, () => {
          api.openItem(item.path).catch(() => toast(t.operationFailed));
        });
      }}
      onDoubleClick={stop}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        api.classicMenu([item.path], [e.clientX, e.clientY]).catch(() => {});
      }}
    >
      <div ref={iconScope} className="large-slot-icon" style={{ width: iconSize, height: iconSize }}>
        <div className="item-plate">
          <LiveImage item={item} size={iconSize} />
        </div>
      </div>
    </motion.div>
  );
}
