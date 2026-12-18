import { describe, expect, it } from "vitest";
import { cornerResizeArcPath, squirclePath } from "./squircle";

describe("squircle (ColorOS SmoothRoundDrawable super-ellipse)", () => {
  it("builds a closed G2 smooth path inside the card bounds", () => {
    const d = squirclePath(240, 220, 28, 0.6);
    expect(d.startsWith("M ")).toBe(true);
    expect(d.endsWith(" Z")).toBe(true);
    // 4 smooth corners = 8 cubic segments
    expect(d.match(/ C /g)?.length).toBe(8);
  });

  it("handles inset border paths and degenerate sizes safely", () => {
    expect(squirclePath(0, 100, 20)).toBe("");
    expect(squirclePath(100, 100, 0)).toBe("M 0 0 L 100 0 L 100 100 L 0 100 Z");
    const inset = squirclePath(200, 180, 24, 0.6, 0.5);
    expect(inset).toContain("0.5");
    expect(inset.endsWith(" Z")).toBe(true);
  });

  it("generates a concentric bottom-right arc path for the resize handle", () => {
    const arc = cornerResizeArcPath(32, 24);
    expect(arc.startsWith("M ")).toBe(true);
    expect(arc).toContain(" A ");
  });
});
