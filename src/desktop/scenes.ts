import { api } from "../api";
import { clone } from "../layout/model";
import { lockedOnPath, requestUnlock } from "./locks";
import { commit, toast, useDesk } from "./store";

// 场景只启动当前分组里的程序；保存的坐标不充当启动列表。
export async function scene(id: string, save: boolean) {
  const locked = lockedOnPath(id);
  if (locked) return requestUnlock(locked, () => void scene(id, save));
  const { layout, itemMap } = useDesk.getState();
  const folder = layout.folders[id];
  if (!folder || folder.kind) return;
  const apps = new Map<string, string>();
  for (const child of folder.children) {
    const item = itemMap.get(child);
    if (!item || item.kind === "system") continue;
    const path = item.path;
    const target = /\.lnk$/i.test(path) ? (await api.shortcutTarget(path).catch(() => null))?.target : path;
    if (target && /\.exe$/i.test(target)) apps.set(target.toLowerCase(), path);
    if (apps.size >= 64) break;
  }
  if (!apps.size) return toast("请在分组里放入程序或程序快捷方式");
  const current = useDesk.getState().layout;
  if (lockedOnPath(id) || current.folders[id]?.children.join("\n") !== folder.children.join("\n")) return;
  try {
    if (save) {
      const captured = await api.sceneWindows(
        [...apps.keys()].map((path) => ({ path, bounds: null })),
        false,
      );
      if (!captured.length) return toast("请先打开分组内的应用并摆好窗口");
      const next = clone(useDesk.getState().layout);
      if (!next.folders[id]) return;
      next.folders[id].scene = captured;
      commit(next);
      return toast(`已记住 ${captured.length} 个窗口的位置和大小`);
    }
    const saved = (folder.scene ?? []).filter((a) => apps.has(a.path.toLowerCase()));
    const running = await api.sceneWindows(
      [...apps.keys()].map((path) => ({ path, bounds: null })),
      false,
    );
    const opened = new Set(running.map((a) => a.path.toLowerCase()));
    const results = await Promise.allSettled(
      [...apps].filter(([path]) => !opened.has(path)).map(([, path]) => api.openItem(path)),
    );
    const failed = results.filter((r) => r.status === "rejected").length;
    toast(`场景 · ${folder.name}　${apps.size - failed}/${apps.size} 个应用${failed ? "，部分启动失败" : ""}`);
    if (saved.length) {
      const restored = await api.sceneWindows(saved, true);
      toast(`已恢复 ${restored.length}/${saved.length} 个窗口`);
    }
  } catch {
    toast("无法读取或恢复此场景的窗口");
  }
}
