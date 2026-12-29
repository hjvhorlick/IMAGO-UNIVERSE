# Runtime artwork

## What the app ships

`public/library/` is the runtime artwork catalog loaded by the app. It contains 81 entries: 30 curated non-night backgrounds, 47 complete room/window overlays, and four high-resolution people in meditation poses. The Moonlit look and night backgrounds are not shipped; Moonlit room artwork remains available as universal room overlays. Standalone plants, animals, furniture, and other scene overlays are excluded. Each runtime entry has a full WebP used for rendering/video export and a smaller browsing thumbnail.

Procedural animation techniques and atmospheric effects remain in application code. They are not artwork files.

## Source artwork

Original and intermediate source plates are intentionally **not stored in this repository**. The app does not need them to run or export video. The offline asset-preparation pipeline can still be run with a separately backed-up source archive:

```sh
npm run assets -- --src /path/to/source-art-archive
```

The pipeline requires Pillow and NumPy and publishes only the curated backgrounds, room/window overlays, and four allowed meditation figures. Do not restore source plates into this repository; keep them in external storage if they need to be preserved.

## Catalog

See [ASSET_CATALOG.md](ASSET_CATALOG.md) for every published runtime image and its thumbnail.
