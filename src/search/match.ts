import { pinyin } from "pinyin-pro";

export const fold = (s: string) =>
  s.normalize("NFKD").toLowerCase().replace(/ı/g, "i").replace(/[\u0300-\u036f]/g, "");

// 桌面与搜索窗口各自缓存常用名称，避免每次输入都重算多音字。
const readings = new Map<string, { full: string; initials: string; starts: number[] }>();

function reading(name: string) {
  const cached = readings.get(name);
  if (cached) return cached;
  const parts = pinyin(name, { type: "all", toneType: "none", nonZh: "consecutive" });
  let full = "";
  let initials = "";
  const starts: number[] = [];
  for (const part of parts) {
    const text = fold(part.result).replace(/[\s\-_.()]+/g, "");
    if (!text) continue;
    starts.push(full.length);
    full += text;
    // QQ音乐 → qqyy，保留非汉字片段。
    initials += part.isZh ? text[0] : text;
  }
  const result = { full, initials, starts };
  if (readings.size >= 2048) readings.delete(readings.keys().next().value!);
  readings.set(name, result);
  return result;
}

function score(n: string, q: string): number {
  if (!q) return 1;
  if (n === q) return 1000;
  const length = Math.min(n.length, 99);
  if (n.startsWith(q)) return 800 - length;
  const words = n.split(/[\s\-_.()]+/);
  if (words.some((w) => w.startsWith(q))) return 600 - length;
  const i = n.indexOf(q);
  if (i >= 0) return 400 - Math.min(i, 99);
  const initials = words.filter(Boolean).map((w) => w[0]).join("");
  if (q.length >= 2 && initials.startsWith(q)) return 300 - length;
  if (/^[a-z0-9]+$/.test(q) && /\p{Script=Han}/u.test(n)) {
    const py = reading(n);
    if (py.full === q || py.initials === q) return 290;
    if (py.full.startsWith(q) || py.initials.startsWith(q)) return 260 - Math.min(length, 40);
    if (q.length >= 2 && (py.initials.includes(q) || py.starts.some((i) => py.full.startsWith(q, i)))) return 180;
  }
  // 英文跳字只作兜底；连续命中、缩写和拼音优先。限制跨度，避免长路径误匹配。
  if (/^[a-z0-9]{3,32}$/.test(q)) {
    let cursor=0,penalty=0;
    for(const ch of q) {
      const found=n.indexOf(ch,cursor);
      if(found<0 || found-cursor>12) return -1;
      penalty+=(found-cursor)*3;
      cursor=found+1;
    }
    return Math.max(1,145-penalty-length);
  }
  return -1;
}

/** 查询已归一化。多个词必须全部命中，按最弱的一项排序。 */
export function scoreWords(name: string, q: string): number {
  const n = fold(name);
  const s = score(n, q);
  if (s >= 0 || !/\s/.test(q)) return s;
  let min = Infinity;
  for (const w of q.split(/\s+/).filter(Boolean)) {
    const v = score(n, w);
    if (v < 0) return -1;
    min = Math.min(min, v);
  }
  return min - 100;
}

export function best<T>(list: T[], q: string, nameOf: (x: T) => string, max = list.length, keepAll = false): T[] {
  return list
    .map((x) => ({ x, s: scoreWords(nameOf(x), q) }))
    .filter((r) => keepAll || r.s >= 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((r) => r.x);
}
