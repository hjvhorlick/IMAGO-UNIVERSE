# Image review gallery

Run from the repository root:

```sh
python3 tools/image_audit.py
```

Open `http://localhost:8765` in a browser. The standalone local gallery inventories images in both `assets-src/` and `public/library/`, including transparent/keyed cutouts and the unreferenced library files. It shows a preview, name/path, available description/tags, pixel dimensions, file size, and whether the manifest currently lists the image as an app-library asset. Use search and filters to narrow the list. Mark candidates with the final-column checkbox and use **Export selected removal list** to save a CSV for review.

The gallery shows full-size artwork rows only; thumbnail files are hidden as standalone rows and attached to their corresponding image. Marking a row includes its linked thumbnail path in the exported CSV. The gallery is deliberately non-destructive: marking or exporting does not alter the manifest or delete any files. Review exported paths before making any library changes.
