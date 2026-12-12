# Workflow: add images

1. Use authorized, authentic photos. Stock photos must not pose as the business's own work.
2. Export WebP (or AVIF) at most 2000px wide, quality ~75–80; keep a JPEG/PNG only for social sharing images (1200×630).
3. Save under `sites/<id>/public/images/<area>/<name>.webp` with a descriptive file name (`decommissioning-press-removal.webp`).
4. Reference as `/site/images/<area>/<name>.webp` with the real `width` and `height` (prevents layout shift) and an `alt` that says what the photo shows.
5. `rightsCleared: true` only after the business confirms ownership/permission. Production builds reject uncleared images.
6. The first image in a page's hero loads eagerly; everything else lazy-loads automatically.
