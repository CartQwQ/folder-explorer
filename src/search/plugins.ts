// 关键词插件返回纯文本。回车沿用计算器的复制流程。
type Plugin = { name: string; run: (input: string) => string | null };
const units: Record<string, [string, number, string]> = {
  ms: ["time", 1, "ms"],
  s: ["time", 1000, "s"],
  min: ["time", 60000, "min"],
  h: ["time", 3600000, "h"],
  b: ["size", 1, "B"],
  kib: ["size", 1024, "KiB"],
  mib: ["size", 1024 ** 2, "MiB"],
  gib: ["size", 1024 ** 3, "GiB"],
  kb: ["size", 1000, "KB"],
  mb: ["size", 1e6, "MB"],
  gb: ["size", 1e9, "GB"],
  mm: ["length", 1, "mm"],
  cm: ["length", 10, "cm"],
  m: ["length", 1000, "m"],
  in: ["length", 25.4, "in"],
};
const compact = (v: number) => Number(v.toPrecision(10));
export const plugins: Record<string, Plugin> = {
  bpm: {
    name: "每拍时长",
    run(input) {
      const bpm = Number(input);
      return bpm > 0 && bpm <= 1e5 && Number.isFinite(60000 / bpm) ? `${compact(60000 / bpm)} ms` : null;
    },
  },
  time: {
    name: "Unix 时间戳 · UTC",
    run(input) {
      if (!/^(?:\d{10}|\d{13})$/.test(input)) return null;
      return new Date(Number(input) * (input.length === 10 ? 1000 : 1)).toISOString();
    },
  },
  unit: {
    name: "单位换算",
    run(input) {
      const parts = /^(\d+(?:\.\d+)?)\s*([a-z]+)\s+(?:to|转)\s*([a-z]+)$/.exec(input.toLowerCase());
      if (!parts) return null;
      const from = units[parts[2]],
        to = units[parts[3]];
      if (!Array.isArray(from) || !Array.isArray(to) || from[0] !== to[0]) return null;
      const v = (Number(parts[1]) * from[1]) / to[1];
      return Number.isFinite(v) ? `${compact(v)} ${to[2]}` : null;
    },
  },
};

export function queryPlugin(query: string) {
  const m = /^([a-z]+)\s+(.+)$/i.exec(query.trim());
  if (!m) return null;
  const key = m[1].toLowerCase();
  if (!Object.hasOwn(plugins, key)) return null;
  const plugin = plugins[key];
  const value = plugin.run(m[2]);
  return value ? { name: plugin.name, value } : null;
}
