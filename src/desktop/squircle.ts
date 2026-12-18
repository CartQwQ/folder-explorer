// Continuous-curvature super-ellipse (Squircle) path generator matching ColorOS SmoothRoundDrawable
// & Apple iOS rounded rects (Figma/Apple G2 corner-smoothing cubic Bezier approximation).
// Pure math: no DOM, no store.

/**
 * Generates an SVG path string for a G2 continuous-curvature rounded rectangle ("squircle").
 * `smoothing` in [0, 1] controls how gradually the straight edge eases into the corner arc
 * (0 = standard circular border-radius, 0.6 = iOS / ColorOS SmoothRoundDrawable default).
 */
export function squirclePath(w: number, h: number, radius: number, smoothing = 0.6, inset = 0): string {
  const width = Math.max(0, w - inset * 2);
  const height = Math.max(0, h - inset * 2);
  if (width <= 0 || height <= 0) return "";

  const r = Math.max(0, Math.min(radius - inset, width / 2, height / 2));
  const s = Math.max(0, Math.min(1, smoothing));
  const x0 = inset;
  const y0 = inset;
  const x1 = inset + width;
  const y1 = inset + height;

  if (r <= 0.01) {
    return `M ${f(x0)} ${f(y0)} L ${f(x1)} ${f(y0)} L ${f(x1)} ${f(y1)} L ${f(x0)} ${f(y1)} Z`;
  }

  // Smooth corner extension along each edge (clamped so adjacent corners never cross half-edge)
  const maxExt = Math.min(width / 2 - r, height / 2 - r);
  const ext = Math.min(maxExt, r * 0.52 * s);
  const p = r + ext; // distance from corner vertex where curve starts
  // Inner cubic handle distance for smooth G2 curvature (standard circle kappa ≈ 0.55228)
  const k = 0.55228475;
  const c1 = ext + r * (1 - k) * (1 - s * 0.25); // handle along straight edge (closer to vertex => softer)
  const c2 = r * (1 - k) * (1 - s * 0.42); // handle near corner diagonal

  // Start on top edge after top-left corner, trace clockwise
  return [
    `M ${f(x0 + p)} ${f(y0)}`,
    `L ${f(x1 - p)} ${f(y0)}`,
    // Top-right smooth corner
    `C ${f(x1 - c1)} ${f(y0)} ${f(x1 - c2)} ${f(y0)} ${f(x1 - r * 0.2929)} ${f(y0 + r * 0.2929)}`,
    `C ${f(x1)} ${f(y0 + c2)} ${f(x1)} ${f(y0 + c1)} ${f(x1)} ${f(y0 + p)}`,
    `L ${f(x1)} ${f(y1 - p)}`,
    // Bottom-right smooth corner
    `C ${f(x1)} ${f(y1 - c1)} ${f(x1)} ${f(y1 - c2)} ${f(x1 - r * 0.2929)} ${f(y1 - r * 0.2929)}`,
    `C ${f(x1 - c2)} ${f(y1)} ${f(x1 - c1)} ${f(y1)} ${f(x1 - p)} ${f(y1)}`,
    `L ${f(x0 + p)} ${f(y1)}`,
    // Bottom-left smooth corner
    `C ${f(x0 + c1)} ${f(y1)} ${f(x0 + c2)} ${f(y1)} ${f(x0 + r * 0.2929)} ${f(y1 - r * 0.2929)}`,
    `C ${f(x0)} ${f(y1 - c2)} ${f(x0)} ${f(y1 - c1)} ${f(x0)} ${f(y1 - p)}`,
    `L ${f(x0)} ${f(y0 + p)}`,
    // Top-left smooth corner
    `C ${f(x0)} ${f(y0 + c1)} ${f(x0)} ${f(y0 + c2)} ${f(x0 + r * 0.2929)} ${f(y0 + r * 0.2929)}`,
    `C ${f(x0 + c2)} ${f(y0)} ${f(x0 + c1)} ${f(y0)} ${f(x0 + p)} ${f(y0)}`,
    "Z",
  ].join(" ");
}

/**
 * Concentric curved glass arc at the bottom-right corner for ColorOS ResizeFrameStrokeManager handle.
 * Placed inside a square SVG box of size `box` positioned flush with the card's bottom-right corner.
 */
export function cornerResizeArcPath(box: number, radius: number, pad = 5): string {
  const r = Math.max(8, Math.min(radius - pad, box - pad - 4));
  const cx = box - pad - r;
  const cy = box - pad - r;
  // Arc from ~10deg to ~80deg around bottom-right quadrant
  const a0 = (10 * Math.PI) / 180;
  const a1 = (80 * Math.PI) / 180;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  return `M ${f(x0)} ${f(y0)} A ${f(r)} ${f(r)} 0 0 1 ${f(x1)} ${f(y1)}`;
}

const f = (n: number) => Number(n.toFixed(2));
