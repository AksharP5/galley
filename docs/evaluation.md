# Measuring streaming Markdown

Run `bun run test:browser --measure` after `bun install --frozen-lockfile`. Set `CHROMIUM` if your executable is outside `/usr/bin/chromium`.

The [browser test](../test/measure.mjs) sends the same Markdown to Galley and `react-markdown` in a production React build. It checks that the final HTML matches. Timing starts when React receives an update and ends after layout and scrolling. It excludes paint, networking, the two animation frames between updates and the rest of the app.

## Results

Each cell shows milliseconds for `react-markdown` → Galley. **24 updates** is total rendering work across the stream. It excludes the initial open and final update. **p95** is the second slowest of the 24 updates.

| Reply | Open | 24 updates | p95 update | Finish |
| --- | ---: | ---: | ---: | ---: |
| One plain paragraph | 0.70 → 0.80 | 17.05 → 14.85 | 0.80 → 0.70 | 0.70 → 0.60 |
| One formatted paragraph and a short reply | 1.00 → 1.10 | 19.20 → 13.60 | 1.00 → 0.70 | 0.75 → 0.60 |
| One 13,600-character paragraph | 2.35 → 1.55 | 52.85 → 36.95 | 2.40 → 1.80 | 2.15 → 1.45 |
| 260 formatted paragraphs | 11.45 → 12.85 | 195.20 → 17.60 | 10.90 → 0.90 | 7.65 → 0.70 |
| Same 260 paragraphs with Windows line endings | 12.25 → 11.10 | 163.50 → 15.05 | 8.00 → 0.70 | 6.55 → 0.60 |
| Link, list and code before 260 paragraphs | 11.65 → 13.20 | 189.40 → 15.10 | 9.25 → 0.70 | 8.00 → 0.60 |
| TypeScript generic before 260 paragraphs | 11.45 → 13.05 | 178.20 → 17.10 | 8.65 → 0.85 | 7.10 → 0.70 |
| Mapped type in a fence before 260 paragraphs | 11.90 → 12.30 | 182.20 → 15.95 | 9.00 → 0.80 | 7.45 → 0.70 |
| GFM table and tasks before 260 paragraphs | 16.70 → 18.35 | 308.70 → 22.60 | 13.75 → 1.10 | 12.65 → 1.00 |
| List growing from 320 to 344 items | 18.55 → 19.40 | 297.65 → 116.65 | 14.25 → 5.25 | 12.30 → 4.55 |
| Ten new paragraphs per update | 0.70 → 0.65 | 117.25 → 40.65 | 10.05 → 2.00 | 7.90 → 0.85 |
| Appending lines inside a 1,000-line fence | 7.70 → 3.80 | 153.25 → 50.00 | 7.45 → 2.25 | 3.15 → 0.65 |
| Link defined at the end of a long reply | 11.65 → 12.75 | 196.00 → 16.15 | 9.70 → 0.80 | 8.70 → 9.10 |
| One live reply below 40 saved replies | 3.10 → 4.30 | 52.80 → 14.65 | 2.50 → 0.70 | 2.15 → 0.60 |

Long replies benefit most when new text leaves the earlier sections alone. In the GFM case both renderers use `remark-gfm`. The code case uses plain text without a highlighter. No test batches or drops updates.

- **Opening a reply.** Galley does extra work to find safe boundaries. In a separate check of 48 mounts per renderer, opening the formatted prose took 11.1 → 11.5 ms and the GFM example took 17.0 → 17.3 ms. Use `streaming={false}` for saved replies to skip this work.
- **Finishing a reply.** A late link definition can change text anywhere in the document. Resolving it took 8.70 → 9.10 ms in this run.
- **Saved history.** Wrapping `react-markdown` in React’s `memo` brought the 40-reply update total down to 16.40 ms. Galley took 14.65 ms. Try `memo` first if the only problem is unchanged messages rendering again. Both approaches need stable props.

Each cell is the median of eight measurements on two AMD EPYC virtual machines running Debian 13 and headless Chromium 154 at 760 × 720. Each machine ran four rounds after a warm-up, reversing the order every round. Builds used Bun 1.4.4 and the versions in [bun.lock](../bun.lock). The checked-in command runs four measured rounds on one machine.

## Changes from the previous build

We also included [Galley 78ad803](https://github.com/AksharP5/galley/commit/78ad8038b5e426cf4fecce03d78f405df44c8b30) in the same production bundle. To compare revisions, run the same workloads with a separate import of the earlier Markdown component. Give it the same props and `remark-gfm` for the GFM case.

Across 24 updates, formatted prose fell from 22.65 to 17.60 ms, the mapped type example from 188.75 to 15.95 ms, GFM from 309.05 to 22.60 ms and the list from 305.20 to 116.65 ms. Code was effectively unchanged at 49.70 → 50.00 ms, with overlapping runs.

## Retained memory

Short text slices can keep a whole earlier reply alive in V8. The browser command appends 880 plain paragraphs, collects garbage every 220 updates and reports JavaScript heap bytes. The last sample replaces the reply to check that memory can be reclaimed.

In one separate Chromium run with all three versions bundled, the live page used **37.77 MB** with the previous Galley, **5.53 MB** with this version and **4.65 MB** with `react-markdown` after 880 paragraphs. Galley still keeps React components for completed sections. These figures include the page’s JavaScript baseline, exclude native DOM and GPU memory, and vary with browser and build.

## Check your app

Repeat with your parser options and message sizes. Compare against the simplest change you could make in your own app. If the host already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
