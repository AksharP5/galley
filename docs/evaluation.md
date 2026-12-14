# Measuring streaming Markdown

Run `bun run test:browser --measure` after `bun install --frozen-lockfile`. Set `CHROMIUM` if your executable is outside `/usr/bin/chromium`.

The [browser test](../test/measure.mjs) sends the same Markdown to Galley and `react-markdown` in a production React build. It checks that the final HTML matches. Timing starts when React receives an update and ends after layout and scrolling. It excludes paint, networking, the two animation frames between updates and the rest of the app.

## Results

All times are milliseconds. Each column shows `react-markdown` → Galley. The update column sums 24 updates. Opening and finishing are separate.

| Reply | Open | 24 updates | p95 update | Finish |
| --- | ---: | ---: | ---: | ---: |
| Short reply | 0.50 → 0.60 | 9.20 → 8.05 | 0.50 → 0.50 | 0.30 → 0.40 |
| 260 formatted paragraphs | 13.90 → 14.75 | 173.55 → 11.00 | 8.05 → 0.50 | 6.75 → 0.40 |
| Link, list and code before those paragraphs | 13.10 → 13.20 | 200.35 → 10.65 | 9.45 → 0.50 | 7.70 → 0.35 |
| Ten new paragraphs per update | 0.55 → 0.55 | 113.20 → 35.85 | 7.90 → 1.70 | 7.95 → 0.65 |
| Appending lines inside a 1,000-line fence | 8.40 → 4.35 | 187.70 → 51.70 | 10.80 → 2.25 | 3.95 → 0.45 |
| Link defined at the very end of a long reply | 12.75 → 13.15 | 205.05 → 15.85 | 9.70 → 0.75 | 8.65 → 8.95 |

The biggest savings came from skipping work on text that was already on screen. Opening 260 paragraphs cost 0.85 ms more. A late link definition changed the meaning of an earlier paragraph, so Galley parsed the full reply again and took 0.3 ms longer to finish. Small differences can change across runs. The code case uses plain text without a syntax highlighter.

Each cell is the median of four pairs, alternating which renderer ran first after one warm-up per renderer. The p95 is the second slowest update in each reply. The runner used four AMD EPYC virtual CPUs, 8 GB RAM, Debian 13, headless Chromium 154 at 760 × 720, Bun 1.4.4 and the versions in [bun.lock](../bun.lock).

## Check your app

Repeat with your parser options and message sizes. Compare against the simplest change you could make in your own app. If the host already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
