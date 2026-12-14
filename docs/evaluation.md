# Measuring streaming Markdown

Run `bun run test:browser --measure` after `bun install --frozen-lockfile`. Set `CHROMIUM` if your executable is outside `/usr/bin/chromium`.

The [browser test](../test/measure.mjs) sends the same Markdown to Galley and `react-markdown` in a production React build. It checks that the final HTML matches. Timing starts when React receives an update and ends after layout and scrolling. It excludes paint, networking, the two animation frames between updates and the rest of the app.

## Results

All times are milliseconds. Each column shows `react-markdown` → Galley. The update column sums 24 updates. Opening and finishing are separate.

| Reply | Open | 24 updates | p95 update | Finish |
| --- | ---: | ---: | ---: | ---: |
| Short reply | 0.75 → 0.80 | 13.40 → 11.95 | 0.70 → 0.65 | 0.55 → 0.45 |
| 260 formatted paragraphs | 13.55 → 13.05 | 207.30 → 16.95 | 9.50 → 0.85 | 7.75 → 0.65 |
| Link, list and code before those paragraphs | 14.95 → 16.45 | 224.70 → 17.60 | 10.60 → 0.80 | 8.90 → 0.70 |
| Ten new paragraphs per update | 0.40 → 0.40 | 122.80 → 35.40 | 8.55 → 1.80 | 8.15 → 0.70 |
| Appending lines inside a 1,000-line fence | 8.95 → 4.55 | 194.20 → 54.40 | 10.45 → 2.35 | 4.20 → 0.40 |
| Link defined at the very end of a long reply | 13.80 → 14.25 | 217.00 → 15.50 | 10.15 → 0.75 | 9.75 → 10.25 |

The biggest savings came from skipping work on text that was already on screen. Opening mixed content cost 1.5 ms more. A late link definition changed the meaning of an earlier paragraph, so Galley parsed the full reply again and took 0.5 ms longer to finish. Small differences can change across runs. The code case uses plain text without a syntax highlighter.

Each cell is the median of four pairs, alternating which renderer ran first after one warm-up per renderer. The p95 is the second slowest update in each reply. The runner used four AMD EPYC virtual CPUs, 8 GB RAM, Debian 13, headless Chromium 154 at 760 × 720, Bun 1.4.4 and the versions in [bun.lock](../bun.lock).

## Check your app

Repeat with your parser options and message sizes. Compare against the simplest change you could make in your own app. If the host already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
