import type { Settings } from "../types";

// 所有窗口共用同一个动效时钟。
export function applyMotion(settings: unknown) {
  const a = (settings as Partial<Settings> | null)?.animation;
  const root = document.documentElement;
  const speed = typeof a?.speed === "number" ? Math.max(0.25, Math.min(3, a.speed)) : 1;
  root.style.setProperty("--ui-speed", String(speed));
  root.toggleAttribute("data-reduced", a?.reduceMotion === true);
}
