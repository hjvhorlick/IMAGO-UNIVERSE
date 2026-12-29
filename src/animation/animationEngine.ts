/**
 * ANIMATION ENGINE
 * ================
 * Turns (node, time) into a description of how that node should be drawn.
 * It never touches a canvas: the compositor consumes the description. That
 * separation is what lets the same animation drive the live preview, the
 * still renderer and the video renderer identically.
 *
 * Every motion here is a function of the normalised cycle position `u in 0..1`
 * built from integer harmonics, so state(u=0) === state(u=1). Different
 * techniques are used for different materials - there is no single generic
 * "wiggle" applied to everything.
 */
import type { AssetMeta, Scene, SceneNode } from '../core/types';
import { clamp, frac, periodic, periodic2, rad, smoothstep, TAU } from '../core/util';
import type { LoopManager } from './loopManager';
import { isActive } from './loopManager';
import type { FieldFn } from '../render/deform';

/**
 * How strongly a vertical position belongs to a rigged region.
 *
 * The falloff is deliberately smooth and reaches exactly zero *at* the region
 * border. A hard 0/1 mask makes the displacement jump between two adjacent mesh
 * rows, which shows up as a tear across the artwork; and a mask that is still
 * non-zero on the border row stops the compositor from drawing the surrounding
 * area as a single clean image.
 */
function regionMask(vv: number, ry: number, rh: number, feather = 0.08): number {
  const f = Math.max(0.01, Math.min(feather, rh / 2));
  const edge = Math.min((vv - ry) / f, (ry + rh - vv) / f);
  return smoothstep(clamp(edge, 0, 1));
}
function regionMask2d(uu: number, vv: number, r: [number, number, number, number]): number {
  const [x, y, w, h] = r;
  return regionMask(uu, x, w, 0.06) * regionMask(vv, y, h, 0.06);
}
const FULL_REGION: [number, number, number, number] = [0, 0, 1, 1];
function isCustomRegion(r: [number, number, number, number] | undefined) {
  return !!r && (r[0] > 0.001 || r[1] > 0.001 || r[2] < 0.999 || r[3] < 0.999);
}

export interface RegionScroll {
  axis: 'x' | 'y';
  region: [number, number, number, number];  // normalised within the node
  cycles: number;                            // whole tiles per loop (integer)
  feather: number;                           // 0..0.5 edge softness
  wobble: number;                            // lateral instability, px fraction
  /**
   * +1 travels along the positive axis (DOWN for y, right for x), -1 against it.
   * Gravity is not optional: a waterfall must fall. Getting this sign wrong
   * makes water climb, which is immediately obvious to anyone looking at it.
   */
  direction: 1 | -1;
}

/**
 * Falling water. A painted waterfall already looks like a waterfall; sliding
 * the whole painted region just drags the lip and the pool along with it and
 * marches a tiling seam through the picture. What actually reads as falling is
 * a set of bright streaks travelling DOWN over stationary artwork.
 *
 * Every streak completes a whole number of traversals per cycle, so the whole
 * field returns exactly to its start - the loop is genuinely seamless.
 */
export interface FallSpec {
  region: [number, number, number, number];
  cycles: number;      // integer traversals per loop
  density: number;     // water curtain count
  length: number;      // curtain length, fraction of cascade height
  width: number;       // curtain width, fraction of region width
  opacity: number;     // 0..1 water contrast
  seed: number;
  splash: number;      // 0..1.2 plunge boil, leaping droplets & pool ripples
  mist: number;        // 0..1.2 big rising & drifting mist plumes
}

/** Specular glints twinkling across a wet or water surface. */
export interface SparkleSpec {
  /** Normalised region within the node that is water or wet. */
  region: [number, number, number, number];
  phase: number;          // 0..1 position in the cycle
  amplitude: number;      // 0..1
  turbulence: number;     // 0..1 spread of twinkle rates
  seed: number;
}

export interface LocalAtmosphereSpec {
  /** Fireplace: x, y, width, height. Steam: origin x/y, width and rise height. */
  region: [number, number, number, number];
  phase: number;
  amplitude: number;
  turbulence: number;
  seed: number;
}

export interface NodeRenderState {
  offsetX: number;
  offsetY: number;
  rotation: number;      // extra degrees
  scale: number;
  alpha: number;
  glow: number;          // 0..1 additive bloom around the object
  warp: null | {
    mode: 'strip' | 'mesh'; cols: number; rows: number; field: FieldFn;
    /** Normalised v positions that must land exactly on a mesh row line. Put the
     *  edges of a masked region here so no triangle band straddles the boundary
     *  and drags stationary artwork along with the moving part. */
    breaks?: number[];
    /** Normalised v range outside which the field is guaranteed to be zero at
     *  every phase. Declaring it makes the stationary bands deterministic: a
     *  band must not flip between triangle and plain-slice rendering as the
     *  displacement passes through zero, or the still artwork re-resamples and
     *  appears to shimmer. */
    active?: [number, number];
  };
  scroll: RegionScroll | null;
  fall: FallSpec | null;
  flame: LocalAtmosphereSpec | null;
  steam: LocalAtmosphereSpec | null;
  sparkle: SparkleSpec | null;
  animated: boolean;
}

export type Quality = 'preview' | 'export';

const IDENTITY: NodeRenderState = {
  offsetX: 0, offsetY: 0, rotation: 0, scale: 1, alpha: 1, glow: 0,
  warp: null, scroll: null, fall: null, flame: null, steam: null, sparkle: null, animated: false,
};

export class AnimationEngine {
  /**
   * @param time  absolute scene time in seconds
   * @param loops the Loop Manager, which owns cycle harmonisation
   */
  evaluate(
    scene: Scene, node: SceneNode, time: number, loops: LoopManager,
    meta: AssetMeta | undefined, quality: Quality = 'preview', audition = false,
  ): NodeRenderState {
    if (node.kind === 'effect') return { ...IDENTITY, animated: true };
    const a = node.animation;
    if (!a || !a.enabled || a.type === 'none' || !isActive(node, time, audition)) {
      return { ...IDENTITY };
    }

    // Speed is an integer number of complete cycles per saved loop, so every
    // option remains exactly seamless at the loop boundary.
    const u = frac(loops.phaseAt(scene, node, time) * Math.max(1, Math.round(a.speed || 1)));
    const amp = clamp(a.amplitude, 0, 1);
    const turb = clamp(a.turbulence, 0, 1);
    const seed = a.seed || 1;
    const w = node.width, h = node.height;
    const state: NodeRenderState = { ...IDENTITY, animated: true };
    const detail = quality === 'export' ? 1 : 0.7;
    const dirX = Math.cos(rad(a.direction - 90));
    const dirY = Math.sin(rad(a.direction - 90));

    switch (a.type) {
      /* Trees: the trunk stays planted, the canopy moves, and each branch
         cluster runs slightly out of phase so it never looks like one rigid
         object being rotated. */
      case 'canopy-sway': {
        const canopyStart = meta?.rig?.canopyStart ?? 0.66;
        const stiffness = meta?.rig?.stiffness ?? 0.7;
        const gusts = Math.max(1, Math.round(meta?.rig?.gusts ?? 3));
        const reach = w * 0.045 * amp;
        const field: FieldFn = (uu, vv) => {
          const canopyWeight = vv < canopyStart
            ? smoothstep(clamp((canopyStart - vv) / Math.max(0.05, canopyStart), 0, 1))
            : 0;
          const trunkWeight = (1 - vv) ** 2 * (1 - stiffness) * 0.22;
          const weight = (canopyWeight + trunkWeight) * (a.region ? regionMask2d(uu, vv, a.region) : 1);
          const branch = periodic2(u, uu * 3.1, vv * 2.3, seed, 3);
          const main = Math.sin(TAU * u) * 0.65 + Math.sin(TAU * gusts * u + 1.1) * 0.22;
          const sway = main * (1 - turb * 0.55) + branch * turb;
          return {
            dx: sway * reach * weight * (dirX >= 0 ? 1 : -1),
            dy: Math.abs(sway) * reach * 0.16 * weight * -1 + branch * reach * 0.07 * weight,
          };
        };
        state.warp = {
          mode: 'mesh',
          cols: Math.max(4, Math.round(7 * detail)),
          rows: Math.max(5, Math.round(9 * detail)),
          field,
        };
        break;
      }

      /* Grass and bushes: anchored at the soil, tips travel furthest. */
      case 'grass-wind': {
        const region = a.region;
        const reach = w * 0.20 * amp;
        const gusts = Math.max(1, Math.round(meta?.rig?.gusts ?? 4));
        const field: FieldFn = (uu, vv) => {
          const localV = region ? clamp((vv - region[1]) / region[3], 0, 1) : vv;
          const mask = region ? regionMask2d(uu, vv, region) : 1;
          const weight = (1 - localV) ** 1.7 * mask;
          const gust = 0.62 + 0.38 * Math.sin(TAU * gusts * u + 0.7);
          const organic = periodic(u, seed, 4) * turb;
          const sway = (Math.sin(TAU * u) * 0.7 + organic * 0.9) * gust;
          return { dx: sway * reach * weight * (dirX >= 0 ? 1 : -1), dy: -Math.abs(sway) * reach * 0.10 * weight };
        };
        state.warp = { mode: 'strip', cols: 1, rows: Math.max(10, Math.round(22 * detail)), field };
        break;
      }

      /* Flowers: the stem bends and the head lags behind it. */
      case 'stem-bend': {
        const region = a.region;
        const reach = w * 0.16 * amp;
        const field: FieldFn = (uu, vv) => {
          const localV = region ? clamp((vv - region[1]) / region[3], 0, 1) : vv;
          const mask = region ? regionMask2d(uu, vv, region) : 1;
          const stem = (1 - localV) ** 2.1 * mask;
          const headLag = vv < 0.3 ? Math.sin(TAU * u - 0.9) * 0.35 : 0;
          const sway = Math.sin(TAU * u) * 0.75 + periodic(u, seed, 3) * turb * 0.6 + headLag;
          return {
            dx: sway * reach * stem * (dirX >= 0 ? 1 : -1),
            dy: -Math.abs(sway) * reach * 0.14 * stem + Math.sin(TAU * 2 * u) * h * 0.006 * amp * stem,
          };
        };
        state.warp = { mode: 'strip', cols: 1, rows: Math.max(10, Math.round(24 * detail)), field };
        break;
      }

      /* Water surfaces: travelling waves, not a sliding picture. */
      case 'water-flow':
      case 'water-shimmer': {
        const reach = w * 0.024 * amp;
        const region = a.region ?? meta?.rig?.region;
        const field: FieldFn = (_uu, vv) => {
          let mask = 1;
          if (region) {
            mask = regionMask2d(_uu, vv, region);
          } else if (a.type === 'water-shimmer') {
            mask = smoothstep(clamp((vv - 0.55) / 0.2, 0, 1));
          }
          const wave = Math.sin(TAU * (vv * 7 - u * 2)) + 0.5 * Math.sin(TAU * (vv * 13 - u * 3));
          return { dx: wave * reach * mask, dy: Math.sin(TAU * (vv * 9 - u)) * reach * 0.25 * mask };
        };
        // A grid (not bands) so the displacement is interpolated smoothly and
        // the surface never tears along a band edge.
        state.warp = {
          mode: 'mesh',
          cols: Math.max(8, Math.round(14 * detail)),
          rows: Math.max(20, Math.round(44 * detail)),
          field,
          breaks: region ? [region[1], region[1] + region[3]] : undefined,
          active: region ? [region[1], region[1] + region[3]] : [0.55, 1],
        };
        break;
      }

      case 'waterfall-flow': {
        const region = (a.region ?? meta?.rig?.region ?? [0.16, 0.10, 0.68, 0.85]) as [number, number, number, number];
        const speed = typeof meta?.rig?.speed === 'number' ? meta.rig.speed : 1;
        // Multi-stage falling water: rushing curtains and droplets plunging down
        // the cascades, whitewater splash & ballistic spray at the impact line,
        // expanding plunge-pool ripples, and big billowing mist clouds rising
        // and drifting across the canyon. The painted rock and foliage stay put.
        state.fall = {
          region,
          cycles: Math.max(2, Math.round(3 * speed * (0.65 + amp * 0.65))),
          // Dense enough to read as continuously moving water at preview size.
          density: Math.max(48, Math.round(76 * detail)),
          length: 0.25,
          width: 0.032,
          opacity: clamp(0.55 + amp * 0.42, 0, 0.98),
          seed: a.seed || 1337,
          splash: clamp((0.45 + amp * 0.55) * (0.55 + turb * 0.65), 0, 1.2),
          mist: clamp((0.50 + amp * 0.50) * (0.55 + turb * 0.70), 0, 1.25),
        };
        // Deliberately NO mesh warp here. regionMask only gates vertically, so a
        // lateral wobble smeared rock and foliage across the full width of the
        // plate in horizontal bands - the artwork visibly slid, which is exactly
        // what made this read as "a picture of a waterfall" rather than water.
        break;
      }

      case 'ripple': {
        const reach = Math.min(w, h) * 0.02 * amp;
        const region = a.region ?? FULL_REGION;
        const field: FieldFn = (uu, vv) => {
          const dx0 = (uu - region[0] - region[2] / 2) / region[2];
          const dy0 = (vv - region[1] - region[3] / 2) / region[3];
          const r = Math.hypot(dx0, dy0) * 1.4;
          const mask = regionMask2d(uu, vv, region);
          const wave = Math.sin(TAU * (r * 3 - u * 2)) * Math.max(0, 1 - r) * mask;
          return { dx: wave * reach * (dx0 / (r || 1)), dy: wave * reach * (dy0 / (r || 1)) };
        };
        state.warp = {
          mode: 'mesh', cols: Math.max(10, Math.round(16 * detail)), rows: Math.max(10, Math.round(16 * detail)), field,
        };
        break;
      }

      case 'flag-wave': {
        const reach = h * 0.14 * amp, region = a.region ?? FULL_REGION;
        const field: FieldFn = (uu, vv) => {
          const anchor = uu ** 1.3, mask = regionMask2d(uu, vv, region);
          return {
            dx: 0,
            dy: (Math.sin(TAU * (uu * 2 - u * 2)) * reach * anchor
              + Math.sin(TAU * (uu * 4 - u * 3)) * reach * 0.3 * anchor * (0.5 + vv * 0.5)) * mask,
          };
        };
        state.warp = {
          mode: 'mesh', cols: Math.max(6, Math.round(12 * detail)), rows: Math.max(3, Math.round(5 * detail)), field,
        };
        break;
      }

      case 'float': {
        const rx = w * 0.05 * amp, ry = h * 0.06 * amp;
        const dx = Math.sin(TAU * u) * rx + periodic(u, seed, 3) * rx * turb;
        const dy = Math.sin(TAU * 2 * u + 1.2) * ry * 0.6 + periodic(u, seed + 9, 3) * ry * turb;
        if (isCustomRegion(a.region)) {
          const r = a.region!;
          state.warp = { mode: 'mesh', cols: 7, rows: 9, field: (uu, vv) => {
            const m = regionMask2d(uu, vv, r); return { dx: dx * m, dy: dy * m };
          } };
        } else { state.offsetX = dx; state.offsetY = dy; state.rotation = Math.sin(TAU * u + 0.4) * 2.2 * amp; }
        break;
      }

      case 'spin': {
        if (isCustomRegion(a.region)) {
          const r = a.region!, theta = TAU * frac(u) * (dirY >= 0 ? 1 : -1);
          state.warp = { mode: 'mesh', cols: 9, rows: 9, field: (uu, vv) => {
            const m = regionMask2d(uu, vv, r), dx = (uu - r[0] - r[2] / 2) * w, dy = (vv - r[1] - r[3] / 2) * h;
            return { dx: ((Math.cos(theta) - 1) * dx - Math.sin(theta) * dy) * m,
              dy: (Math.sin(theta) * dx + (Math.cos(theta) - 1) * dy) * m };
          } };
        } else state.rotation = 360 * frac(u) * (dirY >= 0 ? 1 : -1);
        break;
      }

      case 'pulse': {
        const pulse = Math.sin(TAU * u) * 0.07 * amp;
        if (isCustomRegion(a.region)) {
          const r = a.region!;
          state.warp = { mode: 'mesh', cols: 9, rows: 9, field: (uu, vv) => {
            const m = regionMask2d(uu, vv, r);
            return { dx: (uu - r[0] - r[2] / 2) * w * pulse * m, dy: (vv - r[1] - r[3] / 2) * h * pulse * m };
          } };
        } else state.scale = 1 + pulse;
        state.alpha = 1 - (0.5 + 0.5 * Math.sin(TAU * u + Math.PI)) * 0.25 * amp;
        state.glow = (0.5 + 0.5 * Math.sin(TAU * u)) * amp * 0.6;
        break;
      }

      case 'lantern-glow':
        state.glow = (0.55 + 0.45 * Math.sin(TAU * u)) * (0.35 + amp * 0.65);
        break;

      case 'hearth-fire':
        state.flame = { region: a.region ?? meta?.rig?.region ?? [0.35, 0.45, 0.3, 0.3],
          phase: u, amplitude: amp, turbulence: turb, seed };
        if (meta?.rig?.steamRegion) {
          state.steam = { region: meta.rig.steamRegion, phase: u, amplitude: amp, turbulence: turb, seed };
        }
        break;

      case 'coffee-steam':
        state.steam = { region: a.region ?? meta?.rig?.region ?? [0.5, 0.12, 0.3, 0.65],
          phase: u, amplitude: amp, turbulence: turb, seed };
        break;

      case 'cloud-drift': {
        state.scroll = {
          axis: 'x', region: a.region ?? [0, 0, 1, 0.42], cycles: 1, feather: 0.22, wobble: 0,
          direction: -1,   // clouds drift left; unchanged from before
        };
        break;
      }

      /* Sunlight on moving water is a set of specular glints winking in and
         out, not a brightness pulse. Each glint flashes on its own integer
         harmonic, so the whole field returns exactly to its start. */
      case 'sparkle':
        state.sparkle = {
          region: a.region ?? meta?.rig?.region ?? [0, 0, 1, 1],
          phase: u, amplitude: amp, turbulence: turb, seed,
        };
        break;

      case 'parallax': {
        const scale = Math.sin(TAU * u) * 0.012 * amp + 0.012 * amp;
        const offset = Math.sin(TAU * u) * h * 0.004 * amp;
        if (isCustomRegion(a.region)) {
          const r = a.region!;
          state.warp = { mode: 'mesh', cols: 8, rows: 8, field: (uu, vv) => {
            const m = regionMask2d(uu, vv, r);
            return { dx: (uu - 0.5) * w * scale * m, dy: ((vv - 0.5) * h * scale + offset) * m };
          } };
        } else { state.scale = 1 + scale; state.offsetY = offset; }
        break;
      }

      /* Animals. Three different problems, three different techniques.
         All of them are subtle on purpose: a creature that visibly pulses or
         slides stops reading as a creature. */

      /* Standing animals: the ribcage rises and falls and the weight shifts
         between the legs. The displacement is anchored at the feet, so hooves
         and paws never slide across the ground while the body breathes. */
      case 'creature-breathe': {
        const rise = h * 0.011 * amp, lean = w * 0.007 * amp;
        const breath = Math.sin(TAU * u) * 0.75 + periodic(u, seed, 3) * turb * 0.35;
        const shift = Math.sin(TAU * u + 1.1) * 0.7 + periodic(u, seed + 5, 3) * turb * 0.4;
        const region = a.region ?? FULL_REGION;
        const field: FieldFn = (uu, vv) => {
          const localV = clamp((vv - region[1]) / region[3], 0, 1);
          const up = (1 - localV) ** 1.6 * regionMask2d(uu, vv, region);
          return { dx: shift * lean * up, dy: -breath * rise * up };
        };
        state.warp = {
          mode: 'strip', cols: Math.max(4, Math.round(6 * detail)),
          rows: Math.max(10, Math.round(20 * detail)), field, active: [0, 1],
        };
        break;
      }

      /* Flying insects. There is no separate wing artwork, so a wing beat is
         suggested by a fast, shallow size pulse over a slow wandering path -
         the whole group drifts together like a loose Swarm. */
      case 'flutter': {
        const beats = Math.max(2, Math.round(a.loop * 2.5));   // integer, so it loops
        const dx = (Math.sin(TAU * u) * 0.6 + periodic(u, seed, 3) * turb * 0.5) * w * 0.035 * amp;
        const dy = (Math.sin(TAU * 2 * u + 0.9) * 0.5 + periodic(u, seed + 7, 3) * turb * 0.5) * h * 0.05 * amp;
        const pulse = Math.sin(TAU * beats * u) * 0.045 * amp;
        if (isCustomRegion(a.region)) {
          const r = a.region!;
          state.warp = { mode: 'mesh', cols: 8, rows: 8, field: (uu, vv) => {
            const m = regionMask2d(uu, vv, r);
            return { dx: dx * m + (uu - r[0] - r[2] / 2) * w * pulse * m,
              dy: dy * m + (vv - r[1] - r[3] / 2) * h * pulse * m };
          } };
        } else {
          state.offsetX = dx; state.offsetY = dy;
          state.rotation = Math.sin(TAU * u + 0.3) * 3.5 * amp + periodic(u, seed + 3, 3) * turb * 2 * amp;
          state.scale = 1 + pulse;
        }
        break;
      }

      /* Fish and swimming birds: a body-length travelling wave plus a slow
         drift. The wave travels along x, which reads as underwater refraction
         over a school and as a gentle current under floating birds. */
      case 'swim': {
        const rx = w * 0.045 * amp, ry = h * 0.032 * amp;
        const dx = Math.sin(TAU * u) * rx + periodic(u, seed, 3) * rx * turb * 0.6;
        const dy = Math.sin(TAU * 2 * u + 0.7) * ry + periodic(u, seed + 4, 3) * ry * turb * 0.6;
        const reach = w * 0.013 * amp, region = a.region ?? FULL_REGION;
        const field: FieldFn = (uu, vv) => {
          const m = regionMask2d(uu, vv, region);
          return { dx: Math.sin(TAU * (uu * 1.5 - u)) * reach * m,
            dy: Math.cos(TAU * (uu * 1.5 - u)) * reach * 0.35 * m };
        };
        if (isCustomRegion(a.region)) state.warp = { mode: 'mesh', cols: 8, rows: 6, field };
        else {
          state.offsetX = dx; state.offsetY = dy; state.rotation = Math.sin(TAU * u + 0.5) * 4.5 * amp;
          state.warp = { mode: 'mesh', cols: Math.max(8, Math.round(12 * detail)), rows: Math.max(4, Math.round(6 * detail)), field, active: [0, 1] };
        }
        break;
      }

      default:
        return { ...IDENTITY };
    }
    return state;
  }
}

export const animationEngine = new AnimationEngine();
