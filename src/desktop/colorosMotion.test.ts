import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "../settings";
import {
  closeWaveBounce,
  closeWaveLevel,
  coloros,
  colorosStyleProfile,
  couiSpring,
  folderQuadrant,
  resizeWaveResponse,
  type AnimSettings,
  type CouiSpringParams,
} from "./colorosMotion";

const base: AnimSettings = { animation: { ...DEFAULT_SETTINGS.animation } };

describe("colorosMotion (ColorOS 17 COUISpringForce & folder choreography)", () => {
  it("converts OPPO (bounce, response) to exact mass-spring-damper parameters", () => {
    // Open icon flight: bounce=0.15, response=0.45 -> omega = 2π/0.45 ≈ 13.9626, k ≈ 194.955, c ≈ 23.736
    const open = couiSpring(base, 0.15, 0.45) as CouiSpringParams;
    expect(open.type).toBe("spring");
    expect(open.mass).toBe(1);
    expect(open.stiffness).toBeCloseTo(194.955, 1);
    expect(open.damping).toBeCloseTo(23.736, 1);

    // Critical damping: bounce=0.0, response=0.30 -> dampingRatio = 1 => c = 2*sqrt(k)
    const crit = couiSpring(base, 0, 0.3) as CouiSpringParams;
    expect(crit.damping).toBeCloseTo(2 * Math.sqrt(crit.stiffness), 1);
  });

  it("honours reduceMotion, speed, stiffness and bounce user multipliers", () => {
    const reduced: AnimSettings = { animation: { ...base.animation, reduceMotion: true } };
    expect(couiSpring(reduced, 0.15, 0.45)).toEqual({ duration: 0 });
    expect(coloros.scrimBlur(reduced)).toEqual({ duration: 0 });

    const faster: AnimSettings = { animation: { ...base.animation, speed: 2 } };
    const normal = couiSpring(base, 0.15, 0.45) as CouiSpringParams;
    const fast = couiSpring(faster, 0.15, 0.45) as CouiSpringParams;
    // 2× speed halves response => 4× stiffness
    expect(fast.stiffness).toBeCloseTo(normal.stiffness * 4, 0);

    const flat: AnimSettings = { animation: { ...base.animation, bounce: 0 } };
    const flatSp = couiSpring(flat, 0.25, 0.45) as CouiSpringParams;
    expect(flatSp.damping).toBeCloseTo(2 * Math.sqrt(flatSp.stiffness), 1);
  });

  it("computes 3×3 screen quadrants using ColorOS 33% / 66% thresholds", () => {
    expect(folderQuadrant(100, 100, 0, 0, 1920, 1080)).toEqual({ nx: 1, ny: 1 });
    expect(folderQuadrant(960, 540, 0, 0, 1920, 1080)).toEqual({ nx: 2, ny: 2 });
    expect(folderQuadrant(1700, 900, 0, 0, 1920, 1080)).toEqual({ nx: 3, ny: 3 });
    expect(folderQuadrant(1700, 100, 0, 0, 1920, 1080)).toEqual({ nx: 3, ny: 1 });
  });

  it("assigns valid monotonic wave levels & bounce values in [0.10, 0.16] across all 9 quadrants", () => {
    for (const nx of [1, 2, 3] as const) {
      for (const ny of [1, 2, 3] as const) {
        let maxLevel = 0;
        const levels: number[] = [];
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 4; c++) {
            const lv = closeWaveLevel(c, r, nx, ny, 2, 3);
            expect(lv).toBeGreaterThanOrEqual(0);
            levels.push(lv);
            if (lv > maxLevel) maxLevel = lv;
          }
        }
        for (const lv of levels) {
          const b = closeWaveBounce(lv, maxLevel);
          expect(b).toBeGreaterThanOrEqual(0.1);
          expect(b).toBeLessThanOrEqual(0.16);
        }
      }
    }
    // Bottom-right folder (nx=3, ny=3 => dirX=1, dirY=1): bottom-right icon (col=3, row=2) has level 0 -> highest bounce
    expect(closeWaveLevel(3, 2, 3, 3, 2, 3)).toBe(0);
    expect(closeWaveLevel(0, 0, 3, 3, 2, 3)).toBe(5);
    expect(closeWaveBounce(0, 5)).toBeGreaterThan(closeWaveBounce(5, 5));
  });

  it("uses pixel-scale rest thresholds on x/y/borderRadius while keeping unit-scale defaults for flight springs", () => {
    const open = coloros.openFlight(base) as Record<string, CouiSpringParams>;
    expect(open.default.restDelta).toBeCloseTo(0.004, 4);
    expect(open.x.restDelta).toBeCloseTo(0.4, 4);
    expect(open.y.restSpeed).toBeCloseTo(4, 4);
    expect(open.borderRadius.restDelta).toBeCloseTo(0.4, 4);
    expect(open.x.stiffness).toBeCloseTo(open.default.stiffness, 2);

    const close = coloros.closeSurface(base) as Record<string, CouiSpringParams>;
    expect(close.x.restDelta).toBeCloseTo(0.4, 4);
    expect(close.default.restDelta).toBeCloseTo(0.004, 4);

    const reduced: AnimSettings = { animation: { ...base.animation, reduceMotion: true } };
    expect(coloros.openFlight(reduced)).toEqual({ duration: 0 });
  });

  it("produces OPPO ResizeFolderByMenuAnimUtils diagonal wave responses", () => {
    // Expanding: 0.62 - 0.03*(row+col)
    expect(resizeWaveResponse(0, 0, true)).toBe(0.62);
    expect(resizeWaveResponse(1, 1, true)).toBe(0.56);
    expect(resizeWaveResponse(2, 2, true)).toBe(0.5);
    // Shrinking: 0.50 + 0.03*(row+col)
    expect(resizeWaveResponse(0, 0, false)).toBe(0.5);
    expect(resizeWaveResponse(1, 1, false)).toBe(0.56);
    expect(resizeWaveResponse(2, 2, false)).toBe(0.62);
  });

  it("unifies all 5 openStyle effects onto the ColorOS shared-element fluid profile", () => {
    const zoom = colorosStyleProfile("zoom", base);
    const spring = colorosStyleProfile("spring", base);
    const blur = colorosStyleProfile("blur", base);
    const flip = colorosStyleProfile("flip", base);
    const fade = colorosStyleProfile("fade", base);

    // Every style keeps real fluid springs (not disabled) with distinct character
    expect(blur.iconBlurPx).toBeGreaterThan(0);
    expect(blur.bgHiddenExtra.filter).toBe("blur(8px)");
    expect(flip.perspective).toBe(1200);
    expect(flip.bgHiddenExtra.rotateY).toBe(-44);
    expect(fade.bgHiddenExtra.opacity).toBeLessThan(1);

    // Spring preset is bouncier (lower damping) than zoom, while fade is critically damped
    const zoomDef = (zoom.openFlight as { default: CouiSpringParams }).default;
    const springDef = (spring.openFlight as { default: CouiSpringParams }).default;
    const fadeDef = (fade.openFlight as { default: CouiSpringParams }).default;
    expect(springDef.damping).toBeLessThan(zoomDef.damping);
    expect(fadeDef.damping).toBeCloseTo(2 * Math.sqrt(fadeDef.stiffness), 1);

    // reduceMotion strips blur/3D perspective cleanly
    const reduced: AnimSettings = { animation: { ...base.animation, reduceMotion: true } };
    expect(colorosStyleProfile("blur", reduced).iconBlurPx).toBe(0);
    expect(colorosStyleProfile("flip", reduced).perspective).toBeUndefined();
  });
});
