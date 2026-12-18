import { dominantColor } from "../visual";
import { create } from "zustand";
import { useDesk } from "./store";

export type Palette = { accent: string; zones: { tint: string; light: boolean }[] };
export const usePalettes = create<Record<string, Palette | undefined>>(() => ({}));

export async function paletteOf(colors: string[], seed = colors[4]): Promise<Palette> {
  const { Hct, argbFromHex, hexFromArgb, TonalPalette } = await import("@material/material-color-utilities");
  const base = Hct.fromInt(argbFromHex(seed));
  const scale = TonalPalette.fromHueAndChroma(base.hue, Math.max(32, base.chroma));
  return {
    accent: hexFromArgb(scale.tone(58)),
    zones: colors.map((color) => {
      const h = Hct.fromInt(argbFromHex(color));
      const tint = Hct.from(h.chroma < 9 ? base.hue : h.hue, Math.min(36, Math.max(14, h.chroma)), h.tone > 66 ? 76 : 40);
      return { tint: hexFromArgb(tint.toInt()), light: h.tone > 70 };
    }),
  };
}

export async function imagePalette(url: string): Promise<Palette | null> {
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = 48;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 48, 48);
    const px = ctx.getImageData(0, 0, 48, 48).data;
    const zones = Array.from({ length: 9 }, (_, i) => {
      const sums = [0, 0, 0];
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const offset = ((Math.floor(i / 3) * 16 + y) * 48 + (i % 3) * 16 + x) * 4;
          for (let j = 0; j < 3; j++) sums[j] += px[offset + j];
        }
      return (
        "#" +
        sums
          .map((s) =>
            Math.round(s / 256)
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
      );
    });
    return await paletteOf(zones, dominantColor(px) ?? zones[4]);
  } catch {
    return null;
  }
}

export function useZone(id: string) {
  const pl = useDesk((s) => (s.settings.wallpaper.accentFromWallpaper ? s.layout.placements[id] : undefined));
  const grid = useDesk((s) => (pl ? s.grids[pl.m] : undefined));
  const auto = useDesk((s) => !s.settings.labels.color && !s.settings.transparency.labelBg);
  const zone = usePalettes((p) => {
    if (!pl || !grid) return;
    const x = Math.min(2, Math.floor(((pl.c + (pl.w ?? 1) / 2) * 3) / grid.cols));
    const y = Math.min(2, Math.floor(((pl.r + (pl.h ?? 1) / 2) * 3) / grid.rows));
    return p[`${pl.m}:${pl.p}`]?.zones[3 * y + x];
  });
  return zone
    ? {
        "--local-tint": zone.tint,
        ...(auto && zone.light ? { "--label-color": "#101420", "--label-shadow": "0 1px 3px #ffffff70" } : {}),
      }
    : undefined;
}
