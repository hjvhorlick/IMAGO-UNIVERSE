/** Runtime worlds are the curated non-night background collection. */
import { describe, expect, it } from 'vitest';
import { WORLD_CATEGORIES, backgroundFor, createWorldScene, listWorlds, worldIdOf } from '../src/scene/worlds';
import fs from 'node:fs';
import path from 'node:path';
import { AssetLibrary } from '../src/assets/library';

const ROOT = path.resolve(import.meta.dirname, '..');
function testLibrary() {
  const lib = new AssetLibrary();
  lib.manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/library/manifest.json'), 'utf8'));
  return lib;
}

describe('curated worlds', () => {
  const lib = testLibrary();
  const backgrounds = lib.assets.filter((a) => a.layer === 'background');

  it('ships exactly 30 backgrounds with variety across four non-night looks', () => {
    expect(backgrounds).toHaveLength(30);
    expect(new Set(backgrounds.map((a) => a.style))).toEqual(new Set(['enchanted', 'autumn', 'realistic', 'winter']));
    expect(backgrounds.every((a) => a.style !== 'moonlit' && !a.themes.includes('night'))).toBe(true);
    expect(lib.styles.map((s) => s.id)).not.toContain('moonlit');
  });

  it('lists each background exactly once in a fitting category', () => {
    const worlds = listWorlds(lib);
    expect(worlds).toHaveLength(30);
    expect(worlds.every((w) => w.categoryId !== 'other')).toBe(true);
    expect(worlds.flatMap((w) => w.looks)).toHaveLength(backgrounds.length);
    const categoryIds = WORLD_CATEGORIES.flatMap((c) => c.worlds);
    expect(new Set(categoryIds).size).toBe(categoryIds.length);
    expect(new Set(categoryIds)).toEqual(new Set(worlds.map((w) => w.id)));
    expect(WORLD_CATEGORIES.some((c) => c.id === 'night')).toBe(false);
  });

  it('keeps a mix of woodland, highland, water, coastal, desert and courtyard scenes', () => {
    const ids = new Set(backgrounds.map(worldIdOf));
    for (const id of ['forest-hollow', 'crystal-highlands', 'clearwater-lake', 'ocean-cove',
      'desert-meditation-dawn', 'elevated-bamboo-courtyard-world', 'frostfall-valley']) {
      expect(ids.has(id), `${id} should represent a distinct scene type`).toBe(true);
    }
  });
});

describe('creating a world', () => {
  const lib = testLibrary();

  it('starts with exactly one node: the chosen background, locked', () => {
    const scene = createWorldScene(lib, { worldId: 'enchanted-lake', styleId: 'enchanted', name: 'Lake' });
    expect(scene.nodes).toHaveLength(1);
    expect(scene.nodes[0].layer).toBe('background');
    expect(scene.nodes[0].locked).toBe(true);
    expect(scene.worldId).toBe('enchanted-lake');
  });

  it('refuses a missing background or removed night look', () => {
    expect(() => createWorldScene(lib, { worldId: 'no-such-world', styleId: 'enchanted' })).toThrow();
    expect(() => createWorldScene(lib, { worldId: 'enchanted-lake', styleId: 'moonlit' })).toThrow();
    expect(backgroundFor(lib, 'moonlit-glade', 'moonlit')).toBeUndefined();
  });

  it('derives each world id from its background file name', () => {
    const backgrounds = lib.assets.filter((a) => a.layer === 'background');
    for (const bg of backgrounds) expect(bg.id).toBe(`${bg.style}.background.${worldIdOf(bg)}`);
  });
});
