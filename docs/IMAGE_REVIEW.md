# Image review gallery

Run from the repository root:

```sh
python3 tools/image_audit.py
```

Open `http://localhost:8765` in a browser. The standalone local gallery inventories exactly the published assets in `public/library/manifest.json`, one row per app-library image. Offline source-art archives are not included in this gallery. It shows a preview, name/path, available description/tags, pixel dimensions, file size, and whether the manifest currently lists the image as an app-library asset. Use search and filters to narrow the list. Tick the final-column checkbox for each image to delete. Selections now save automatically after each change to `.image-review-review.json` in the repository root, including the full table, tick marks, and linked thumbnail paths, so a page reload does not lose them. Use **Save & export selected removal list** when you also want to download a JSON copy named `image-removal-review.json`.

The gallery lists one row for each manifest asset. Its total row count therefore matches the number of entries in the application library; linked thumbnails are associated with their full-size image and are not standalone rows. Saving is deliberately non-destructive: it does not alter the manifest or delete any files. After saving, the complete table and marked paths can be inspected before applying any deletion.
