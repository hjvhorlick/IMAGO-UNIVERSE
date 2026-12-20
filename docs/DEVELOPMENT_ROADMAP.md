# Imago Universe — development and quality roadmap

**Status date: 2026-12-20.** This plan is based on the current repository, test/build/audit results, and a review of browser media-encoding and dependency upgrade guidance. Priorities are ordered by user risk and release value, not by feature novelty.

## Current verified baseline

- 206 automated tests pass (19 test files); strict TypeScript check and production build pass.
- Still rendering, scene composition, loop analysis, project ZIP round trips, and many pixel-level animation/render properties are exercised in automated tests.
- Video export's frame plan and tiling logic are unit-tested, but this environment cannot run a browser encoder or play back an exported file. A passing test suite is **not** proof of a valid MP4, actual 4K detail, real-time export speed, hardware encoding, or browser storage behavior.
- The app's single master output is 2.7K (2720×1530 at 16:9). Native-pixel export disables image smoothing and blocks output when any visible raster asset would have to be enlarged; 2.7K exports therefore require sufficiently large source artwork. Neither a larger output file nor a larger canvas creates detail absent from source art.
- Before this pass, npm audit reported 6 issues (3 critical, 3 moderate) in dev/build dependencies, and `mp4-muxer` was deprecated. After upgrading Vite and Vitest, `npm audit` reports 0 vulnerabilities. Video muxer migration is still a roadmap item.

## Work already started in this branch

GitHub research: the user's **Scenering** project contains a relevant resolution/export implementation in [PR #74](https://github.com/hjvhorlick/Scenering/pull/74): strict canvas-to-encoder dimensions, H.264 level support for higher resolutions, final-resolution image smoothing, pixel-rate-based bitrate targets and post-render validation. [PR #78](https://github.com/hjvhorlick/Scenering/pull/78) adds bounded deadlines and cancellation around long rendering/package operations. These are useful design references rather than a drop-in library: Scenering is a separate application with different rendering and asset pipelines.

1. Upgraded Vite to 8.4.4 and Vitest to 5.1.2 to resolve the audited development-tool advisories. Lockfile updated; Vitest 5 passes all 206 tests in this environment.
2. Added resolution- and frame-rate-aware H.264 bitrate recommendations. The baseline uses the existing 1080p30 quality presets scaled by pixel rate, with 4K high/master targets up to a capped 120 Mbps. The manual bitrate control now supports up to 120 Mbps and remains user-adjustable until resolution, FPS, or quality changes. These are sensible starting targets, not universal encoder guarantees.
3. Added tests proving 1080p30 and 4K30/60 recommendations and fallback behavior.
4. Switched the compositor, pooled deformation scratch surfaces, and waterfall scratch surfaces to nearest-source-pixel sampling (no Canvas2D smoothing). Added native-raster coverage analysis that blocks still/video export when a visible raster layer would need enlargement, including crop-aware source dimensions.

## Priority 0 — make 2.7K exports trustworthy

### P0.1: Establish a real-browser encode and playback matrix

Run on physical Chrome/Edge and Safari hardware where possible (include Windows with Intel/NVIDIA, macOS Apple Silicon, and one lower-power machine). Record browser/OS/GPU, requested config, selected codec/profile, export time, final size, dimensions, frame rate, duration, and playback result.

Acceptance:
- 15-second 2.7K MP4 at 30 fps encodes and plays from beginning to end in VLC and a mainstream browser/editor.
- A 4K60 test succeeds where that exact encoder config is supported; unsupported configurations fail before rendering with a useful fallback suggestion.
- File duration/frame count and timestamps match requested values; first frame and loop/repeat boundary decode correctly.
- Stress case exercises cancel, encoder exception, disk-full/quota, tab interruption, and cleanup without losing the editable project.
- Run a 5-minute tiled loop and inspect seams visually and in an editor. Keep full-frame/windowed export as a separate, honest slower path.

### P0.2: Make capability detection reflect reality

`VideoEncoder.isConfigSupported()` is a config support probe, not a guarantee of sustained 4K throughput or a reliable identification of the actual hardware path. Probe the exact dimensions, FPS, bitrate and profile; retain the accepted config; attempt `configure()` and handle failure; present “supported/unsupported” rather than claiming hardware acceleration unless the browser provides verifiable evidence. Consider a small opt-in encode benchmark and cache its result per session/config. WebCodecs support is browser-, OS-, driver- and codec-dependent; 4K is not a universal promise.

### P0.3: Improve 4K quality signal and source-aware messaging

- Keep adaptive bitrate recommendations; validate the recommended rates against real output and encoder rate control. Avoid asserting that a bitrate guarantees quality.
- Expose the native-raster preflight as a friendly asset-by-asset UI report, rather than only a render-time error. Explain “4K output size” versus “native 4K source detail,” and guide replacement of low-resolution sources.
- Check that compositor scaling, crops, effects, shadows, and water mesh code remain correct at high output dimensions. Test 4K output for pixel bounds and compare downscaled 4K against the existing 1080p render for regressions.
- Add optional high-quality still PNG and a 4K still pipeline check; current 40 MP limit is ample, but browser canvas and memory limits still vary.

### P0.4: Add browser-level export regression coverage

Create a dedicated browser test harness (Playwright or WebDriver) for save-dialog interaction, WebCodecs config support, actual MP4/WebM creation, file metadata, playback, IndexedDB, OPFS and cancellation. Keep native pixel tests for render determinism; do not use jsdom as a substitute for media APIs. Use short test clips in CI and keep hardware-specific performance tests as a documented manual/release checklist.

## Priority 1 — safer and more capable media pipeline

1. **Migrate from deprecated `mp4-muxer` to Mediabunny.** Its author marks `mp4-muxer` unmaintained and describes Mediabunny as its successor, with audio tracks, more formats/codecs and pipeline/backpressure support. Migrate in a separate change, preserve deterministic frame tiling and disk streaming, and test resulting MP4 files on real players before removing the old dependency.
2. **Audio track export.** After migration, decode/trim/resample the user's imported audio, loop/crossfade only according to explicit settings, encode AAC/Opus where supported, and mux with the video. Probe audio encoder support separately; never silently omit audio. Keep a deliberate “silent video” setting and explain unsupported codec cases.
3. **Worker-based rendering and encoding.** Move CPU-heavy rendering/encoding off the UI thread when transferable canvas/OffscreenCanvas support allows it. Keep a fallback path. Add bounded queues, progress/cancellation messages, and responsiveness tests.
4. **Crash-resilient long exports.** Prefer user-selected file streams; validate OPFS quota with safety margin; add resumable/restartable jobs only if the muxer/container format supports safe checkpoints. Keep cleanup and partial-file behavior explicit.
5. **Color and codec choices.** Define an SDR color-space policy first. Investigate AV1/HEVC only after interoperability, licensing/distribution, and capability testing; keep broadly compatible H.264 MP4 as the dependable baseline. Do not claim HDR or 10-bit unless the entire render/encode/container/player chain is validated.

## Priority 2 — make existing workflows easier to learn

### First-session guidance
- Add a skippable, short guided start: choose a world, add an object, drag/resize, add motion, preview, export.
- Provide contextual empty-state actions and a small sample project that users can safely modify.
- Add keyboard shortcut discoverability, a searchable command/action palette, undo/redo labels, and confirm/destructive-action affordances.

### Editing and navigation
- Add multi-select, alignment/distribution, group/ungroup, and duplicate-in-place once selection semantics and undo history are specified.
- Add a compact timeline/playhead for scrubbing and setting preview time; preserve procedural-loop controls. Keyframes should be a separate product decision, not silently bolted onto the loop manager.
- Make selection, layer, lock/hide, snapping, canvas zoom and crop state more explicit. Ensure essential canvas operations have keyboard alternatives and accessible names/focus states.
- Improve library discovery: categories and style filters that combine predictably, recent/favorite assets, asset preview/details, and clear why-an-asset-is-hidden messaging.
- Replace browser `prompt()` custom-duration entry with a validated inline field/dialog, and preserve custom bitrate edits reliably.

### Project safety and portability
- Add autosave/recovery snapshots and clear storage quota status. Offer explicit export/backup of project files; browser-local projects must not be implied to be cloud-synced.
- Validate imported media (size/type/dimensions), surface IndexedDB failures as actionable UI, and test reload/upgrade/migration paths.
- Consider optional user-supplied custom image collections with provenance metadata and duplicate detection.

### Accessibility, responsive layout, and performance
- Audit keyboard-only operation, contrast, reduced-motion preference, screen reader semantics, focus management in dialogs, and touch target sizes.
- Add responsive/tablet layout and touch gesture testing (pinch zoom, pan, drag) without blocking desktop workflows.
- Profile real browsers with large scenes and 4K exports. Make preview quality and export quality clearly separate. Add memory/performance telemetry that is local-only and opt-in.

## Priority 3 — improve the existing creative product

- Grow the curated art catalog based on user demand; commission genuinely independent looks rather than relying only on palette grades. Track license/provenance and style compatibility for each contribution.
- Add seasonal/day-night/weather variations as controlled, undoable scene presets after design review; keep world art and effects composable.
- Expand animation controls with per-node speed/phase and useful scene-wide synchronization controls; retain exact periodic behavior and Loop Manager honesty.
- Add more robust automated scene validation: invalid/missing asset references, off-canvas objects, duplicate backgrounds, and potentially expensive export plans.
- Add snapshot-based visual regression samples for all styles and supported canvas aspect ratios, with intentionally reviewed baselines.

## Release gates

A release claiming “4K-ready” should pass all of the following:

1. Automated tests, typecheck, production build, and zero known npm audit findings.
2. Browser test exports for supported 4K30 H.264 and at least one WebM fallback; real files open/play and metadata is correct.
3. At least one real 4K60 run on hardware that reports support; otherwise UI correctly says unsupported rather than implying success.
4. 4K visual inspection confirms there are no scaling seams, missing layers, alpha artifacts, or editor UI leakage; source-upscale caveat is visible where applicable.
5. Long tiled export, cancellation, direct save, OPFS quota failure, and low-memory fallback are tested and documented.
6. Release notes distinguish “4K raster output supported” from “native 4K source artwork” and “real-time 4K encoding.”

## Research references

- [W3C WebCodecs specification](https://www.w3.org/TR/webcodecs/) — `isConfigSupported`, encoder config fields, and hardware acceleration as a hint with device-specific tradeoffs.
- [MDN: VideoEncoder.isConfigSupported](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/isConfigSupported_static) — configuration preflight and API availability caveats.
- [Chrome for Developers: D3D12 video encoding](https://developer.chrome.com/blog/d3d12-video-encoding?hl=en) — codec/profile availability is hardware and driver dependent; verify with the exact config.
- [Mediabunny migration guide](https://github.com/Vanilagy/mp4-muxer/blob/main/MIGRATION-GUIDE.md) and [mp4-muxer project notice](https://github.com/Vanilagy/mp4-muxer) — current muxer is deprecated; migration brings pipeline/backpressure and audio muxing capabilities.
- [Vitest migration guide](https://vitest.dev/guide/migration/) — Vitest 5 Node/Vite requirements and migration differences. This repository's updated Node 22.22.3 runtime satisfies the documented minimum.
