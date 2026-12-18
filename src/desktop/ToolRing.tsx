import { useEffect, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Boxes, FolderPlus, Search, Settings, Music2, Undo2, LayoutGrid, SkipForward } from "lucide-react";
import { api } from "../api";
import { gridAt } from "../layout/grid";
import { cellAtWindowPoint, newEmptyFolder, undo } from "./actions";
import { isDragging, useDrag } from "./dnd";
import { isPanelOpen, useDesk, useReducedMotion } from "./store";
import { sector } from "./tools";
import { widgetMenu } from "./widgetActions";
import { mediaAction } from "./Music";
import "./ring.css";

const names = ["搜索", "新分组", "小组件", "下一首", "播放", "撤销", "命令", "设置"];
const icons = [Search, FolderPlus, LayoutGrid, SkipForward, Music2, Undo2, Boxes, Settings];
export function ToolRing() {
  const [ring, set] = useState<{ x: number; y: number; index: number } | null>(null);
  const reduced = useReducedMotion();
  const speed = useDesk((s) => s.settings.animation.speed);
  const tint = useDesk((s) => s.settings.wallpaper.accentFromWallpaper);
  const busy = useDrag((s) => !!(s.drag || s.block || s.external));
  useEffect(() => {
    document.documentElement.toggleAttribute("data-busy", busy);
    return () => document.documentElement.removeAttribute("data-busy");
  }, [busy]);
  useEffect(() => {
    if (!tint || reduced) return;
    const glow = document.createElement("div");
    glow.className = "fe-glow";
    document.querySelector(".monitor")?.before(glow);
    const flash = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest("[data-hit]")) return;
      glow.style.left = `${e.clientX}px`;
      glow.style.top = `${e.clientY}px`;
      glow.animate(
        [
          { opacity: 0.55, transform: "scale(.1)" },
          { opacity: 0, transform: "scale(1)" },
        ],
        { duration: 650, easing: "ease-out" },
      );
    };
    window.addEventListener("pointerdown", flash);
    return () => {
      glow.remove();
      window.removeEventListener("pointerdown", flash);
    };
  }, [tint, reduced]);
  useEffect(() => {
    let origin: PointerEvent | null = null;
    const cancel = () => {
      origin = null;
      set(null);
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 1 || (e.target as Element).closest("[data-hit],button,input,textarea")) return;
      const st = useDesk.getState();
      if (isPanelOpen(st.panel) || st.dialog || st.rename || isDragging() || st.quiet.game) return;
      const g = gridAt(st.grids, e.clientX, e.clientY);
      if (!g) return;
      e.preventDefault();
      origin = e;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      set({
        x: Math.max(g.left + 130, Math.min(g.left + g.width - 130, e.clientX)),
        y: Math.max(g.top + 130, Math.min(g.top + g.height - 130, e.clientY)),
        index: -1,
      });
    };
    const move = (e: PointerEvent) => {
      if (origin?.pointerId !== e.pointerId) return;
      const index = sector(e.clientX - origin.clientX, e.clientY - origin.clientY);
      set((old) => (old && old.index !== index ? { ...old, index } : old));
    };
    const up = (e: PointerEvent) => {
      if (origin?.pointerId !== e.pointerId) return;
      const { clientX: x, clientY: y } = origin;
      const index = sector(e.clientX - x, e.clientY - y);
      cancel();
      const at = cellAtWindowPoint(x, y);
      switch (index) {
        case 0:
          void api.showSearch();
          break;
        case 1:
          newEmptyFolder(at);
          break;
        case 2:
          void widgetMenu(undefined, at ?? undefined);
          break;
        case 3:
          void mediaAction("next");
          break;
        case 4:
          void mediaAction("toggle");
          break;
        case 5:
          void undo();
          break;
        case 6:
          void api.showSearch(">");
          break;
        case 7:
          void api.openSettingsWindow();
          break;
      }
    };
    const escape = (e: KeyboardEvent) => {
      if (origin && e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    };
    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", escape, true);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", escape, true);
      window.removeEventListener("blur", cancel);
    };
  }, []);
  return (
      <AnimatePresence>
        {ring && (
          <motion.div className="fe-ring" style={{ left: ring.x, top: ring.y }}
            initial={{ opacity: 0, scale: .8 }} animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: .88, transition: { duration: reduced ? 0 : .11 / speed } }}
            transition={{ duration: reduced ? 0 : .2 / speed, ease: [.18, .8, .21, 1] }}>
            <b key={ring.index}>{names[ring.index] ?? "取消"}</b>
            {icons.map((Icon, i) => {
              const dx = 84 * Math.sin((i * Math.PI) / 4);
              const dy = -84 * Math.cos((i * Math.PI) / 4);
              return (
                <div key={i} data-lit={i === ring.index}
                  style={{ left: 120 + dx, top: 120 + dy, "--petal-x": `${-dx * .4}px`, "--petal-y": `${-dy * .4}px` } as CSSProperties}>
                  <Icon size={19} />
                  {names[i]}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
  );
}
