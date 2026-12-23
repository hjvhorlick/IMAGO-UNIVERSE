import { describe, expect, it } from 'vitest';
import { CANVAS_RESOLUTION_LEVELS, canvasDimensionsAtHeight } from '../src/ui/scenePanel';
import { RESOLUTIONS } from '../src/export/exportManager';

describe('canvas resolution presets', () => {
  it('offers resolutions from the app maximum down to lightweight output', () => {
    expect(CANVAS_RESOLUTION_LEVELS.map((level) => level.height)).toEqual([1530, 1080, 720, 480, 360]);
    expect(canvasDimensionsAtHeight(16 / 9, 1530)).toEqual({ width: 2720, height: 1530 });
    expect(canvasDimensionsAtHeight(16 / 9, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(RESOLUTIONS.map((preset) => preset.height)).toEqual([1530, 1080, 720, 480, 360]);
  });

  it('keeps the chosen aspect ratio for portrait and square canvases', () => {
    expect(canvasDimensionsAtHeight(9 / 16, 1530)).toEqual({ width: 860, height: 1530 });
    expect(canvasDimensionsAtHeight(1, 720)).toEqual({ width: 720, height: 720 });
  });
});
