import type { WidgetKind } from "../types";
import { t } from "../i18n";

export const widgets: Record<WidgetKind, [string, number, number]> = {
  clock: [t.tools.names.clock, 2, 2],
  calendar: [t.tools.names.calendar, 3, 3],
  music: [t.tools.names.music, 2, 1],
  cover: [t.tools.names.cover, 2, 2],
  lyrics: [t.tools.names.lyrics, 3, 2],
  system: [t.tools.names.system, 3, 1],
  note: [t.tools.names.note, 3, 3],
  todo: [t.tools.names.todo, 3, 3],
};

export function playbackTime(ms: number) {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  const minutes = Math.floor(seconds / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${minutes < 60 ? minutes : `${Math.floor(minutes / 60)}:${pad(minutes % 60)}`}:${pad(seconds % 60)}`;
}

export function downloadRate(kib: number) {
  const unit = kib >= 1024 ** 2 ? 2 : kib >= 1024 ? 1 : 0;
  const value = kib / 1024 ** unit;
  return [value.toFixed(unit && value < 100 ? 1 : 0), ["KB/s", "MB/s", "GB/s"][unit]];
}

type Word = { at: number; text: string };
type Line = { at: number; words: Word[] };

/** 标准 LRC 仅提供行时间，增强 LRC 的 <mm:ss.xx> 保留真实逐字时间。 */
export function lyrics(input: string): Line[] {
  const offset = Number(/\[offset:([+-]?\d+)\]/i.exec(input)?.[1] ?? 0);
  const lines: Line[] = [];
  const stamp = (m: RegExpMatchArray) => Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000) - offset;
  for (const row of input.split(/\r?\n/)) {
    const marks = [...row.matchAll(/\[(\d+):(\d{1,2}(?:\.\d+)?)\]/g)];
    if (!marks.length) continue;
    const body = row.slice(marks.at(-1)!.index! + marks.at(-1)![0].length).trim();
    const parts = [...body.matchAll(/<(\d+):(\d{1,2}(?:\.\d+)?)>([^<]*)/g)];
    for (const m of marks) {
      const at = stamp(m);
      const words = parts.length ? parts.map((p) => ({ at: stamp(p) + at - stamp(marks[0]), text: p[3] })) : [{ at, text: body }];
      if (parts[0]?.index) words.unshift({ at, text: body.slice(0, parts[0].index) });
      lines.push({ at, words });
    }
  }
  return lines.sort((a, b) => a.at - b.at);
}

export function activeLine(lines: Line[], ms: number) {
  let lo = 0,
    hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].at <= ms) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

export function visibleRows(count: number, cols: number, cellH: number, height: number, top: number): [number, number] {
  if (count <= 80) return [0, count];
  const rows = Math.ceil(height / cellH);
  const first = Math.min(Math.max(0, Math.ceil(count / cols) - rows), Math.floor(top / cellH));
  return [Math.max(0, first - 2) * cols, Math.min(count, (first + rows + 3) * cols)];
}

export function sector(x: number, y: number) {
  return Math.hypot(x, y) < 28 ? -1 : (Math.round((Math.atan2(x, -y) * 4) / Math.PI) + 8) % 8;
}
