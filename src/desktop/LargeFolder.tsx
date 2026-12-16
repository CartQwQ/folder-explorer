import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, mediaUrl } from "../api";
import { t } from "../i18n";
import { largeCardRadius, largeFolderGeometry } from "../layout/blocks";
import type { GridInfo } from "../layout/grid";
import { isFolderId } from "../layout/model";
import { groupTileStyle } from "../settings";
import type { DesktopItem, Placement, VirtualFolder } from "../types";
import { commitRename, openFolder, openId, showItemMenu, startRename } from "./actions";
import { coloros } from "./colorosMotion";
import { beginBlockPointer, beginIconPointer, useBump, useDrag, type DropTarget } from "./dnd";
import { jigglePhase } from "./fx";
import { GlyphBadges, LiveImage, LockMark, useFrequentIds } from "./GroupContent";
import { armLongPress, JiggleBadge, jiggling, useJiggle } from "./Jiggle";
import { useLiveItems } from "./live";
import { requestUnlock, useContentHidden } from "./locks";
import { iconEls, LARGE_OVERFLOW_KEY, registerLargeSlot } from "./registry";
import { nameIn, toast, useAnimation, useDesk, useReducedMotion } from "./store";
import { FolderGlyph, ItemImage, useFolderLook } from "./Tile";

type SlotEntry = { kind: "desk"; id: string } | { kind: "live"; item: DesktopItem };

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
 * ColorOS-style fluid large folder (2×2 / 3×3 / spanned cells):
 * - Rounded liquid-glass card with zero title bar, big directly-launchable icons, 2×2 mini overflow
 *   cluster in the last slot, and folder name underneath.
 * - Registers exact per-icon DOM handles for ColorOS shared-element open/close morphing, and stays
 *   instantly hidden (0ms handoff, zero ghosting) throughout the panel's flight until touchdown.
 * - Uses ColorOS ResizeFolderByMenuAnimUtils diagonal wave springs on 2×2 ↔ 3×3 transitions and
 *   IconPressAnimManager 0.85 press physics on icons.
 */
export function LargeFolder({ id, g, pl, moving }: { id: string; g: GridInfo; pl: Placement; moving: boolean }) {
  const folder = useDesk((s) => s.layout.folders[id]);
  const selected = useDesk((s) => s.selection.has(id));
  const renaming = useDesk((s) => s.rename?.id === id);
  const panelOpen = useDesk((s) => s.panel?.stack[0] === id && !s.panel?.from);
  const closingThis = useDesk((s) => s.closingLargeId === id);
  const labels = useDesk((s) => s.settings.grid.labels);
  const lockLayout = useDesk((s) => s.settings.behavior.lockLayout);
  const defaultColor = useDesk((s) => s.settings.folders.defaultColor);
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const jiggle = useJiggle((j) => j.on);
  const bump = useBump((b) => (b.id === id ? b.n : 0));
  const dragIds = useDrag((d) => d.drag?.ids);
  const into = useDrag((d) => {
    const dt = dropTargetOf(d);
    return dt?.kind === "into" && dt.folderId === id;
  });
  const look = useFolderLook(id);
  const hidden = useContentHidden(id);
  const entries = useLargeEntries(folder);
  const cardRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const prevAreaRef = useRef<number | null>(null);

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    iconEls.set(id, el);
    return () => {
      if (iconEls.get(id) === el) iconEls.delete(id);
    };
  }, [id]);

  const geo = largeFolderGeometry(g, pl, look.preview, labels);
  const area = geo.w * geo.cardH;
  const expanding = prevAreaRef.current === null ? true : area >= prevAreaRef.current;
  useEffect(() => {
    prevAreaRef.current = area;
  }, [area]);

  const totalSlots = geo.cols * geo.rows;
  const hasOverflow = entries.length > totalSlots;

  useEffect(() => {
    const el = hasOverflow ? moreRef.current : null;
    registerLargeSlot(id, LARGE_OVERFLOW_KEY, el);
    return () => registerLargeSlot(id, LARGE_OVERFLOW_KEY, null);
  }, [id, hasOverflow]);

  if (!folder) return null;

  const morphHidden = panelOpen || closingThis;
  const hiddenIds = dragIds?.length ? new Set(dragIds) : null;
  const directCount = hasOverflow ? Math.max(0, totalSlots - 1) : entries.length;
  const direct = entries.slice(0, directCount);
  const overflow = hasOverflow ? entries.slice(directCount, directCount + 4) : [];

  const color = folder.color ?? defaultColor;
  const o = look.opacity;
  const visible = o > 0.005;
  const box = groupTileStyle({ color, opacity: o, box: look.box, dark: look.dark });
  const radius = largeCardRadius(geo.w, geo.cardH, look.radius);
  const cardStyle: CSSProperties = {
    borderRadius: radius,
    padding: Math.max(4, geo.pad - box.borderPx),
    ...box.style,
    backdropFilter: visible && look.blur > 0 ? `blur(${look.blur}px) saturate(1.5)` : "none",
  };
  const phase = jiggle ? jigglePhase(id) : null;
  const anim = { animation };
  const resizeCardSpring = reduced ? { duration: 0 } : coloros.resizeCard(anim, expanding);
  const resizeRadiusSpring = reduced ? { duration: 0 } : coloros.resizeRadius(anim);
  const dragHoverSpring = reduced ? { duration: 0 } : coloros.dragHover(anim);
  const moreRow = Math.floor(directCount / Math.max(1, geo.cols));
  const moreCol = directCount % Math.max(1, geo.cols);
  const moreWaveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, moreRow, moreCol, expanding);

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

  return (
    <motion.div
      className="large-folder"
      data-hit="large-folder"
      data-selected={selected}
      data-drop={into}
      data-moving={moving}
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
        opacity: morphHidden ? 0 : moving ? 0.45 : 1,
        pointerEvents: morphHidden ? "none" : undefined,
        ...(phase && { ["--jd" as string]: phase.delay, ["--jt" as string]: phase.duration }),
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        showItemMenu(id);
      }}
    >
      <motion.div
        ref={cardRef}
        className="large-card"
        style={cardStyle}
        initial={false}
        animate={{
          height: geo.cardH,
          borderRadius: radius,
          scale: into ? 1.045 : 1,
        }}
        whileHover={reduced || into || moving || jiggle || morphHidden ? undefined : { scale: 1.008 }}
        transition={{
          height: resizeCardSpring,
          borderRadius: resizeRadiusSpring,
          scale: dragHoverSpring,
        }}
        onPointerDown={onCardPointerDown}
      >
        <motion.div
          key={reduced ? 0 : bump}
          className="large-card-inner"
          initial={bump && !reduced ? { scale: 1.06 } : false}
          animate={{ scale: 1 }}
          transition={reduced ? { duration: 0 } : coloros.openFlight(anim)}
        >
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
              className="large-grid"
              style={{
                gridTemplateColumns: `repeat(${geo.cols}, ${geo.slotSize}px)`,
                gridTemplateRows: `repeat(${geo.rows}, ${geo.slotSize}px)`,
                gap: geo.gap,
              }}
            >
              {direct.map((entry, idx) => {
                const row = Math.floor(idx / Math.max(1, geo.cols));
                const col = idx % Math.max(1, geo.cols);
                return entry.kind === "desk" ? (
                  <LargeDeskSlot
                    key={entry.id}
                    folderId={id}
                    id={entry.id}
                    folder={folder}
                    row={row}
                    col={col}
                    expanding={expanding}
                    slotSize={geo.slotSize}
                    iconSize={geo.iconSize}
                    dragged={!!hiddenIds?.has(entry.id)}
                  />
                ) : (
                  <LargeLiveSlot
                    key={entry.item.id}
                    folderId={id}
                    item={entry.item}
                    row={row}
                    col={col}
                    expanding={expanding}
                    slotSize={geo.slotSize}
                    iconSize={geo.iconSize}
                  />
                );
              })}
              {hasOverflow && (
                <motion.button
                  ref={moreRef}
                  layout={reduced ? false : "position"}
                  type="button"
                  className="large-more"
                  style={{ width: geo.slotSize, height: geo.slotSize, borderRadius: Math.max(10, Math.round(geo.slotSize * 0.25)) }}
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
                </motion.button>
              )}
            </div>
          )}
        </motion.div>
        <GlyphBadges folder={folder} size={Math.min(geo.w, geo.cardH)} radius={radius} />
        {jiggle && <JiggleBadge id={id} />}
        {!lockLayout && !jiggle && (
          <div
            className="fence-resize large-resize"
            onPointerDown={(e) => {
              e.stopPropagation();
              beginBlockPointer(e, id, "resize");
            }}
          />
        )}
      </motion.div>

      {renaming ? (
        <LargeRename id={id} initial={folder.name} />
      ) : (
        labels && (
          <div
            className="large-label"
            onPointerDown={onCardPointerDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
              startRename(id);
            }}
          >
            {folder.name}
          </div>
        )
      )}
    </motion.div>
  );
}

function LargeDeskSlot({
  folderId,
  id,
  folder,
  row,
  col,
  expanding,
  slotSize,
  iconSize,
  dragged,
}: {
  folderId: string;
  id: string;
  folder: VirtualFolder;
  row: number;
  col: number;
  expanding: boolean;
  slotSize: number;
  iconSize: number;
  dragged: boolean;
}) {
  const name = useDesk((s) => nameIn(s, id));
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [pulse, setPulse] = useState(0);
  const iconRef = useRef<HTMLDivElement>(null);
  const isChildFolder = isFolderId(id);
  const canDrag = folder.kind !== "frequent";
  const anim = { animation };
  const waveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, row, col, expanding);

  useEffect(() => {
    registerLargeSlot(folderId, id, iconRef.current);
    return () => registerLargeSlot(folderId, id, null);
  }, [folderId, id]);

  const launch = () => {
    setPulse((n) => n + 1);
    launchOnce(id, () => openId(id));
  };

  return (
    <motion.div
      layout={reduced ? false : "position"}
      className="large-slot"
      data-hit="tile"
      title={name}
      style={{ width: slotSize, height: slotSize }}
      initial={reduced ? false : { opacity: 0, scale: 0.72 }}
      animate={{ opacity: dragged ? 0.25 : 1, scale: 1 }}
      whileHover={reduced || dragged ? undefined : { scale: 1.07 }}
      whileTap={reduced || dragged ? undefined : { scale: 0.85, transition: coloros.iconPress(anim) }}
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
      <motion.div
        ref={iconRef}
        key={reduced ? 0 : pulse}
        className="large-slot-icon"
        style={{ width: iconSize, height: iconSize }}
        initial={pulse && !reduced ? { scale: 0.85 } : false}
        animate={{ scale: 1 }}
        transition={reduced ? { duration: 0 } : coloros.openFlight(anim)}
      >
        {isChildFolder ? <FolderGlyph folderId={id} size={iconSize} /> : <ItemImage id={id} size={iconSize} plate />}
      </motion.div>
    </motion.div>
  );
}

function LargeLiveSlot({
  folderId,
  item,
  row,
  col,
  expanding,
  slotSize,
  iconSize,
}: {
  folderId: string;
  item: DesktopItem;
  row: number;
  col: number;
  expanding: boolean;
  slotSize: number;
  iconSize: number;
}) {
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [pulse, setPulse] = useState(0);
  const iconRef = useRef<HTMLDivElement>(null);
  const anim = { animation };
  const waveSpring = reduced ? { duration: 0 } : coloros.resizeIconWave(anim, row, col, expanding);

  useEffect(() => {
    registerLargeSlot(folderId, item.id, iconRef.current);
    return () => registerLargeSlot(folderId, item.id, null);
  }, [folderId, item.id]);

  return (
    <motion.div
      layout={reduced ? false : "position"}
      className="large-slot"
      data-hit="tile"
      title={item.name}
      style={{ width: slotSize, height: slotSize }}
      initial={reduced ? false : { opacity: 0, scale: 0.72 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={reduced ? undefined : { scale: 1.07 }}
      whileTap={reduced ? undefined : { scale: 0.85, transition: coloros.iconPress(anim) }}
      transition={waveSpring}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.button !== 0 || jiggling()) return;
        setPulse((n) => n + 1);
        launchOnce(item.id, () => {
          api.openItem(item.path).catch(() => toast(t.operationFailed));
        });
      }}
      onDoubleClick={stop}
    >
      <motion.div
        ref={iconRef}
        key={reduced ? 0 : pulse}
        className="large-slot-icon"
        style={{ width: iconSize, height: iconSize }}
        initial={pulse && !reduced ? { scale: 0.85 } : false}
        animate={{ scale: 1 }}
        transition={reduced ? { duration: 0 } : coloros.openFlight(anim)}
      >
        <LiveImage item={item} size={iconSize} />
      </motion.div>
    </motion.div>
  );
}

function LargeRename({ id, initial }: { id: string; initial: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const finish = (save: boolean) => {
    if (done.current) return;
    done.current = true;
    if (save) commitRename(id, ref.current?.value ?? initial);
    else useDesk.setState({ rename: null });
  };
  return (
    <input
      ref={ref}
      className="large-rename"
      defaultValue={initial}
      spellCheck={false}
      onPointerDown={stop}
      onDoubleClick={stop}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          e.preventDefault();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          finish(false);
        }
      }}
      onBlur={() => finish(true)}
    />
  );
}
