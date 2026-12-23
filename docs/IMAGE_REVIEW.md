# Image review gallery

Run from the repository root:

```sh
python3 tools/image_audit.py
```

Open `http://localhost:8765` in a browser. The standalone local gallery inventories images in both `assets-src/` and `public/library/`, including transparent/keyed cutouts and the unreferenced library files. It shows a preview, name/path, available description/tags, pixel dimensions, file size, and whether the manifest currently lists the image as an app-library asset. Use search and filters to narrow the list. Tick the final-column checkbox for each image to delete, then choose **Save & export selected removal list**. This writes a complete JSON snapshot, including all rows, tick marks, and linked thumbnail paths, to `.image-review-review.json` in the repository root, and downloads `image-removal-review.json` containing the full table plus the selected removal entries so it can be attached in chat.

The gallery shows full-size artwork rows only; thumbnail files are hidden as standalone rows and attached to their corresponding image. Saving is deliberately non-destructive: it does not alter the manifest or delete any files. After saving, the complete table and marked paths can be inspected before applying any deletion.
