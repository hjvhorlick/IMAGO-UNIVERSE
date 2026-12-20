import type { Scene } from '../core/types';
import type { AssetLibrary } from '../assets/library';

export interface RasterUpscaleIssue {
  nodeId: string;
  name: string;
  assetId: string;
  sourceWidth: number;
  sourceHeight: number;
  outputWidth: number;
  outputHeight: number;
  scale: number;
}

/**
 * Find raster assets whose placed size asks the renderer to invent pixels.
 * Vector/procedural effects are not assets and are rendered at the output grid.
 * Dimensions are measured after the scene crop and at the requested output size.
 */
export function findRasterUpscales(
  scene: Scene, library: AssetLibrary, outputWidth: number, outputHeight: number,
): RasterUpscaleIssue[] {
  const sx = outputWidth / scene.canvas.width;
  const sy = outputHeight / scene.canvas.height;
  const issues: RasterUpscaleIssue[] = [];

  for (const node of scene.nodes) {
    if (node.kind !== 'asset' || !node.visible) continue;
    const meta = library.get(node.assetId);
    if (!meta) continue; // Missing files are reported by the normal export validation.

    const cropW = Math.max(0.0001, node.crop?.w ?? 1);
    const cropH = Math.max(0.0001, node.crop?.h ?? 1);
    const sourceWidth = meta.width * cropW;
    const sourceHeight = meta.height * cropH;
    const outputNodeWidth = Math.abs(node.width) * sx;
    const outputNodeHeight = Math.abs(node.height) * sy;
    const scale = Math.max(outputNodeWidth / sourceWidth, outputNodeHeight / sourceHeight);

    // A small epsilon avoids false warnings from floating point noise at 1:1.
    if (scale > 1.0001) {
      issues.push({
        nodeId: node.id,
        name: node.name,
        assetId: meta.id,
        sourceWidth: Math.floor(sourceWidth),
        sourceHeight: Math.floor(sourceHeight),
        outputWidth: Math.ceil(outputNodeWidth),
        outputHeight: Math.ceil(outputNodeHeight),
        scale,
      });
    }
  }
  return issues.sort((a, b) => b.scale - a.scale);
}

export function assertNativeRasterResolution(
  scene: Scene, library: AssetLibrary, outputWidth: number, outputHeight: number,
): void {
  const issues = findRasterUpscales(scene, library, outputWidth, outputHeight);
  if (!issues.length) return;
  const examples = issues.slice(0, 5).map((issue) =>
    `${issue.name}: ${issue.sourceWidth}×${issue.sourceHeight} source → ${issue.outputWidth}×${issue.outputHeight} on output (${issue.scale.toFixed(2)}×)`,
  );
  const remaining = issues.length > examples.length ? ` and ${issues.length - examples.length} more` : '';
  throw new Error(
    `Native-pixel export blocked: ${issues.length} raster layer(s) would need upscaling at ${outputWidth}×${outputHeight}. `
    + `${examples.join('; ')}${remaining}. Use higher-resolution source artwork or export at a smaller size. `
    + `No smoothing or AI enlargement is applied.`,
  );
}
