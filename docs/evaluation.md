# Measuring streaming Markdown

Run `bun run test:browser --measure` after `bun install --frozen-lockfile`. Set `CHROMIUM` if your executable is outside `/usr/bin/chromium`.

The [browser test](../test/measure.mjs) sends the same Markdown to Galley and `react-markdown` in a production React build. It checks that the final HTML matches. Timing starts when React receives an update and ends after layout and scrolling. It excludes paint, networking, the two animation frames between updates and the rest of the app.

## Results

All times are milliseconds. Each column shows `react-markdown` → Galley. The update column sums 24 updates. Opening and finishing are separate.

| Reply | Open | 24 updates | p95 update | Finish |
| --- | ---: | ---: | ---: | ---: |
| One plain paragraph | 0.80 → 0.85 | 16.45 → 17.45 | 0.80 → 0.85 | 0.70 → 0.70 |
| One formatted paragraph and a short reply | 1.00 → 1.20 | 19.10 → 16.10 | 1.00 → 0.80 | 0.80 → 0.70 |
| 260 formatted paragraphs | 12.15 → 12.45 | 186.50 → 20.85 | 10.45 → 1.05 | 6.75 → 0.90 |
| Same 260 paragraphs with Windows line endings | 11.30 → 13.80 | 176.70 → 22.35 | 10.05 → 1.05 | 7.20 → 0.80 |
| Link, list and code before 260 paragraphs | 12.20 → 12.80 | 195.25 → 19.80 | 9.80 → 0.90 | 8.35 → 0.85 |
| Ten new paragraphs per update | 0.70 → 0.80 | 114.50 → 49.70 | 7.95 → 2.75 | 7.30 → 1.00 |
| Appending lines inside a 1,000-line fence | 7.95 → 4.05 | 160.70 → 52.50 | 8.90 → 2.60 | 3.05 → 0.60 |
| Link defined at the end of a long reply | 11.90 → 12.30 | 183.95 → 19.60 | 8.95 → 0.95 | 7.85 → 8.55 |
| One live reply below 40 saved replies | 2.90 → 2.95 | 50.70 → 17.25 | 2.40 → 0.80 | 2.05 → 0.65 |

Compared with the previous Galley build, 24 updates fell from 182.80 to 22.35 ms with Windows line endings and from 53.15 to 17.25 ms with 40 saved replies. The plain paragraph rose from 17.20 to 17.45 ms. Adding ten paragraphs per update rose from 46.50 to 49.70 ms. Run times overlapped in both slower cases.

For the 40-reply thread, wrapping `react-markdown` in React’s `memo` brought update work down from 50.70 to 15.90 ms. Galley took 17.25 ms. If your only problem is re-rendering unchanged history, try `memo` first. Both approaches need stable props.

A long reply can cost more to open. In a separate test of 40 openings per renderer with Windows line endings, median opening time was 10.0 ms for `react-markdown` and 10.9 ms for Galley. Use `streaming={false}` for saved replies to skip splitting. A late link definition can require parsing the full document again. The code case uses plain text without a highlighter.

Each cell is the median of eight measurements across two machines. Each ran four rounds after one warm-up, reversing order every round. The comparison also included [the previous build](https://github.com/AksharP5/galley/commit/811b5d1bea880a0a4eb3bc2b0c71f3b74bbd85c7) in the same production bundle. The p95 is the second slowest of 24 updates. The checked-in command runs one set of four rounds without the previous build. Both runs used Debian 13, AMD EPYC virtual CPUs, headless Chromium 154 at 760 × 720, Bun 1.4.4 and the versions in [bun.lock](../bun.lock).

## Check your app

Repeat with your parser options and message sizes. Compare against the simplest change you could make in your own app. If the host already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
