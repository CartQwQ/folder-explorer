import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api, mediaUrl } from "../api";
import { t } from "../i18n";
import { largeCardRadius, largeFolderGeometry } from "../layout/blocks";
import type { GridInfo } from "../layout/grid";
import { isFolderId } from "../layout/model";
import { groupTileStyle, spring } from "../settings";
import type { DesktopItem, Placement, VirtualFolder } from "../types";
import { commitRename, openFolder, openId, showItemMenu, startRename } from "./actions";
import { beginBlockPointer, beginIconPointer, useBump, useDrag, type DropTarget } from "./dnd";
import { jigglePhase } from "./fx";
import { GlyphBadges, LiveImage, LockMark, useFrequentIds } from "./GroupContent";
import { armLongPress, JiggleBadge, jiggling, useJiggle } from "./Jiggle";
import { useLiveItems } from "./live";
import { requestUnlock, useContentHidden } from "./locks";
import { iconEls } from "./registry";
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
 * Phone-style large folder (2×2 / 3×3 / spanned cells): rounded frosted-glass card without a title
 * bar, big directly-launchable icons inside with iOS spring physics, a 2×2 mini "more" cluster in
 * the last slot when there are more items than slots, and the folder name underneath.
 */
export function LargeFolder({ id, g, pl, moving }: { id: string; g: GridInfo; pl: Placement; moving: boolean }) {
  const folder = useDesk((s) => s.layout.folders[id]);
  const selected = useDesk((s) => s.selection.has(id));
  const renaming = useDesk((s) => s.rename?.id === id);
  const panelOpen = useDesk((s) => s.panel?.stack[0] === id);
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

  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    iconEls.set(id, el);
    return () => {
      if (iconEls.get(id) === el) iconEls.delete(id);
    };
  }, [id]);

  if (!folder) return null;

  const geo = largeFolderGeometry(g, pl, look.preview, labels);
  const totalSlots = geo.cols * geo.rows;
  const hiddenIds = dragIds?.length ? new Set(dragIds) : null;
  const hasOverflow = entries.length > totalSlots;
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
    backdropFilter: visible && look.blur > 0 ? `blur(${look.blur}px) saturate(1.6)` : "none",
  };
  const phase = jiggle ? jigglePhase(id) : null;
  const iosSpring = reduced ? { duration: 0 } : spring({ animation }, 0.36, 0.32);
  const morphSpring = reduced ? { duration: 0 } : spring({ animation }, 0.42, 0.24);
  const shellTransition = reduced
    ? { duration: 0 }
    : {
        ...morphSpring,
        opacity: panelOpen
          ? { duration: 0.08 / Math.max(0.25, animation.speed) }
          : { duration: 0.18 / Math.max(0.25, animation.speed), delay: 0.14 / Math.max(0.25, animation.speed) },
      };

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
      data-wiggle={jiggle || undefined}
      initial={false}
      animate={{
        width: geo.w,
        height: geo.h,
        opacity: panelOpen ? 0 : moving ? 0.45 : 1,
        scale: panelOpen ? 0.96 : 1,
      }}
      transition={shellTransition}
      style={{
        left: geo.inset,
        top: geo.inset,
        pointerEvents: panelOpen ? "none" : undefined,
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
        whileHover={reduced || into || moving || jiggle ? undefined : { scale: 1.012 }}
        whileTap={reduced || moving || jiggle ? undefined : { scale: 0.975 }}
        transition={iosSpring}
        onPointerDown={onCardPointerDown}
      >
        <motion.div
          key={reduced ? 0 : bump}
          className="large-card-inner"
          initial={bump && !reduced ? { scale: 1.08 } : false}
          animate={{ scale: 1 }}
          transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.45, bounce: 0.42 }}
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
              {direct.map((entry) =>
                entry.kind === "desk" ? (
                  <LargeDeskSlot
                    key={entry.id}
                    id={entry.id}
                    folder={folder}
                    slotSize={geo.slotSize}
                    iconSize={geo.iconSize}
                    dragged={!!hiddenIds?.has(entry.id)}
                  />
                ) : (
                  <LargeLiveSlot
                    key={entry.item.id}
                    item={entry.item}
                    slotSize={geo.slotSize}
                    iconSize={geo.iconSize}
                  />
                ),
              )}
              {hasOverflow && (
                <motion.button
                  type="button"
                  className="large-more"
                  style={{ width: geo.slotSize, height: geo.slotSize, borderRadius: Math.max(10, Math.round(geo.slotSize * 0.25)) }}
                  title={folder.name}
                  whileHover={reduced ? undefined : { scale: 1.09 }}
                  whileTap={reduced ? undefined : { scale: 0.86 }}
                  transition={iosSpring}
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
  id,
  folder,
  slotSize,
  iconSize,
  dragged,
}: {
  id: string;
  folder: VirtualFolder;
  slotSize: number;
  iconSize: number;
  dragged: boolean;
}) {
  const name = useDesk((s) => nameIn(s, id));
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [pulse, setPulse] = useState(0);
  const isChildFolder = isFolderId(id);
  const canDrag = folder.kind !== "frequent";
  const slotSpring = reduced ? { duration: 0 } : spring({ animation }, 0.3, 0.36);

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
      whileHover={reduced || dragged ? undefined : { scale: 1.09 }}
      whileTap={reduced || dragged ? undefined : { scale: 0.86 }}
      transition={slotSpring}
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
        key={reduced ? 0 : pulse}
        className="large-slot-icon"
        style={{ width: iconSize, height: iconSize }}
        initial={pulse && !reduced ? { scale: 0.86 } : false}
        animate={{ scale: 1 }}
        transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.38, bounce: 0.45 }}
      >
        {isChildFolder ? <FolderGlyph folderId={id} size={iconSize} /> : <ItemImage id={id} size={iconSize} plate />}
      </motion.div>
    </motion.div>
  );
}

function LargeLiveSlot({ item, slotSize, iconSize }: { item: DesktopItem; slotSize: number; iconSize: number }) {
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const [pulse, setPulse] = useState(0);
  const slotSpring = reduced ? { duration: 0 } : spring({ animation }, 0.3, 0.36);

  return (
    <motion.div
      layout={reduced ? false : "position"}
      className="large-slot"
      data-hit="tile"
      title={item.name}
      style={{ width: slotSize, height: slotSize }}
      initial={reduced ? false : { opacity: 0, scale: 0.72 }}
      animate={{ opacity: 1, scale: 1 }}
      whileHover={reduced ? undefined : { scale: 1.09 }}
      whileTap={reduced ? undefined : { scale: 0.86 }}
      transition={slotSpring}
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
        key={reduced ? 0 : pulse}
        className="large-slot-icon"
        style={{ width: iconSize, height: iconSize }}
        initial={pulse && !reduced ? { scale: 0.86 } : false}
        animate={{ scale: 1 }}
        transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.38, bounce: 0.45 }}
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
