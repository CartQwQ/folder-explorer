import { api } from "../api";
import { primaryGrid } from "../layout/grid";
import { createHeadingAt, removeHeading, setHeading } from "../layout/model";
import { musicKinds, musicStyles, widgetKinds, type Placement, type WidgetData, type WidgetKind } from "../types";
import { commit, replaceLayout, setPage, toast, useDesk } from "./store";
import { widgets } from "./tools";

export function addWidget(kind: WidgetKind, at?: Placement) {
  const { layout, grids, pages, settings } = useDesk.getState();
  if (settings.behavior.lockLayout) return toast("请先解锁桌面布局");
  const g = primaryGrid(grids);
  if (!g || !widgetKinds.includes(kind)) return;
  const [text, w, h] = widgets[kind];
  const { layout: next, headingId } = createHeadingAt(
    layout,
    grids,
    {
      text,
      widget: { stack: [kind], index: 0, note: "", tasks: [] },
    },
    { ...(at ?? { m: g.monitorId, p: pages[g.monitorId] ?? 0, c: 0, r: 0 }), w, h },
  );
  commit(next);
  const p = next.placements[headingId];
  setPage(p.m, p.p);
  useDesk.setState({ selection: new Set([headingId]) });
  return headingId;
}

export function patchWidget(id: string, patch: Partial<WidgetData>, history = true) {
  const { layout } = useDesk.getState();
  const w = layout.headings[id]?.widget;
  if (!w) return;
  const next = setHeading(layout, id, { widget: { ...w, ...patch } });
  if (history) commit(next);
  else replaceLayout(next);
}

export async function widgetMenu(id?: string, at?: Placement) {
  if (id) {
    const { layout, dialog } = useDesk.getState();
    if (!dialog && layout.headings[id]?.widget) useDesk.setState({ dialog: { kind: "widget", id } });
    return;
  }
  const options = widgetKinds.map(k => ({ id: k, text: `${widgets[k][0]}    ${widgets[k][1]}×${widgets[k][2]}` }));
  const pick = await api.nativeMenu(options, null);
  const kind = widgetKinds.find(k => k === pick);
  if (kind) addWidget(kind, at);
}

export function applyWidgetChoice(id: string, pick: string) {
  const { layout, settings } = useDesk.getState();
  const w = layout.headings[id]?.widget;
  if (!w) return;
  const locked = settings.behavior.lockLayout;
  const music = musicKinds.find(k => k === w.stack[w.index]);
  const skin = musicStyles.find(s => pick === `skin:${s}`);
  const kind = widgetKinds.find(k => k === pick);
  if (skin && music) {
    if ((w.musicStyles?.[music] ?? "classic") !== skin)
      patchWidget(id, { musicStyles: { ...w.musicStyles, [music]: skin } });
  } else if (pick === "remove" && !locked) commit(removeHeading(layout, id));
  else if (pick === "pop" && !locked && w.stack.length > 1) {
    patchWidget(id, { stack: w.stack.filter((_, i) => i !== w.index), index: Math.max(0, w.index - 1) });
  } else if (kind) {
    const index = w.stack.indexOf(kind);
    if (index >= 0 && index !== w.index) patchWidget(id, { index }, false);
    else if (index < 0 && !locked) patchWidget(id, { stack: [...w.stack, kind], index: w.stack.length });
  }
}
