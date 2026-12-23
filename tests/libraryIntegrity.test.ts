import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/library/manifest.json'), 'utf8')) as {
  assets: { id: string; file: string; thumb: string }[];
};

describe('runtime library integrity', () => {
  it('has real files for all manifest images and thumbnails', () => {
    for (const asset of manifest.assets) {
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.file)), `${asset.id} image`).toBe(true);
      expect(fs.existsSync(path.join(ROOT, 'public/library', asset.thumb)), `${asset.id} thumbnail`).toBe(true);
    }
  });
});
