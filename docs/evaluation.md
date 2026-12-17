# Measuring streaming Markdown

Galley saves the most work when readers can still see the same code, paragraphs or table rows while the reply grows. If only your saved messages render too often, try React’s `memo` first.

```sh
bun install --frozen-lockfile
bun run test:browser --measure
```

Set `CHROMIUM` if the executable is outside `/usr/bin/chromium`. The [browser test](../test/measure.mjs) renders the same text with both components in one production React bundle, checks that the final HTML matches and prints a JSON record per trial. Both receive every update. Neither uses Galley’s frame scheduler.

## Results

Each cell shows **`react-markdown` → Galley** in milliseconds. Timing begins when React receives the text and ends after layout and scrolling. It excludes network time, paint, the rest of the app and the two animation frames between updates.

**Open** mounts the initial text. **24 updates** adds up the work while the reply grows. **p95** is the second slowest of those updates. **Finish** adds the last text and sets `streaming={false}`.

| Reply | Open | 24 updates | p95 update | Finish |
| --- | ---: | ---: | ---: | ---: |
| One plain paragraph | 0.55 → 0.50 | 12.65 → 9.30 | 0.70 → 0.50 | 0.65 → 0.40 |
| Short GFM reply with custom paragraphs | 0.75 → 0.40 | 16.70 → 9.75 | 0.80 → 0.50 | 0.75 → 0.40 |
| One formatted paragraph and a short reply | 0.70 → 0.65 | 14.80 → 9.05 | 0.80 → 0.50 | 0.70 → 0.30 |
| One 13,600-character paragraph | 3.35 → 1.55 | 57.10 → 24.00 | 3.15 → 1.25 | 2.15 → 0.95 |
| One paragraph with 150 links, code spans and italics | 15.35 → 4.35 | 239.65 → 39.20 | 12.80 → 2.30 | 8.95 → 1.45 |
| 260 formatted paragraphs | 15.05 → 7.30 | 176.05 → 11.15 | 9.45 → 0.60 | 7.15 → 0.45 |
| Same 260 paragraphs with Windows line endings | 13.20 → 7.55 | 196.90 → 12.10 | 10.60 → 0.70 | 7.40 → 0.40 |
| Link, list and code before 260 paragraphs | 17.90 → 7.90 | 201.25 → 11.35 | 11.30 → 0.65 | 9.05 → 0.45 |
| TypeScript generic before 260 paragraphs | 13.20 → 7.35 | 182.25 → 10.25 | 9.10 → 0.60 | 7.00 → 0.40 |
| Mapped type in a fence before 260 paragraphs | 13.50 → 7.45 | 194.55 → 10.30 | 10.30 → 0.60 | 7.30 → 0.40 |
| GFM table and tasks before 260 paragraphs | 30.70 → 13.05 | 573.90 → 14.30 | 31.60 → 0.80 | 27.55 → 0.65 |
| GFM table growing from 190 to 214 rows | 47.45 → 25.55 | 712.25 → 60.60 | 43.30 → 3.95 | 25.70 → 1.05 |
| Same table with a file link on each row | 26.00 → 11.30 | 409.45 → 30.65 | 21.85 → 1.75 | 17.10 → 0.70 |
| List growing from 320 to 344 items | 21.95 → 11.80 | 307.60 → 24.25 | 14.75 → 1.30 | 12.55 → 0.75 |
| Ten new paragraphs per update | 0.45 → 0.30 | 116.35 → 21.40 | 8.70 → 1.15 | 7.35 → 0.60 |
| Appending lines inside a 1,000-line fence | 16.85 → 11.65 | 332.05 → 62.30 | 17.95 → 3.25 | 3.30 → 0.20 |
| 1,000 lines of code inside a numbered step | 18.40 → 16.00 | 409.30 → 74.95 | 23.25 → 3.85 | 7.50 → 1.50 |
| 1,000 lines with shorter fences inside a Markdown example | 8.95 → 4.45 | 182.45 → 44.75 | 9.35 → 2.50 | 2.75 → 0.20 |
| New prose below 80 reference links | 9.20 → 2.90 | 172.25 → 9.05 | 8.90 → 0.50 | 7.15 → 0.55 |
| 24 more references using the same 80 definitions | 8.40 → 2.70 | 191.75 → 14.85 | 10.20 → 0.80 | 7.10 → 0.65 |
| 1,100 lines of array access after a reference link | 17.45 → 11.75 | 380.50 → 49.90 | 17.05 → 2.90 | 4.55 → 1.35 |
| Link defined at the end of a long reply | 14.05 → 7.80 | 209.15 → 12.30 | 10.80 → 0.70 | 8.45 → 1.20 |
| More text after a late link definition | 14.75 → 7.45 | 214.10 → 12.05 | 11.65 → 0.75 | 8.30 → 0.50 |
| Second footnote reference after 260 paragraphs | 22.35 → 8.85 | 360.50 → 29.40 | 17.85 → 1.70 | 13.65 → 1.15 |
| One live reply below 40 saved replies | 4.40 → 1.75 | 64.25 → 8.70 | 3.95 → 0.50 | 2.35 → 0.35 |

Galley was faster than `react-markdown` across every column in all 25 workloads.

Both GFM renderers use `remark-gfm`. The examples have no syntax highlighter. In the history test, wrapping `react-markdown` in `memo` cut the 24 updates from 64.25 to 11.40 ms. Galley took 8.70 ms.

The table shows medians from four alternating rounds after warm-up on an Intel Core i5-14400F running Arch Linux and headless Chromium 155 at 760 x 720, built with Bun 1.4.4 and the versions in [bun.lock](../bun.lock). The command above repeats this run on one machine. Differences of a few tenths of a millisecond vary between runs.

## What changed

Compared against [Galley 217bbb8](https://github.com/AksharP5/galley/commit/217bbb8) on the same machine and Chromium build, direct React rendering for simple prose, flush-left fences, simple definitions, tight lists and pipe-delimited tables removed `unified` processor setup on the hot path and eliminated the earlier open-time regression on reference-link replies.

| Example | What changed | Before → now |
| --- | --- | ---: |
| Opening 80 reference links | Simple `[id]: /url` definitions and references render directly without running `remark-gfm`. | 11.25 → 2.90 ms |
| 24 new citations after 80 definitions | Subsequent reference links resolve directly against the cached simple definition map. | 41.65 → 14.85 ms |
| One paragraph with 150 links | Direct inline rendering skips `unified`, HAST conversion and `toJsxRuntime`. | 77.95 → 39.20 ms |
| List growing from 320 to 344 items | Tight bullet lists with a leading paragraph reuse earlier `<li>` elements directly. | 31.90 → 24.25 ms |
| Fresh-page heap for 880 streamed paragraphs | Calling `Markdown` without an extra wrapper fiber and removing double fragments cut retained heap overhead. | 5.25 → 4.89 MB |

The first row measures initial mount, the next three measure 24 updates, and the last measures post-GC JS heap after 880 streamed paragraphs on a fresh page.

## Inline components

If you pass `components={{ p: Paragraph }}`, Galley now compares the entries before it discards earlier work. In a separate GFM run, creating the mapping and `[remarkGfm]` array on every update took **89.8 → 15.6 ms** across the 24 mixed-reply updates. Moving the props outside the component took **15.9 → 15.1 ms**. Under 40 saved replies, the inline case took **30.65 → 15.10 ms**.

These are medians against 9e21866 from six alternating rounds on one machine with the same browser settings. We used the mixed and history inputs above with stable paragraph, code and list item renderers. Defining a new link component on every update still invalidates the mapping. That history case took **29.95 → 32.15 ms**. Keep component functions stable when you can.

## Opening a reply and keeping it in memory

The **Open** column starts with JavaScript already loaded. For a reply that has finished before it mounts, pass `streaming={false}` to open it as a single document.

Galley keeps React components for settled sections. After 880 plain paragraphs arrived one at a time on a fresh page, the JavaScript heap grew from 2.78 MB to **4.45 → 4.89 MB** (+1.66 vs +2.11 MB). In the single-page benchmark run, heap rose from 5.94 to 7.22 MB and fell to 6.05 MB after replacing the reply. These samples include the page's JavaScript baseline and exclude native DOM and GPU memory.

The browser command samples Galley’s heap after garbage collection every 220 paragraphs. It also checks a stream with 120 link definitions. For the comparison above we used a fresh page per renderer, kept the same bundle and called the same render function with each baseline flag.

## Check your app

Use your own parser options and message sizes. Compare with the simplest change you could make in the host. If it already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
