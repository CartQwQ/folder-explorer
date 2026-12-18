import { useId, useMemo, useRef, type PointerEvent } from "react";
import "./liquid.css";

// 只在尺寸变化时生成一张小位移图。按圆角矩形边缘的法线折射，中央不位移。
function lensMap(width: number, height: number, radius: number) {
  const canvas = document.createElement("canvas");
  const ratio = Math.min(0.5, 240 / Math.max(width, height));
  const w = canvas.width = Math.ceil(width * ratio);
  const h = canvas.height = Math.ceil(height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(w, h);
  const depth = Math.min(24, radius * 0.64);
  for (let y = 0; y < h; y++) {
    const py = ((y + 0.5) / h - 0.5) * height;
    const dy = Math.max(0, Math.abs(py) - height / 2 + radius);
    for (let x = 0; x < w; x++) {
      const px = ((x + 0.5) / w - 0.5) * width;
      const dx = Math.max(0, Math.abs(px) - width / 2 + radius);
      const d = Math.sqrt(dx * dx + dy * dy);
      const bend = d > radius - depth ? (123 * Math.min(1, (d - radius + depth) / depth) ** 2) / d : 0;
      const i = (y * w + x) * 4;
      image.data[i] = 128 - Math.sign(px) * dx * bend;
      image.data[i + 1] = 128 - Math.sign(py) * dy * bend;
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** 只给底板折射，内容和图标仍在独立的清晰图层上。 */
export function useLiquidGlass(enabled: boolean, width: number, height: number, radius: number,
  blur: number, opacity: number, reduced: boolean, quiet = false) {
  const id = useId();
  const light = useRef<HTMLDivElement>(null);
  const visible = enabled && opacity > 0.005;
  const refract = visible && !quiet && blur > 0;
  const map = useMemo(() => refract ? lensMap(width, height, radius) : null, [refract, width, height, radius]);
  const follow = visible && !quiet && !reduced;
  const backdrop = !enabled ? undefined : !refract ? "none"
    : `blur(${Math.min(14, blur * 0.32)}px) saturate(1.65) ${map ? `url(#${id})` : ""}`;
  return {
    backdrop,
    track: follow ? {
      onPointerMove(e: PointerEvent<HTMLDivElement>) {
        if (!light.current || e.buttons) return;
        const r = e.currentTarget.getBoundingClientRect();
        light.current.style.translate = `${e.clientX - r.left}px ${e.clientY - r.top}px`;
        light.current.style.opacity = "1";
      },
      onPointerLeave() {
        if (light.current) light.current.style.opacity = "0";
      },
    } : undefined,
    skin: visible && (
      <div className="liquid-skin" aria-hidden="true" style={{ opacity: Math.min(1, opacity * 5) }}>
        {map && (
          <svg width="0" height="0" style={{ position: "absolute" }}>
            <defs>
              <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
                {/* 零尺寸 SVG 的百分比在 WebView2 中会解析为 0，导致整个背景偏移。 */}
                <feImage href={map} x="0" y="0" width={width} height={height} preserveAspectRatio="none" result="lens" />
                <feDisplacementMap in="SourceGraphic" in2="lens" scale={Math.min(38, radius)} xChannelSelector="R" yChannelSelector="G" />
              </filter>
            </defs>
          </svg>
        )}
        {follow && <div className="liquid-light" ref={light} />}
      </div>
    ),
  };
}
