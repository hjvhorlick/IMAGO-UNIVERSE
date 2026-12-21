/**
 * Worlds are the background types. Looks are the styles within a world.
 * Every background in the library must belong to exactly one world category,
 * and a new world starts with its background only.
 */
import { describe, expect, it } from 'vitest';
import { WORLD_CATEGORIES, backgroundFor, createWorldScene, listWorlds, worldIdOf } from '../src/scene/worlds';
import fs from 'node:fs';
import path from 'node:path';
import { AssetLibrary } from '../src/assets/library';

const ROOT = path.resolve(import.meta.dirname, '..');

/** The real shipped library, so the category rules are checked against what the app ships. */
function testLibrary() {
  const lib = new AssetLibrary();
  lib.manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/library/manifest.json'), 'utf8'));
  return lib;
}

describe('world categories', () => {
  const lib = testLibrary();
  const bgs = lib.assets.filter((a) => a.layer === 'background');

  it('lists every background in the library under exactly one world', () => {
    const worlds = listWorlds(lib);
    const ids = worlds.map((w) => w.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(worlds.flatMap((w) => w.looks).length).toBe(bgs.length);
  });

  it('places every world in one category, and no category lists a world twice', () => {
    const listed = WORLD_CATEGORIES.flatMap((c) => c.worlds);
    expect(new Set(listed).size).toBe(listed.length);
    for (const w of listWorlds(lib)) {
      expect(w.categoryId, `${w.id} has no category`).not.toBe('other');
    }
  });

  it('ships native 2.7K master plates for upgraded photographic worlds', () => {
    for (const id of ['clearwater-lake', 'forest-stream', 'clearwater-waterfall', 'clearwater-river', 'clearwater-bird', 'alpine-lake', 'ocean-cove', 'woodland-waterfall', 'forest-pond', 'mountain-river', 'rocky-highland-lake', 'woodland-river-bend', 'quiet-coastal-cove', 'temple-garden-background', 'sunlit-yoga-studio', 'misty-mountain-yoga-retreat', 'desert-meditation-dawn', 'woodland-yoga-deck', 'autumn-zen-garden', 'coastal-cliff-retreat', 'bamboo-pavilion-retreat', 'mountain-lake-sanctuary', 'rainy-moss-garden', 'pine-forest-retreat', 'waterfall-garden-world', 'alpine-meadow-retreat', 'willow-river-marsh', 'misty-waterfall-basin']) {
      const plate = lib.get(`realistic.background.${id}`);
      expect(plate, `${id} missing`).toBeTruthy();
      expect(plate!.width).toBe(2720);
      expect(plate!.height).toBe(1530);
    }
  });

  it('holds the photographic worlds in the realistic category', () => {
    const realistic = WORLD_CATEGORIES.find((c) => c.id === 'realistic');
    expect(realistic).toBeTruthy();
    expect(realistic!.worlds).toEqual([
      'clearwater-lake', 'forest-stream', 'clearwater-waterfall', 'clearwater-bird', 'clearwater-river',
      'alpine-lake', 'ocean-cove', 'woodland-waterfall', 'forest-pond', 'mountain-river',
      'rocky-highland-lake', 'woodland-river-bend', 'quiet-coastal-cove', 'temple-garden-background',
      'sunlit-yoga-studio', 'misty-mountain-yoga-retreat', 'desert-meditation-dawn', 'woodland-yoga-deck',
      'autumn-zen-garden', 'coastal-cliff-retreat', 'bamboo-pavilion-retreat', 'mountain-lake-sanctuary',
      'rainy-moss-garden', 'pine-forest-retreat', 'waterfall-garden-world', 'alpine-meadow-retreat',
      'willow-river-marsh', 'misty-waterfall-basin', 'elevated-stone-garden-world', 'elevated-woodland-stream', 'elevated-bamboo-courtyard-world', 'elevated-alpine-pond-world', 'elevated-rain-garden-world', 'elevated-desert-courtyard-world', 'elevated-maple-courtyard-world', 'elevated-lakeside-cabin-world', 'elevated-creek-footbridge-world', 'elevated-rocky-cove-world',
    ]);
    const realisticWorlds = listWorlds(lib).filter((w) => w.categoryId === 'realistic').map((w) => w.id);
    expect(realisticWorlds.sort()).toEqual([
      'alpine-lake', 'alpine-meadow-retreat', 'autumn-zen-garden', 'bamboo-pavilion-retreat', 'clearwater-bird', 'clearwater-lake', 'clearwater-river',
      'clearwater-waterfall', 'coastal-cliff-retreat', 'desert-meditation-dawn', 'elevated-alpine-pond-world', 'elevated-bamboo-courtyard-world', 'elevated-creek-footbridge-world', 'elevated-desert-courtyard-world', 'elevated-lakeside-cabin-world', 'elevated-maple-courtyard-world', 'elevated-rain-garden-world', 'elevated-rocky-cove-world', 'elevated-stone-garden-world', 'elevated-woodland-stream', 'forest-pond', 'forest-stream', 'misty-mountain-yoga-retreat', 'misty-waterfall-basin',
      'mountain-lake-sanctuary', 'mountain-river', 'ocean-cove', 'pine-forest-retreat',
      'quiet-coastal-cove', 'rainy-moss-garden', 'rocky-highland-lake', 'sunlit-yoga-studio', 'temple-garden-background',
      'waterfall-garden-world', 'willow-river-marsh', 'woodland-river-bend', 'woodland-waterfall', 'woodland-yoga-deck',
    ]);
  });

  it('treats the three styles as looks of the same world, not as separate worlds', () => {
    const multi = listWorlds(lib).filter((w) => w.looks.length > 1);
    expect(multi.length).toBeGreaterThan(0);
    for (const w of listWorlds(lib)) {
      expect(['enchanted', 'moonlit', 'autumn']).not.toContain(w.id);
    }
  });
});

describe('creating a world', () => {
  const lib = testLibrary();

  it('starts with exactly one node: the chosen background, locked', () => {
    const w = listWorlds(lib).find((x) => x.id === 'enchanted-lake')!;
    const scene = createWorldScene(lib, { worldId: w.id, styleId: w.looks[0], name: 'Lake' });
    expect(scene.nodes.length).toBe(1);
    expect(scene.nodes[0].layer).toBe('background');
    expect(scene.nodes[0].locked).toBe(true);
    expect(scene.worldId).toBe('enchanted-lake');
  });

  it('switches look within the same world without changing the world', () => {
    const w = listWorlds(lib).find((x) => x.looks.length > 1)!;
    const other = w.looks[1];
    const scene = createWorldScene(lib, { worldId: w.id, styleId: other });
    expect(scene.styleId).toBe(other);
    expect(scene.worldId).toBe(w.id);
    expect(scene.nodes[0].assetId).toBe(`${other}.background.${w.id}`);
  });

  it('refuses a look that the world does not have', () => {
    expect(() => createWorldScene(lib, { worldId: 'no-such-world', styleId: 'enchanted' })).toThrow();
    expect(backgroundFor(lib, 'no-such-world', 'enchanted')).toBeUndefined();
  });

  it('derives the world id from the background file name', () => {
    for (const bg of lib.assets.filter((a) => a.layer === 'background')) {
      expect(bg.id).toBe(`${bg.style}.background.${worldIdOf(bg)}`);
    }
  });
});
