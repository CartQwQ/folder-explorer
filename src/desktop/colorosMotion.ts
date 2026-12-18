// ColorOS 17 fluid folder physics & choreography extracted from OplusLauncher (17.3.12):
// - COUISpringForce: stiffness = (2π / response)^2, damping = 2 * (1 - bounce) * (2π / response)
// - OplusFolderAnimationManager: per-icon open/close springs, quadrant wave damping, half-delayed title
// - ResizeFolderByMenuAnimUtils: diagonal staggered wave response when switching 1×1 / 2×2 / 3×3
// - FolderAnimUtil / BlurTransitionDrawable / IconPressAnimManager: depth scale, scrim blur, icon press
// Pure math & transition builders: no DOM, no store.

import type { Transition } from "motion/react";
import type { OpenStyle, Settings } from "../types";

export type AnimSettings = Pick<Settings, "animation">;

/** Real cubic-bezier curves from ColorOS FolderAnimUtil & IconPressAnimManager. */
export const COLOROS_EASE = {
  /** FolderAnimUtil.INTERPOLATOR_FOLDER_OPEN */
  folderOpen: [0.1, 0, 0.1, 1] as const,
  /** FolderAnimUtil.INTERPOLATOR_FOLDER_WORKSPACE_ALPHA_OPEN */
  workspaceAlphaOpen: [0.3, 0, 0.1, 1] as const,
  /** FolderAnimUtil.INTERPOLATOR_FOLDER_CLOSE */
  folderClose: [0.3, 0, 0, 1] as const,
  /** IconPressAnimManager.NormalAnimation */
  iconPress: [0.4, 0, 0.2, 1] as const,
} as const;

export type CouiSpringParams = {
  type: "spring";
  mass: 1;
  stiffness: number;
  damping: number;
  restDelta: number;
  restSpeed: number;
};

/**
 * Exact conversion from ColorOS `COUISpringForce.setBounce(b).setResponse(r)` to mass-spring-damper:
 *   omega = 2π / r
 *   stiffness = omega²
 *   damping = 2 * (1 - b) * omega
 * Honouring the user's animation speed, stiffness, bounce and reduceMotion settings.
 */
export function couiSpring(
  s: AnimSettings,
  bounce: number,
  response: number,
  rest: { delta: number; speed: number } = { delta: 0.004, speed: 0.04 },
): Transition {
  if (s.animation.reduceMotion) return { duration: 0 };
  const a = s.animation;
  const speedScale = Math.max(0.25, a.speed * a.stiffness);
  const r = Math.max(0.06, response / speedScale);
  const b = Math.max(0, Math.min(0.85, bounce * a.bounce));
  const omega = (2 * Math.PI) / r;
  return {
    type: "spring",
    mass: 1,
    stiffness: +(omega * omega).toFixed(3),
    damping: +(2 * (1 - b) * omega).toFixed(3),
    restDelta: rest.delta,
    restSpeed: rest.speed,
  } satisfies CouiSpringParams;
}

/** Smoothly scaled tween honouring reduceMotion & speed. */
export function couiTween(s: AnimSettings, duration: number, ease: readonly [number, number, number, number], delay = 0): Transition {
  if (s.animation.reduceMotion) return { duration: 0 };
  const speed = Math.max(0.25, s.animation.speed);
  return {
    duration: +(duration / speed).toFixed(4),
    delay: delay > 0 ? +(delay / speed).toFixed(4) : 0,
    ease,
  };
}

/**
 * 3×3 screen quadrant of the folder icon using ColorOS 33% / 66% thresholds (`mNeedXTransition` / `mNeedYTransition`):
 * 1 = left / top third, 2 = middle third, 3 = right / bottom third.
 */
export function folderQuadrant(
  cx: number,
  cy: number,
  screenLeft: number,
  screenTop: number,
  screenW: number,
  screenH: number,
): { nx: 1 | 2 | 3; ny: 1 | 2 | 3 } {
  const rx = screenW > 0 ? (cx - screenLeft) / screenW : 0.5;
  const ry = screenH > 0 ? (cy - screenTop) / screenH : 0.5;
  const nx: 1 | 2 | 3 = rx <= 0.33 ? 1 : rx <= 0.66 ? 2 : 3;
  const ny: 1 | 2 | 3 = ry <= 0.33 ? 1 : ry <= 0.66 ? 2 : 3;
  return { nx, ny };
}

/**
 * Exact port of `OplusFolderAnimationManager.getLevel(col, row, dirX, dirY, maxRow, maxCol)`.
 * When closing, ColorOS passes `(4 - nx, 4 - ny)` so icons closest to the folder's side of the
 * screen settle with slightly higher bounce while farther icons follow tightly behind.
 */
export function closeWaveLevel(
  col: number,
  row: number,
  nx: 1 | 2 | 3,
  ny: 1 | 2 | 3,
  maxRow: number,
  maxCol: number,
): number {
  const dirX = 4 - nx;
  const dirY = 4 - ny;
  if (dirX === 1) {
    if (dirY === 1) return maxCol + maxRow - (col + row);
    if (dirY === 2) return maxCol - col;
    return maxCol - col + row;
  }
  if (dirX === 2) {
    if (dirY === 1) return maxRow - row;
    if (dirY === 3) return row;
    return 0;
  }
  // dirX === 3
  if (dirY === 1) return col + (maxRow - row);
  if (dirY === 2) return col;
  return col + row;
}

/**
 * Exact ColorOS closing per-icon bounce interpolation:
 *   bounce = lerp(0.16, 0.10, (level + 1) / (maxLevel + 1))
 */
export function closeWaveBounce(level: number, maxLevel: number): number {
  const denom = Math.max(1, maxLevel + 1);
  const ratio = Math.max(0, Math.min(1, (level + 1) / denom));
  return +(0.16 - 0.06 * ratio).toFixed(4);
}

/**
 * Exact port of `ResizeFolderByMenuAnimUtils` per-icon staggered response wave when resizing a
 * large folder (e.g. 2×2 ↔ 3×3):
 *   expanding: response = max(0.32, 0.62 - 0.03 * (row + col))
 *   shrinking: response = min(0.76, 0.50 + 0.03 * (row + col))
 */
export function resizeWaveResponse(row: number, col: number, expanding: boolean): number {
  const step = Math.max(0, row + col);
  const raw = expanding ? 0.62 - 0.03 * step : 0.5 + 0.03 * step;
  return +Math.max(0.32, Math.min(0.76, raw)).toFixed(3);
}

/**
 * Paired rest thresholds for flight animations:
 * - Unit-scale properties (`scale`, `scaleX`, `scaleY`, `opacity`, colors) use `0.004 / 0.04`
 * - Pixel-scale properties (`x`, `y`, `borderRadius`) use `0.4 / 4`
 * Both settle together at ~460–510ms so `onExitComplete` hands off cleanly with zero double-layer flash.
 */
const PX_REST = { delta: 0.4, speed: 4 };

function flightSpring(s: AnimSettings, bounce: number, response: number): Transition {
  if (s.animation.reduceMotion) return { duration: 0 };
  const unit = couiSpring(s, bounce, response);
  const px = couiSpring(s, bounce, response, PX_REST);
  return {
    default: unit,
    x: px,
    y: px,
    borderRadius: px,
  };
}

/** Pre-configured ColorOS 17 fluid transitions for large folders and panel morphing. */
export const coloros = {
  /** Large folder icon/card open flight: bounce 0.15, response 0.45. */
  openFlight: (s: AnimSettings) => flightSpring(s, 0.15, 0.45),

  /** Large folder panel surface close flight: response 0.42 finishes just after 0.40 icon waves so handoff never snaps. */
  closeSurface: (s: AnimSettings) => flightSpring(s, 0.14, 0.42),

  /** Per-icon close flight with quadrant wave bounce (0.16 → 0.10) & response 0.40. */
  closeIconWave: (s: AnimSettings, level: number, maxLevel: number) =>
    flightSpring(s, closeWaveBounce(level, maxLevel), 0.4),

  /** Overflow item scale/opacity reveal: critically damped response 0.30. */
  alphaCritical: (s: AnimSettings) => couiSpring(s, 0, 0.3),

  /** Folder header reveal (half-delayed in first ~40% like OplusFolderAnimationManager.b). */
  headerOpen: (s: AnimSettings): Transition =>
    s.animation.reduceMotion
      ? { duration: 0 }
      : {
          opacity: couiTween(s, 0.24, COLOROS_EASE.folderOpen, 0.12),
          y: couiSpring(s, 0, 0.4),
        },

  /** Folder header ultra-fast hide on close (response 0.15). */
  headerClose: (s: AnimSettings) => couiSpring(s, 0, 0.15),

  /** Blur scrim alpha spring: BlurTransitionDrawable stiffness 300, dampingRatio 1.0 (response ≈ 0.363). */
  scrimBlur: (s: AnimSettings): Transition => {
    if (s.animation.reduceMotion) return { duration: 0 };
    const speed = Math.max(0.25, s.animation.speed * s.animation.stiffness);
    const stiffness = 300 * speed * speed;
    return {
      type: "spring",
      mass: 1,
      stiffness: +stiffness.toFixed(2),
      damping: +(2 * Math.sqrt(stiffness)).toFixed(2),
      restDelta: 0.002,
      restSpeed: 0.01,
    };
  },

  /** FolderSpiritAnimatorImpl drag-over scale: bounce 0.0, response 0.30. */
  dragHover: (s: AnimSettings) => couiSpring(s, 0, 0.3),

  /** ResizeFolderByMenuAnimUtils card bounds transition: bounce 0.15, response 0.50 (expand) / 0.62 (shrink). */
  resizeCard: (s: AnimSettings, expanding: boolean) => couiSpring(s, 0.15, expanding ? 0.5 : 0.62),

  /** ResizeFolderByMenuAnimUtils corner radius spring: bounce 0.10, response 0.56. */
  resizeRadius: (s: AnimSettings) => couiSpring(s, 0.1, 0.56),

  /** ResizeFolderByMenuAnimUtils per-icon staggered wave: bounce 0.25. */
  resizeIconWave: (s: AnimSettings, row: number, col: number, expanding: boolean) =>
    couiSpring(s, 0.25, resizeWaveResponse(row, col, expanding)),

  /** IconPressAnimManager press-down transition: 200ms cubic-bezier(0.4, 0, 0.2, 1). */
  iconPress: (s: AnimSettings) => couiTween(s, 0.2, COLOROS_EASE.iconPress),

  /** Workspace background depth pullback: 300ms open / 400ms close. */
  workspaceDepth: (s: AnimSettings, open: boolean) =>
    couiTween(s, open ? 0.3 : 400 / 1000, open ? COLOROS_EASE.folderOpen : COLOROS_EASE.folderClose),
};

export type LargeMorphProfile = {
  openFlight: Transition;
  closeSurface: Transition;
  closeIconWave: (level: number, maxLevel: number) => Transition;
  /** Extra start/exit visual properties merged into the morphing glass surface. */
  bgHiddenExtra: Record<string, string | number>;
  bgShownExtra: Record<string, string | number>;
  /** Extra 3D transform merged into the card content layer for flip style. */
  cardHiddenExtra: Record<string, string | number>;
  cardShownExtra: Record<string, string | number>;
  /** Optional perspective (px) on the card & surface when 3D flip is active. */
  perspective?: number;
  /** Optional optical blur (px) on flying icons at launch/touchdown (blur style). */
  iconBlurPx: number;
};

/**
 * Unifies all 5 folder opening styles (`zoom`, `spring`, `blur`, `flip`, `fade`) — and every theme
 * preset that selects them (`default`, `glass`, `neon`, `minimal`, `macos`, `night`) — onto the
 * ColorOS shared-element large-folder fluid engine instead of disabling fluid morphing.
 */
export function colorosStyleProfile(style: OpenStyle, s: AnimSettings): LargeMorphProfile {
  const reduced = s.animation.reduceMotion;
  switch (style) {
    case "spring":
      return {
        openFlight: flightSpring(s, 0.34, 0.48),
        closeSurface: flightSpring(s, 0.24, 0.44),
        closeIconWave: (level, maxLevel) => {
          const base = closeWaveBounce(level, maxLevel); // 0.16..0.10
          return flightSpring(s, +(base + 0.08).toFixed(4), 0.42);
        },
        bgHiddenExtra: { opacity: 1 },
        bgShownExtra: { opacity: 1 },
        cardHiddenExtra: {},
        cardShownExtra: {},
        iconBlurPx: 0,
      };
    case "blur":
      return {
        openFlight: flightSpring(s, 0.12, 0.46),
        closeSurface: flightSpring(s, 0.1, 0.41),
        closeIconWave: (level, maxLevel) => flightSpring(s, closeWaveBounce(level, maxLevel), 0.4),
        bgHiddenExtra: reduced ? { opacity: 1 } : { opacity: 0.9, filter: "blur(8px)" },
        bgShownExtra: reduced ? { opacity: 1 } : { opacity: 1, filter: "blur(0px)" },
        cardHiddenExtra: {},
        cardShownExtra: {},
        iconBlurPx: reduced ? 0 : 6,
      };
    case "flip":
      return {
        openFlight: flightSpring(s, 0.14, 0.46),
        closeSurface: flightSpring(s, 0.12, 0.42),
        closeIconWave: (level, maxLevel) => flightSpring(s, closeWaveBounce(level, maxLevel), 0.4),
        bgHiddenExtra: reduced ? { opacity: 1 } : { opacity: 0.9, rotateY: -44, rotateX: 8 },
        bgShownExtra: reduced ? { opacity: 1 } : { opacity: 1, rotateY: 0, rotateX: 0 },
        cardHiddenExtra: reduced ? {} : { rotateY: -44, rotateX: 8 },
        cardShownExtra: reduced ? {} : { rotateY: 0, rotateX: 0 },
        perspective: reduced ? undefined : 1200,
        iconBlurPx: 0,
      };
    case "fade":
      return {
        openFlight: flightSpring(s, 0, 0.34),
        closeSurface: flightSpring(s, 0, 0.31),
        closeIconWave: () => flightSpring(s, 0, 0.3),
        bgHiddenExtra: { opacity: 0.55 },
        bgShownExtra: { opacity: 1 },
        cardHiddenExtra: {},
        cardShownExtra: {},
        iconBlurPx: 0,
      };
    case "zoom":
    default:
      return {
        openFlight: coloros.openFlight(s),
        closeSurface: coloros.closeSurface(s),
        closeIconWave: (level, maxLevel) => coloros.closeIconWave(s, level, maxLevel),
        bgHiddenExtra: { opacity: 1 },
        bgShownExtra: { opacity: 1 },
        cardHiddenExtra: {},
        cardShownExtra: {},
        iconBlurPx: 0,
      };
  }
}
