import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, ChevronRight, Ellipsis, ListChecks, NotebookPen, Plus, X } from "lucide-react";
import { cardGeometry } from "../layout/blocks";
import type { GridInfo } from "../layout/grid";
import type { Placement, WidgetData } from "../types";
import { api } from "../api";
import { beginBlockPointer } from "./dnd";
import { iconEls } from "./registry";
import { useDesk } from "./store";
import { patchWidget, widgetMenu } from "./widgetActions";
import { downloadRate, widgets } from "./tools";
import { Music } from "./Music";
import "./widgets.css";
import "./musicStudio.css";

export function Widget({ id, pl, g, moving, w }: { id: string; pl: Placement; g: GridInfo; moving: boolean; w: WidgetData }) {
  const kind = w.stack[w.index];
  const preview = useDesk((s) => s.dialog?.kind === "widget" && s.dialog.id === id ? s.dialog.preview : undefined);
  const selected = useDesk((s) => s.selection.has(id));
  const paused = useDesk(
    (s) => s.quiet.game || s.quiet.covered.includes(pl.m) || !s.settings.behavior.showIcons || (s.pages[pl.m] ?? 0) !== pl.p,
  );
  const locked = useDesk((s) => s.settings.behavior.lockLayout);
  const labels = useDesk((s) => s.settings.grid.labels);
  const { cardW: width, cardH: height, inset } = cardGeometry(g, pl, labels && (pl.h ?? 1) >= 3);
  const lastWheel = useRef(-Infinity);
  const [reverse, setReverse] = useState(false);
  const menu = () => void widgetMenu(id);
  return (
    <div
      className="fe-widget w-skin"
      data-hit=""
      data-kind={kind}
      data-stack={w.stack.length > 1}
      data-selected={selected}
      data-moving={moving}
      ref={(el) => {
        if (el) iconEls.set(id, el);
        else iconEls.delete(id);
      }}
      style={{ width, height, left: inset, top: inset, borderRadius: Math.min(34, Math.min(width, height) * 0.18 + 6) }}
      onDoubleClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (!(e.target as Element).closest("button,input,textarea,label")) beginBlockPointer(e, id, "move");
      }}
      onContextMenu={(e) => {
        e.stopPropagation();
        e.preventDefault();
        menu();
      }}
      onWheel={(e) => {
        e.stopPropagation();
        if (w.stack.length < 2 || !e.deltaY || performance.now() - lastWheel.current < 320) return;
        const body = (e.target as Element).closest(".w-scroll");
        if (body && body.scrollHeight > body.clientHeight && !e.shiftKey) return;
        lastWheel.current = performance.now();
        setReverse(e.deltaY < 0);
        patchWidget(id, { index: (w.index + Math.sign(e.deltaY) + w.stack.length) % w.stack.length }, false);
      }}
    >
      <div className="w-body" key={kind} data-reverse={reverse}>
        {kind === "clock" || kind === "calendar" ? (
          <Clock month={kind === "calendar"} paused={paused} />
        ) : kind === "system" ? (
          <Metrics paused={paused} />
        ) : kind === "note" ? (
          <Note id={id} text={w.note} />
        ) : kind === "todo" ? (
          <Tasks id={id} tasks={w.tasks} />
        ) : (
          <Music kind={kind} skin={preview ?? w.musicStyles?.[kind]} paused={paused} />
        )}
      </div>
      <button className="w-more" title={kind === "music" || kind === "cover" || kind === "lyrics" ? "音乐样式 / 堆叠 / 移除" : "添加到堆叠 / 切换 / 移除"} onClick={menu}>
        <Ellipsis size={16} />
      </button>
      {w.stack.length > 1 && (
        <div className="w-dots">
          {w.stack.map((k, index) => (
            <button
              key={k}
              title={widgets[k][0]}
              aria-pressed={index === w.index}
              onClick={() => {
                setReverse(index < w.index);
                patchWidget(id, { index }, false);
              }}
            />
          ))}
        </div>
      )}
      {!locked && (
        <button
          className="w-resize"
          title="调整大小"
          onPointerDown={(e) => {
            e.stopPropagation();
            beginBlockPointer(e, id, "resize");
          }}
        >
          <ChevronRight size={17} />
        </button>
      )}
    </div>
  );
}

function Clock({ month, paused }: { month: boolean; paused: boolean }) {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    if (paused) return;
    let timer: number;
    const tick = () => {
      set(new Date());
      timer = window.setTimeout(tick, 60010 - (Date.now() % 60000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [paused]);
  const y = now.getFullYear(),
    m = now.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const weekday = now.toLocaleDateString("zh-CN", { weekday: "short" });
  const hour = now.getHours();
  const light = hour < 6 || hour >= 19 ? "night" : hour < 8 || hour >= 17 ? "dusk" : "day";
  return !month ? (
    <div className="w-clock" data-light={light}>
      <div className="w-sky" aria-hidden="true">
        <i />
        <svg viewBox="0 0 320 120" preserveAspectRatio="none">
          <path fill="#657fba" d="M0 102Q110 76 175 38T320 13V120H0Z" />
          <path fill="#415994" d="M0 8C99 10 118 85 320 85V120H0Z" />
          <path fill="#263761" d="M0 120C110 80 222 100 320 34V120Z" />
        </svg>
      </div>
      <strong>{String(hour).padStart(2, "0")}<em>:</em><span key={now.getMinutes()}>{String(now.getMinutes()).padStart(2, "0")}</span></strong>
      <span>{m + 1}月{now.getDate()}日　{weekday}</span>
    </div>
  ) : (
    <>
      <div className="w-date">
        <b>{m + 1}月</b><strong>{now.getDate()}</strong><span>{weekday}</span>
      </div>
      <div className="w-calendar">
        {[..."一二三四五六日"].map((k) => (
          <small key={k}>{k}</small>
        ))}
        {Array.from({ length: Math.ceil((days + offset) / 7) * 7 }, (_, i) => (
          <span key={i} data-today={i - offset + 1 === now.getDate()}>
            {i >= offset && i < days + offset ? i - offset + 1 : ""}
          </span>
        ))}
      </div>
    </>
  );
}

function Meter({ label, value }: { label: string; value?: number }) {
  return (
    <div className="w-meter" role="meter" aria-label={label} aria-valuenow={value ?? 0} aria-valuetext={value == null ? "采集中" : `${value}%`}>
      <div className="w-gauge">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="45" />
          {value != null && value > 0 && <circle cx="50" cy="50" r="45" pathLength="100" strokeDasharray={`${value} 100`} />}
        </svg>
        <strong>{value ?? "—"}{value != null && <small>%</small>}</strong>
      </div>
      <span>{label}</span>
    </div>
  );
}

function Metrics({ paused }: { paused: boolean }) {
  const [data, set] = useState<{ cpu?: number; memory?: number; rates: number[] }>({ rates: [] });
  const battery = useDesk((s) => s.quiet.battery);
  useEffect(() => {
    if (paused) return;
    let prev: Awaited<ReturnType<typeof api.systemMetrics>> | undefined,
      last = 0,
      stopped = false,
      timer: number;
    const sample = async () => {
      const m = await api.systemMetrics().catch(() => null);
      if (stopped) return;
      if (m) {
        const now = performance.now();
        const cpu =
          prev && m.total > prev.total
            ? Math.min(100, Math.max(0, Math.round(100 - (100 * (m.idle - prev.idle)) / (m.total - prev.total))))
            : undefined;
        const speed = prev && now > last ? Math.max(0, ((m.bytes - prev.bytes) * 1000) / (now - last) / 1024) : undefined;
        set((old) => ({ cpu, memory: m.memory, rates: speed == null ? [] : [...old.rates.slice(-17), speed] }));
        prev = m;
        last = now;
      }
      timer = window.setTimeout(sample, battery ? 6000 : 2000);
    };
    void sample();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [paused, battery]);
  const peak = Math.max(1, ...data.rates);
  const [rate, unit] = downloadRate(data.rates.at(-1) ?? 0);
  return (
    <div className="w-metrics">
      <Meter label="CPU" value={data.cpu} />
      <Meter label="内存" value={data.memory} />
      <div className="w-speed">
        <div className="w-plot" aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <i key={i} style={{ height: `${100 * (data.rates.at(i - 18) ?? 0) / peak}%` }} />
          ))}
        </div>
        <strong>{data.rates.length ? rate : "—"}</strong>
        <span><ArrowDown size={13} /> {unit}</span>
      </div>
    </div>
  );
}

function Note({ id, text }: { id: string; text: string }) {
  const [draft, set] = useState(text);
  const pending = useRef<string | null>(null);
  useEffect(() => {
    pending.current = null;
    set(text);
  }, [text]);
  useEffect(() => {
    // 滚轮换卡和翻页卸载不一定触发 blur；只提交尚未保存的输入。
    return () => flushNote(id, pending);
  }, [id]);
  useEffect(() => {
    if (pending.current === null) return;
    const timer = setTimeout(() => flushNote(id, pending), 550);
    return () => clearTimeout(timer);
  }, [draft, id]);
  return (
    <>
      <div className="w-heading"><NotebookPen />便签</div>
      <textarea
        className="w-scroll"
        maxLength={8192}
        placeholder="记点什么…"
        value={draft}
        onChange={(e) => {
          pending.current = e.target.value === text ? null : e.target.value;
          set(e.target.value);
        }}
        onBlur={() => flushNote(id, pending)}
      />
    </>
  );
}

function flushNote(id: string, pending: { current: string | null }) {
  if (pending.current === null) return;
  const note = pending.current;
  pending.current = null;
  patchWidget(id, { note });
}

function Tasks({ id, tasks }: { id: string; tasks: WidgetData["tasks"] }) {
  const [input, set] = useState("");
  const entry = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="w-heading"><ListChecks />待办 <small>{tasks.filter((t) => !t.done).length}</small></div>
      <div className="w-scroll">
        {tasks.map((task, i) => (
          <div className="w-task" key={i}>
            <label>
              <input
                type="checkbox"
                checked={task.done}
                onChange={() => patchWidget(id, { tasks: tasks.map((t, j) => (i === j ? { ...t, done: !t.done } : t)) })}
              />
              <Check size={12} strokeWidth={3} />
              <span>{task.text}</span>
            </label>
            <button title="移除" onClick={() => patchWidget(id, { tasks: tasks.filter((_, j) => i !== j) })}>
              <X size={13} />
            </button>
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!input.trim()) entry.current?.focus();
          if (input.trim() && tasks.length < 100) {
            patchWidget(id, { tasks: [...tasks, { text: input.trim(), done: false }] });
            set("");
            // 单行卡编辑时会收起列表，提交后让出空间；常规卡可连续输入。
            if (!e.currentTarget.previousElementSibling?.getClientRects().length) entry.current?.blur();
          }
        }}
      >
        <input
          ref={entry}
          placeholder="添加待办"
          disabled={tasks.length >= 100}
          maxLength={256}
          value={input}
          onChange={(e) => set(e.target.value)}
        />
        <button title="添加" disabled={tasks.length >= 100}>
          <Plus size={16} />
        </button>
      </form>
    </>
  );
}
