# Demo videos (app screen recordings)

Drop the two converted clips here, then `npm run build`. The landing page
auto-switches each feature phone from the static screenshot to the looping
video **only when the `.mp4` exists** (build-time check in
`src/components/DemoPhone.astro`). No code change needed.

## Exact filenames the page expects

| Feature section | Files (both) |
| --- | --- |
| Position scan (`#scan`) | `scan-position.mp4` + `scan-position.webm` |
| Score-sheet scan (`#review`) | `scan-scoresheet.mp4` + `scan-scoresheet.webm` |

- `.mp4` (H.264) is the universal fallback and is what triggers the switch.
- `.webm` (VP9) is optional but recommended — it's smaller, served first.
- **No poster file needed** — the existing result screenshot is used as the poster.

## Recording tips
- Record the app **full-screen, portrait**, same phone as the screenshots
  (so the aspect ratio matches → no layout shift).
- Show the whole flow in **6–10s**: aim/pick photo → confirm board → best move.
- It loops silently and muted, so no audio and a clean loop point matter most.

## Convert with ffmpeg (strips audio, 640px wide, web-optimized)

```bash
cd landing
RAW=raw-position.mov   # your recording
OUT=scan-position      # -> scan-position.{mp4,webm}
ffmpeg -i "$RAW" -an -vf scale=640:-2 -c:v libx264 -crf 28 -preset slow \
  -movflags +faststart -pix_fmt yuv420p "public/videos/$OUT.mp4"
ffmpeg -i "$RAW" -an -vf scale=640:-2 -c:v libvpx-vp9 -crf 34 -b:v 0 \
  "public/videos/$OUT.webm"
# repeat with RAW=raw-scoresheet.mov OUT=scan-scoresheet
```

Keep each clip ≤ ~2 MB if you can. They lazy-load (only fetched when scrolled
into view) and pause off-screen, so they don't slow first paint or hurt SEO.
