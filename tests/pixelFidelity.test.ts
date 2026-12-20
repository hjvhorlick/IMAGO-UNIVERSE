import { describe, expect, it } from 'vitest';
import { assertNativeRasterResolution, findRasterUpscales } from '../src/render/pixelFidelity';
import { createAssetNode, createScene } from '../src/scene/sceneModel';
import { testLibrary } from './helpers';

function setup() {
  const library = testLibrary();
  const meta = library.get('enchanted.background.lake')!;
  meta.width = 1920;
  meta.height = 1080;
  const scene = createScene('enchanted');
  scene.nodes.push(createAssetNode(meta, scene));
  return { scene, library };
}

describe('native raster export fidelity', () => {
  it('allows 1:1 and downsampled assets without resampling enlargement', () => {
    const { scene, library } = setup();
    expect(findRasterUpscales(scene, library, 1920, 1080)).toEqual([]);
    expect(() => assertNativeRasterResolution(scene, library, 1280, 720)).not.toThrow();
  });

  it('blocks enlargement and reports the offending source and output dimensions', () => {
    const { scene, library } = setup();
    const issues = findRasterUpscales(scene, library, 3840, 2160);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      name: 'lake', sourceWidth: 1920, sourceHeight: 1080,
      outputWidth: 3840, outputHeight: 2160,
    });
    expect(() => assertNativeRasterResolution(scene, library, 3840, 2160))
      .toThrow(/Native-pixel export blocked/);
  });

  it('accounts for cropped source pixels and ignores hidden assets', () => {
    const { scene, library } = setup();
    scene.nodes[0].crop.w = 0.5;
    expect(findRasterUpscales(scene, library, 1920, 1080)[0].scale).toBe(2);
    scene.nodes[0].visible = false;
    expect(findRasterUpscales(scene, library, 3840, 2160)).toEqual([]);
  });
});
