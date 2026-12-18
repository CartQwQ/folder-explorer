import { expect, it } from "vitest";
import { normalizeLayout } from "../layout/model";
import { lyrics, activeLine, sector, visibleRows, playbackTime, downloadRate } from "./tools";

it("堆叠的音乐卡分别记住外观，丢弃无效样式", () => {
  const widget = {
    stack: ["cover", "lyrics", "music", "clock"], index: 2,
    musicStyles: { cover: "orbit", music: "sea", lyrics: "mist", clock: "mist" },
  };
  const layout = normalizeLayout({ headings: { "h:a": { widget } } });
  expect(normalizeLayout(layout).headings["h:a"].widget?.musicStyles).toEqual({
    cover: "orbit", music: "sea", lyrics: "mist",
  });
  widget.musicStyles.cover = "bad";
  expect(normalizeLayout({ headings: { "h:a": { widget } } }).headings["h:a"].widget?.musicStyles?.cover).toBeUndefined();
});

it("播放时间按毫秒取整，长音轨保留小时，下载速度的单位随量级变化", () => {
  expect([0, 59999, 82500, 3601000].map(playbackTime)).toEqual(["0:00", "0:59", "1:22", "1:00:01"]);
  expect([0, 512, 1536, 1024 * 2048].map(downloadRate)).toEqual([
    ["0", "KB/s"], ["512", "KB/s"], ["1.5", "MB/s"], ["2.0", "GB/s"],
  ]);
});

it("组件堆叠、待办和便签往返布局，过滤失效卡片", () => {
  const widget = { stack: ["clock", "todo", "clock", "other"], index: 5, note: "音乐", tasks: [{ text: "制谱", done: true }] };
  const l = normalizeLayout({ headings: { "h:a": { widget } } });
  expect(normalizeLayout(l).headings["h:a"].widget).toEqual({ ...widget, stack: ["clock", "todo"], index: 1 });
});

it("识别重复时间、偏移和增强 LRC 的逐字时间", () => {
  const lines = lyrics("[offset:100]\n[00:04][00:08]再见\n[00:01.10]<00:01.10>你<00:01.55>好");
  expect(lines.map((l) => l.at)).toEqual([1000, 3900, 7900]);
  expect(lines[0].words[1]).toEqual({ at: 1450, text: "好" });
  expect(activeLine(lines, 999)).toBe(-1);
  expect(activeLine(lines, 3900)).toBe(1);
});

it("环形手势有中心死区，右下对应下一首，正下对应播放", () => {
  expect([sector(5, 5), sector(0, -80), sector(80, 0), sector(-80, 0)]).toEqual([-1, 0, 2, 6]);
  expect([sector(70, 70), sector(0, 80)]).toEqual([3, 4]);
});

it("虚拟列表保留滚动边界，最后一行及筛选缩短后仍可见", () => {
  const [start, end] = visibleRows(2000, 5, 100, 500, 38000);
  expect(start).toBeLessThanOrEqual(1900);
  expect(end).toBeGreaterThanOrEqual(1925);
  expect(end - start).toBeLessThan(60);
  expect(visibleRows(12, 5, 100, 500, 38000)).toEqual([0, 12]);
  expect(visibleRows(1998, 5, 100, 500, 39800)[1]).toBe(1998);
});
