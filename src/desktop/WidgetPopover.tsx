import { motion, useIsPresent } from "motion/react";
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from "react";
import {
  Activity, CalendarDays, Check, CircleMinus, Clock3, Disc3, Layers, ListChecks, LockKeyhole,
  Mic2, Music2, NotebookPen, Pause, Plus, Trash2, X,
} from "lucide-react";
import { musicKinds, musicStyles, widgetKinds, type MusicStyle } from "../types";
import { useDialogFocus } from "../ui/dialog";
import { spring, tween } from "../settings";
import { iconEls } from "./registry";
import { useDesk, useReducedMotion } from "./store";
import { widgets } from "./tools";
import { applyWidgetChoice } from "./widgetActions";
import "./widgetPopover.css";

const labels = { sea: "落日玻璃", orbit: "星环黑胶", mist: "浮光歌词", classic: "原版" };
const glyphs = {
  clock: Clock3, calendar: CalendarDays, music: Music2, cover: Disc3, lyrics: Mic2,
  system: Activity, note: NotebookPen, todo: ListChecks,
};

// 缩略图只画轮廓，预览时复用桌面卡片的媒体会话和频谱。
function Sample({ skin }: { skin: MusicStyle }) {
  return (
    <span className="cp-art" data-skin={skin} aria-hidden>
      <i />
      {skin === "sea" && <span><Pause size={8} fill="white" /></span>}
      {skin === "mist" && (
        <svg viewBox="0 0 80 22" preserveAspectRatio="none">
          {[0, 1, 2, 3, 4, 5].map(n => <path key={n} d={`M0 ${n+5} Q18 ${25-n*3} 39 11 T80 ${n+12}`} />)}
        </svg>
      )}
      {skin === "classic" && <span><Pause size={10} fill="white" /></span>}
    </span>
  );
}

function close() {
  if (useDesk.getState().dialog?.kind === "widget") useDesk.setState({ dialog: null });
}

function previewStyle(id: string, preview?: MusicStyle) {
  const { dialog } = useDesk.getState();
  if (dialog?.kind === "widget" && dialog.id === id && dialog.preview !== preview)
    useDesk.setState({ dialog: { ...dialog, preview } });
}

function arrows(e: KeyboardEvent<HTMLDivElement>) {
  const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 } as Record<string, number>)[e.key];
  if (!step) return;
  const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button"));
  let i = buttons.indexOf(e.target as HTMLButtonElement);
  if (i < 0) return;
  e.preventDefault();
  for (let n = 0; n < buttons.length; n++) {
    i = (i + step + buttons.length) % buttons.length;
    if (!buttons[i].disabled) {
      buttons[i].focus();
      return;
    }
  }
}

export function WidgetPopover({ id }: { id: string }) {
  const box = useRef<HTMLDivElement>(null);
  const active = useIsPresent();
  const reduced = useReducedMotion();
  const settings = useDesk(s => s.settings);
  const w = useDesk(s => s.layout.headings[id]?.widget);
  const pl = useDesk(s => s.layout.placements[id]);
  const grid = useDesk(s => pl && s.grids[pl.m]);
  const visible = useDesk(s => pl && (s.pages[pl.m] ?? 0) === pl.p && s.settings.behavior.showIcons);
  const kind = w?.stack[w.index];
  const music = musicKinds.find(k => k === kind);
  const skin = music && (w?.musicStyles?.[music] ?? "classic");
  const locked = settings.behavior.lockLayout;

  useLayoutEffect(() => {
    if (!active) return;
    const el = box.current;
    const card = iconEls.get(id);
    if (!grid || !el || !card || !visible || !kind) {
      close();
      return;
    }
    const place = () => {
      const rect = card.getBoundingClientRect();
      const left = grid.left + grid.workLeft + 10, top = grid.top + grid.workTop + 10;
      const right = left + grid.workWidth - 20, bottom = top + grid.workHeight - 20;
      const width = el.offsetWidth, height = el.offsetHeight;
      const spaceRight = right - rect.right, spaceLeft = rect.left - left;
      const after = spaceRight >= width + 14 || (spaceLeft < width + 14 && spaceRight >= spaceLeft);
      let x = after ? rect.right + 14 : rect.left - width - 14;
      let y = rect.top + (rect.height - height) / 2;
      let origin = after ? "left center" : "right center";
      if (Math.max(spaceLeft, spaceRight) < width + 14 && Math.max(bottom - rect.bottom, rect.top - top) >= height + 14) {
        const below = bottom - rect.bottom >= height + 14;
        x = rect.left + (rect.width - width) / 2;
        y = below ? rect.bottom + 14 : rect.top - height - 14;
        origin = below ? "center top" : "center bottom";
      }
      el.style.left = `${Math.round(Math.max(left, Math.min(x, right - width)))}px`;
      el.style.top = `${Math.round(Math.max(top, Math.min(y, bottom - height)))}px`;
      el.style.transformOrigin = origin;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(el);
    observer.observe(card);
    el.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [active, grid, id, kind, visible]);
  useDialogFocus(box, active);
  useEffect(() => {
    if (!active) return;
    window.addEventListener("blur", close);
    return () => window.removeEventListener("blur", close);
  }, [active]);

  if (!w || !kind || !grid) return null;
  const choose = (pick: string) => {
    if (!active) return;
    close();
    applyWidgetChoice(id, pick);
  };
  return (
    <div className="cp-layer" data-hit="" onPointerDown={e => {
      e.stopPropagation();
      if (e.target === e.currentTarget) close();
    }} onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }} onWheel={e => e.stopPropagation()}>
      <motion.div className="card-pop" ref={box} role="dialog" aria-modal="true" aria-label={`${widgets[kind][0]}设置`}
        style={{ maxWidth: grid.workWidth - 20, maxHeight: grid.workHeight - 20, pointerEvents: active ? "auto" : "none" }}
        initial={{ opacity: 0, scale: .93 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: .96 }}
        transition={reduced ? { duration: 0 } : active ? spring(settings, .31, .15) : tween(settings, .12)}
        onKeyDown={e => e.stopPropagation()}>
        <header>
          <strong>{music ? "音乐样式" : widgets[kind][0]}</strong>
          {music && <small>{widgets[kind][0]}</small>}
          <button aria-label="关闭" onClick={close}><X size={15} /></button>
        </header>
        {music && <div className="cp-skins" onKeyDown={arrows} onPointerLeave={() => previewStyle(id)}>
          {musicStyles.map(s => (
            <button key={s} aria-pressed={skin === s} onClick={() => choose(`skin:${s}`)}
              onPointerEnter={e => { if (e.pointerType !== "touch") previewStyle(id, s); }}
              onFocus={e => { if (e.currentTarget.matches(":focus-visible")) previewStyle(id, s); }}
              onBlur={() => previewStyle(id)}>
              <Sample skin={s} />
              {labels[s]}
              {skin === s && <span className="cp-tick"><Check size={11} strokeWidth={3} /></span>}
            </button>
          ))}
        </div>}
        <div className="cp-label"><Layers size={14} />卡片堆叠
          <small>{locked ? <><LockKeyhole size={12} /> 已锁定</> : "点击切换或添加"}</small>
        </div>
        <div className="cp-stack" onKeyDown={arrows}>
          {widgetKinds.map(k => {
            const Icon = glyphs[k];
            const exists = w.stack.includes(k);
            return (
              <button key={k} data-kind={k} disabled={locked && !exists} aria-pressed={kind === k}
                title={`${exists ? "切换到" : "添加到堆叠"} · ${widgets[k][0]}`} onClick={() => choose(k)}>
                <span><Icon size={19} strokeWidth={1.85} />{exists ? <Check size={10} /> : <Plus size={10} />}</span>
                {widgets[k][0]}
              </button>
            );
          })}
        </div>
        <footer>
          {w.stack.length > 1 && <button disabled={locked} onClick={() => choose("pop")}><CircleMinus size={15} />移除当前卡片</button>}
          <button disabled={locked} onClick={() => choose("remove")}><Trash2 size={15} />{w.stack.length > 1 ? "移除整个组件" : "移除组件"}</button>
        </footer>
      </motion.div>
    </div>
  );
}
