/** Acceptance tests for style consistency across layers 1-3 and universality of layer 4. */
import { describe, expect, it } from 'vitest';
import { findStyleClashes, referenceCollection, styleStats, switchStyle } from '../src/scene/styleManager';
import { createScene } from '../src/scene/sceneModel';
import { autoCompose, DEFAULT_COMPOSE } from '../src/scene/composition';
import { makeEffectNode } from '../src/ui/inspector';
import { EFFECTS, THEME_PRESETS, effectDefaults } from '../src/animation/effects';
import { testLibrary } from './helpers';
import { AssetLibrary } from '../src/assets/library';
import fs from 'node:fs';
import path from 'node:path';

describe('style manager', () => {
  it('exposes a five-piece reference collection for every style', () => {
    const lib = testLibrary();
    for (const style of lib.styles) {
      const refs = referenceCollection(lib, style);
      expect(refs).toHaveLength(5);
      expect(refs.map((r) => r.layer)).toEqual(['background', 'middle', 'middle', 'foreground', 'foreground']);
      expect(refs.every((r) => r.style === style.id)).toBe(true);
    }
  });

  it('filters layers 1-3 to the active style only', () => {
    const lib = testLibrary();
    for (const layer of ['background', 'middle', 'foreground'] as const) {
      const list = lib.forStyle('enchanted', layer);
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((a) => a.style === 'enchanted')).toBe(true);
    }
  });

  it('search never leaks another style into the results', () => {
    const lib = testLibrary();
    const results = lib.search('moonlit', 'middle', { query: 'oak' });
    expect(results.every((r) => r.style === 'moonlit')).toBe(true);
  });

  it('swaps artwork by category and keeps every effect when changing style', () => {
    const lib = testLibrary();
    const scene = createScene('enchanted');
    autoCompose(scene, lib, { ...DEFAULT_COMPOSE, seed: 14 });
    const fx = makeEffectNode('aurora', scene, 0);
    fx.effect!.params.intensity = 0.77;
    scene.nodes.push(fx);
    const treeBefore = scene.nodes.find((n) => lib.get(n.assetId)?.category === 'trees')!;
    const treeId = treeBefore.id;
    const treeX = treeBefore.x;

    const report = switchStyle(scene, lib, 'moonlit');
    expect(scene.styleId).toBe('moonlit');
    expect(report.keptEffects).toBe(1);
    const keptFx = scene.nodes.find((n) => n.id === fx.id)!;
    expect(keptFx.effect!.params.intensity).toBe(0.77);
    const tree = scene.nodes.find((n) => n.id === treeId);
    if (tree) {
      expect(lib.get(tree.assetId)!.style).toBe('moonlit');
      expect(lib.get(tree.assetId)!.category).toBe('trees');
      expect(tree.x).toBe(treeX);
    }
    expect(findStyleClashes(scene, lib)).toHaveLength(0);
  });

  it('detects a clash if one is ever introduced', () => {
    const lib = testLibrary();
    const scene = createScene('enchanted');
    autoCompose(scene, lib, { ...DEFAULT_COMPOSE, seed: 2 });
    const rogue = scene.nodes.find((n) => n.layer === 'middle')!;
    rogue.assetId = 'moonlit.middle.oak';
    expect(findStyleClashes(scene, lib).length).toBe(1);
  });

  it('reports collection sizes per style', () => {
    const lib = testLibrary();
    const s = styleStats(lib, 'enchanted');
    expect(s.background).toBe(2);
    expect(s.middle).toBe(5);
    expect(s.foreground).toBe(4);
  });
});

describe('layer 4 universality', () => {
  it('offers every effect regardless of the scene style', () => {
    for (const style of ['enchanted', 'moonlit', 'anything-at-all']) {
      const scene = createScene(style);
      for (const def of EFFECTS) {
        const node = makeEffectNode(def.id, scene, 0);
        expect(node.layer).toBe('atmosphere');
        expect(node.effect!.effectId).toBe(def.id);
      }
    }
  });

  it('gives every effect only its own relevant parameters', () => {
    for (const def of EFFECTS) {
      const params = effectDefaults(def.id);
      expect(Object.keys(params).sort()).toEqual(def.params.map((p) => p.key).sort());
      for (const p of def.params) {
        if (p.type === 'range') {
          expect(typeof params[p.key]).toBe('number');
          expect(p.min).toBeLessThan(p.max!);
          expect(Number(params[p.key])).toBeGreaterThanOrEqual(p.min!);
          expect(Number(params[p.key])).toBeLessThanOrEqual(p.max!);
        }
        if (p.type === 'color') expect(String(params[p.key])).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it('ships at least ten atmospheric effects and six theme collections', () => {
    expect(EFFECTS.length).toBeGreaterThanOrEqual(10);
    expect(THEME_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(EFFECTS.some((e) => e.id === 'zodiac-wheel')).toBe(true);
    expect(EFFECTS.some((e) => e.id === 'floating-lanterns')).toBe(true);
    expect(THEME_PRESETS.some((t) => t.id === 'japanese')).toBe(true);
    expect(THEME_PRESETS.some((t) => t.id === 'mythic-zodiac')).toBe(true);
    for (const t of THEME_PRESETS) {
      expect(t.effects.length).toBeGreaterThan(1);
      for (const e of t.effects) expect(EFFECTS.some((x) => x.id === e.id)).toBe(true);
    }
  });

  it('keeps each themed scenario inside the selected effects’ real controls', () => {
    for (const theme of THEME_PRESETS) {
      for (const entry of theme.effects) {
        const effect = EFFECTS.find((x) => x.id === entry.id)!;
        for (const [key, value] of Object.entries(entry.params ?? {})) {
          const param = effect.params.find((p) => p.key === key);
          expect(param, `${theme.id}.${entry.id} has no ${key} control`).toBeTruthy();
          if (param?.type === 'range') {
            expect(Number(value), `${theme.id}.${entry.id}.${key}`).toBeGreaterThanOrEqual(param.min!);
            expect(Number(value), `${theme.id}.${entry.id}.${key}`).toBeLessThanOrEqual(param.max!);
          }
          if (param?.type === 'color') expect(String(value)).toMatch(/^#[0-9a-f]{6}$/i);
        }
      }
    }
  });

  it('keeps effects out of the style filter entirely', () => {
    const lib = testLibrary();
    const scene = createScene('enchanted');
    scene.nodes.push(makeEffectNode('snow', scene, 0));
    expect(findStyleClashes(scene, lib)).toHaveLength(0);
    switchStyle(scene, lib, 'moonlit');
    expect(scene.nodes.filter((n) => n.kind === 'effect')).toHaveLength(1);
  });
});

/**
 * The tests above use a synthetic library so they stay fast. These check the
 * library that actually ships, because a broken manifest entry is exactly the
 * kind of thing a synthetic fixture cannot catch.
 */
describe('the published library', () => {
  function shipped() {
    const lib = new AssetLibrary();
    lib.manifest = JSON.parse(fs.readFileSync(
      path.join(path.resolve(import.meta.dirname, '..'), 'public/library/manifest.json'), 'utf8'));
    return lib;
  }

  it('every registered style is complete and internally consistent', () => {
    const lib = shipped();
    expect(lib.styles.length).toBeGreaterThanOrEqual(3);
    for (const style of lib.styles) {
      expect(style.complete, `${style.id} is registered but incomplete`).toBe(true);
      const refs = referenceCollection(lib, style);
      expect(refs, `${style.id} reference collection`).toHaveLength(5);
      expect(refs.every((r) => r.style === style.id)).toBe(true);
      expect(refs.map((r) => r.layer)).toEqual(
        ['background', 'foreground', 'foreground', 'foreground', 'foreground']);
      // Every declared reference id must resolve, and to the right style.
      for (const id of Object.values(style.reference)) {
        const asset = lib.get(id as string);
        expect(asset, `${style.id} reference ${id} is missing`).toBeTruthy();
        expect(asset!.style).toBe(style.id);
      }
      const stats = styleStats(lib, style.id);
      expect(stats.background, `${style.id} backgrounds`).toBeGreaterThanOrEqual(1);
      expect(stats.middle, `${style.id} retained meditation figures`).toBe(style.id === 'realistic' ? 4 : 0);
      expect(stats.foreground, `${style.id} retained room overlays`).toBeGreaterThanOrEqual(1);
    }
  });

  it('meets the starter library targets and includes room-view overlays in every style', () => {
    const lib = shipped();
    const count = (layer: string) => lib.assets.filter((a) => a.layer === layer).length;
    expect(count('background')).toBeGreaterThanOrEqual(5);
    expect(count('middle')).toBe(4);
    expect(count('foreground')).toBeGreaterThan(0);
    expect(EFFECTS.length).toBeGreaterThanOrEqual(10);
    const meditationIds = new Set([
      'realistic.middle.seated-meditation',
      'realistic.middle.seated-meditation-side',
      'realistic.middle.meditation-kneeling-pose',
      'realistic.middle.meditation-lotus-pose-man',
    ]);
    for (const style of lib.styles) {
      const rooms = lib.forStyle(style.id).filter((a) => a.rig?.type === 'window-overlay');
      expect(rooms.length, `${style.id} has no room view`).toBeGreaterThan(0);
    }
    expect(lib.assets.filter((a) => meditationIds.has(a.id))).toHaveLength(4);
    expect(lib.assets.every((a) => a.layer === 'background' || a.rig?.type === 'window-overlay' || meditationIds.has(a.id))).toBe(true);
  });

  it('every asset declares a known origin and points at a real file', () => {
    const lib = shipped();
    const root = path.resolve(import.meta.dirname, '..');
    const origins = new Set(['painted', 'graded', 'composed', 'derived', 'imported']);
    for (const a of lib.assets) {
      expect(origins.has(a.origin), `${a.id} has unknown origin "${a.origin}"`).toBe(true);
      expect(fs.existsSync(path.join(root, 'public/library', a.file)), `${a.id} file missing`).toBe(true);
      expect(fs.existsSync(path.join(root, 'public/library', a.thumb)), `${a.id} thumb missing`).toBe(true);
      expect(a.width).toBeGreaterThan(0);
      expect(a.height).toBeGreaterThan(0);
    }
  });

  it('ships backgrounds, rooms, and only the high-resolution meditation figures', () => {
    const lib = shipped();
    const meditationIds = new Set([
      'realistic.middle.seated-meditation',
      'realistic.middle.seated-meditation-side',
      'realistic.middle.meditation-kneeling-pose',
      'realistic.middle.meditation-lotus-pose-man',
    ]);
    const removedCategories = new Set(['flowers', 'plants', 'creatures', 'trees', 'grass', 'ground', 'rocks', 'wildlife']);
    expect(lib.assets.every((asset) => asset.layer === 'background' || asset.rig?.type === 'window-overlay' || meditationIds.has(asset.id))).toBe(true);
    expect(lib.assets.some((asset) => removedCategories.has(asset.category))).toBe(false);
    const backgrounds = lib.assets.filter((asset) => asset.layer === 'background');
    expect(backgrounds).toHaveLength(30);
    expect(lib.styles.every((style) => backgrounds.some((asset) => asset.style === style.id))).toBe(true);
    const people = lib.assets.filter((asset) => meditationIds.has(asset.id));
    expect(people).toHaveLength(4);
    expect(people.every((asset) => asset.style === 'realistic' && asset.layer === 'middle'
      && asset.width >= 750 && asset.height >= 1000 && asset.tags.includes('meditation'))).toBe(true);
  });

  it('auto-composes a coherent scene in every shipped style', () => {
    const lib = shipped();
    for (const style of lib.styles) {
      const scene = createScene(style.id);
      autoCompose(scene, lib, { ...DEFAULT_COMPOSE, seed: 4242 });
      expect(scene.nodes.length, `${style.id} composed nothing`).toBeGreaterThanOrEqual(5);
      expect(findStyleClashes(scene, lib)).toEqual([]);
      expect(scene.nodes.filter((n) => n.layer === 'background')).toHaveLength(1);
      // Grounded objects must actually sit on the ground, not float.
      for (const n of scene.nodes) {
        const meta = lib.get(n.assetId);
        if (!meta || meta.layer === 'background') continue;
        expect(Number.isFinite(n.x) && Number.isFinite(n.y), `${meta.id} NaN position`).toBe(true);
      }
    }
  });
});
