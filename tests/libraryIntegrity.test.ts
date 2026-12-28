import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/library/manifest.json'), 'utf8')) as {
  assets: { id: string; file: string; thumb: string; layer: string; width: number; height: number; alpha: boolean }[];
};

describe('runtime library integrity', () => {
  it('has real files for all manifest images and thumbnails', () => {
    for (const asset of manifest.assets) {
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.file)), `${asset.id} image`).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.thumb)), `${asset.id} thumbnail`).toBe(true);
    }
  });

  it('has no orphaned foreground or middle images left outside the app manifest', () => {
    const referenced = new Set(manifest.assets.map((asset) => path.normalize(asset.file)));
    const library = path.join(ROOT, 'public/library');
    for (const style of fs.readdirSync(library)) {
      for (const layer of ['foreground', 'middle']) {
        const folder = path.join(library, style, layer);
        if (!fs.existsSync(folder)) continue;
        for (const entry of fs.readdirSync(folder, { recursive: true })) {
          const relFromLayer = String(entry).replaceAll('\\\\', '/');
          if (relFromLayer.startsWith('thumbs/')) continue;
          const relative = path.normalize(path.join(style, layer, relFromLayer));
          const full = path.join(folder, String(entry));
          if (fs.statSync(full).isFile()) {
            expect(referenced.has(relative), `orphaned overlay ${relative}`).toBe(true);
          }
        }
      }
    }
  });

  it('keeps only exact 2720 by 1530 backgrounds in the app library', () => {
    const backgrounds = manifest.assets.filter((asset) => asset.layer === 'background');
    const listed = new Set(backgrounds.map((asset) => asset.file));
    const library = path.join(ROOT, 'public/library');
    const actual: string[] = [];
    for (const style of fs.readdirSync(library)) {
      const folder = path.join(library, style, 'background');
      if (!fs.existsSync(folder)) continue;
      for (const entry of fs.readdirSync(folder, { recursive: true })) {
        const rel = String(entry).replaceAll('\\\\', '/');
        if (rel.includes('/thumbs/') || rel.startsWith('thumbs/')) continue;
        const full = path.join(folder, String(entry));
        if (fs.statSync(full).isFile()) actual.push(`${style}/background/${rel}`);
      }
    }
    expect(backgrounds.every((asset) => asset.width === 2720 && asset.height === 1530 && !asset.alpha)).toBe(true);
    expect(actual.sort()).toEqual([...listed].sort());
  });
});
