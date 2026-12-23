import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/animation/effects';
import { ANIMATION_LABEL } from '../src/core/types';

const ROOT = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/library/manifest.json'), 'utf8')) as {
  assets: { id: string; file: string; thumb: string; animations: string[] }[];
};

describe('runtime library integrity', () => {
  it('keeps every shipped effect ID unique', () => {
    const ids = EFFECTS.map((effect) => effect.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('only advertises animation techniques with UI labels', () => {
    const known = new Set(Object.keys(ANIMATION_LABEL));
    const unsupported = [...new Set(manifest.assets.flatMap((asset) => asset.animations))]
      .filter((animation) => !known.has(animation));
    expect(unsupported).toEqual([]);
  });

  it('has real files for all manifest images and thumbnails', () => {
    for (const asset of manifest.assets) {
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.file)), `${asset.id} image`).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.thumb)), `${asset.id} thumbnail`).toBe(true);
    }
  });
});
