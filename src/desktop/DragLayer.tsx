import { motion, useSpring, useTransform, useVelocity, type MotionValue } from "motion/react";
import { useLayoutEffect, useRef } from "react";
import { useShallow } from "zustand/react/shallow";
import { isFolderId } from "../layout/model";
import { blockGhost, ghost, isMergeTarget, liftScale, marqueeBox, useDrag } from "./dnd";
import { displayName, useAnimation, useDesk, useReducedMotion } from "./store";
import { coloros, couiSpring } from "./colorosMotion";
import { iconEls } from "./registry";
import { isLarge } from "../layout/blocks";
import { FolderGlyph, ItemImage } from "./Tile";
import { ICON_TOP } from "../layout/grid";

export function DragLayer() {
  // not the whole drag: a new target re-renders the ghost only when the target's kind changes
  const drag = useDrag(
    useShallow((d) =>
      d.drag ? { ids: d.drag.ids, primary: d.drag.primary, cellW: d.drag.cellW, size: d.drag.size, kind: d.drag.target?.kind } : null,
    ),
  );
  const marquee = useDrag((d) => d.marquee);
  const moving = useDrag((d) => d.block?.mode === "move" ? d.block.id : null);
  const large = useDesk((s) => moving && (isLarge(s.layout, moving) || !!s.layout.headings[moving]?.widget));
  const labels = useDesk((s) => s.settings.grid.labels);
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const tilt = useDragTilt(ghost.x, 4);
  const x = useTransform(ghost.x, (v) => v - ghost.offX);
  const y = useTransform(ghost.y, (v) => v - ghost.offY);

  const cellW = drag?.cellW ?? 0;
  const size = drag?.size ?? 0;
  const kind = drag?.kind;
  // the target tile shows what happens ("<App> ile aç" for an app): the ghost shrinks, no label
  const merging = isMergeTarget(kind);

  return (
    <>
      {moving && large && <CardGhost id={moving} />}
      {marquee && <motion.div className="marquee" style={marqueeBox} />}
      {drag && (
        <div className="drag-layer">
          <motion.div className="drag-ghost" style={{ x, y, width: cellW }}>
            <motion.div
              initial={reduced ? false : { scale: 0.94 }}
              animate={{ scale: reduced ? 1 : merging ? liftScale.merge : liftScale.icon }}
              transition={reduced ? { duration: 0 } : couiSpring({ animation }, 0.31, 0.32)}
              style={{
                display: "flex", flexDirection: "column", alignItems: "center",
                transformOrigin: `50% ${ICON_TOP + size / 2}px`, rotate: reduced ? 0 : tilt,
              }}
            >
              <div style={{ position: "relative", width: size, height: size, marginTop: ICON_TOP }}>
                {drag.ids.slice(1, 3).map((id, i) => (
                  <div
                    key={id}
                    style={{
                      position: "absolute",
                      inset: 0,
                      transform: `translate(${(i + 1) * 5}px, ${(i + 1) * 4}px) rotate(${(i + 1) * 4}deg)`,
                      opacity: 0.7,
                    }}
                  >
                    <GhostImage id={id} size={size} />
                  </div>
                ))}
                <div style={{ position: "absolute", inset: 0, filter: "drop-shadow(0 10px 18px rgba(0,0,0,.35))" }}>
                  <GhostImage id={drag.primary} size={size} />
                </div>
                {drag.ids.length > 1 && <div className="drag-badge">{drag.ids.length}</div>}
              </div>
              {labels && (
                <motion.div className="tile-label" style={{ WebkitLineClamp: 2 }}
                  initial={false} animate={{ opacity: merging ? 0 : 0.95, y: merging && !reduced ? -5 : 0 }}
                  transition={reduced ? { duration: 0 } : coloros.dragHover({ animation })}>
                  {displayName(drag.primary)}
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        </div>
      )}
    </>
  );
}

// 位移直接跟随指针，仅倾角带惯性。停下时速度归零，卡片自然回正。
function useDragTilt(x: MotionValue<number>, max: number) {
  const speed = useVelocity(x);
  const angle = useTransform(speed, [-1600, 0, 1600], [-max, 0, max]);
  return useSpring(angle, { stiffness: 360, damping: 27 });
}

function CardGhost({ id }: { id: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const animation = useAnimation();
  const reduced = useReducedMotion();
  const tilt = useDragTilt(blockGhost.x, 1.8);
  useLayoutEffect(() => {
    // 只复制当前页的可见内容，不注册第二套图标、手势或分页状态。
    const host = ref.current;
    const card = iconEls.get(id);
    if (!host || !card) return;
    const copy = card.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-moving");
    copy.querySelectorAll(".large-expand-btn, .large-resize-arc, .jiggle-badge").forEach((node) => node.remove());
    copy.style.transform = "none";
    host.style.left = `${card.parentElement?.offsetLeft ?? 0}px`;
    host.style.top = `${card.parentElement?.offsetTop ?? 0}px`;
    host.style.width = `${card.offsetWidth}px`;
    host.style.borderRadius = card.style.borderRadius;
    host.replaceChildren(copy);
    return () => host.replaceChildren();
  }, [id]);
  return (
    <div className="drag-layer" inert aria-hidden="true">
      <motion.div className="drag-ghost" style={{ x: blockGhost.x, y: blockGhost.y }}>
        <motion.div
          ref={ref}
          className="card-ghost"
          initial={reduced ? false : { scale: 1 }}
          animate={{ scale: reduced ? 1 : liftScale.card }}
          style={{ rotate: reduced ? 0 : tilt }}
          transition={reduced ? { duration: 0 } : couiSpring({ animation }, 0.28, 0.34)}
        />
      </motion.div>
    </div>
  );
}

export function DropSlot({ x, y, size }: { x: number; y: number; size: number }) {
  const animation = useAnimation();
  const reduced = useReducedMotion();
  return (
    <motion.div
      aria-hidden="true"
      className="drop-slot"
      style={{ width: size, height: size }}
      initial={reduced ? false : { x, y, scale: 0.75, opacity: 0 }}
      animate={{ x, y, scale: 1, opacity: 1 }}
      transition={reduced ? { duration: 0 } : coloros.dragHover({ animation })}
    />
  );
}

function GhostImage({ id, size }: { id: string; size: number }) {
  return (
    <div style={{ width: size, height: size, display: "grid", placeItems: "center" }} className="tile-icon">
      {isFolderId(id) ? <FolderGlyph folderId={id} size={size} /> : <ItemImage id={id} size={size} plate />}
    </div>
  );
}
