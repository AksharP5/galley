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
| One plain paragraph | 0.60 → 0.45 | 13.55 → 11.90 | 0.65 → 0.65 | 0.45 → 0.35 |
| Short GFM reply with custom paragraphs | 0.60 → 0.60 | 14.70 → 11.35 | 0.70 → 0.60 | 0.55 → 0.45 |
| One formatted paragraph and a short reply | 0.80 → 0.70 | 15.80 → 11.60 | 0.75 → 0.55 | 0.60 → 0.40 |
| One 13,600-character paragraph | 3.00 → 1.60 | 58.05 → 24.55 | 2.60 → 1.10 | 2.25 → 1.00 |
| 260 formatted paragraphs | 15.30 → 8.35 | 177.85 → 14.35 | 8.65 → 0.65 | 7.05 → 0.50 |
| Same 260 paragraphs with Windows line endings | 14.35 → 8.15 | 179.85 → 14.00 | 8.35 → 0.75 | 6.95 → 0.60 |
| Link, list and code before 260 paragraphs | 14.10 → 8.85 | 199.80 → 14.75 | 9.25 → 0.70 | 8.30 → 0.50 |
| TypeScript generic before 260 paragraphs | 14.10 → 7.95 | 181.60 → 14.55 | 8.40 → 0.70 | 7.30 → 0.60 |
| Mapped type in a fence before 260 paragraphs | 13.25 → 8.55 | 203.90 → 15.35 | 10.10 → 0.70 | 7.85 → 0.50 |
| GFM table and tasks before 260 paragraphs | 20.10 → 9.95 | 336.10 → 14.55 | 15.10 → 0.70 | 13.15 → 0.60 |
| GFM table growing from 190 to 214 rows | 18.45 → 10.35 | 322.70 → 43.55 | 16.25 → 2.00 | 13.30 → 0.70 |
| List growing from 320 to 344 items | 22.40 → 14.30 | 318.20 → 37.15 | 16.05 → 1.70 | 13.50 → 1.10 |
| Ten new paragraphs per update | 0.60 → 0.60 | 118.05 → 30.00 | 8.20 → 1.40 | 7.80 → 0.75 |
| Appending lines inside a 1,000-line fence | 7.90 → 4.10 | 172.60 → 51.85 | 10.05 → 2.30 | 3.85 → 0.55 |
| 1,100 lines of array access after a reference link | 8.10 → 4.80 | 199.80 → 53.40 | 9.10 → 2.40 | 4.60 → 1.85 |
| Link defined at the end of a long reply | 14.60 → 8.35 | 205.50 → 15.70 | 10.20 → 0.75 | 8.30 → 1.40 |
| More text after a late link definition | 14.80 → 9.05 | 208.45 → 16.95 | 9.80 → 0.80 | 7.80 → 0.60 |
| Second footnote reference after 260 paragraphs | 19.90 → 9.95 | 338.80 → 33.65 | 16.00 → 1.60 | 13.45 → 1.30 |
| One live reply below 40 saved replies | 3.25 → 2.00 | 55.30 → 12.95 | 2.55 → 0.70 | 2.25 → 0.50 |

Both GFM renderers use `remark-gfm`. The code examples have no highlighter. In the history test, wrapping `react-markdown` in `memo` cut the 24 updates from 55.30 to 14.15 ms, close to Galley’s 12.95 ms. Both finished in 0.50 ms.

The table covers [Galley 685b126](https://github.com/AksharP5/galley/commit/685b126ca2bb0bd0052affc580bae8411e03f832). It shows medians from two AMD EPYC virtual machines running Debian 13 and headless Chromium 154 at 760 × 720. Each ran four rounds after a warm-up, reversing the order each round. Builds used Bun 1.4.4 and the versions in [bun.lock](../bun.lock). The command above runs four measured rounds on one machine. Differences of a few tenths of a millisecond vary between runs.

## Inline components

If you pass `components={{ p: Paragraph }}`, Galley now compares the entries before it discards earlier work. In a separate GFM run, creating the mapping and `[remarkGfm]` array on every update took **89.8 → 15.6 ms** across the 24 mixed-reply updates. Moving the props outside the component took **15.9 → 15.1 ms**. Under 40 saved replies, the inline case took **30.65 → 15.10 ms**.

These are medians against 9e21866 from six alternating rounds on one machine with the same browser settings. We used the mixed and history inputs above with stable paragraph, code and list item renderers. Defining a new link component on every update still invalidates the mapping. That history case took **29.95 → 32.15 ms**. Keep component functions stable when you can.

## Opening a reply and keeping it in memory

In a separate check of 96 mounts per renderer, opening 260 formatted paragraphs took 13.90 → 8.80 ms. Opening the same text after a GFM table and tasks took 21.95 → 9.60 ms. These figures start with the JavaScript already loaded. Use `streaming={false}` to open saved replies as single documents.

Galley keeps React components for settled sections. After 880 plain paragraphs arrived one at a time, the page used **4.69 → 5.85 MB** of JavaScript heap. After replacing the reply, usage fell to about **4.02 → 3.89 MB**. These samples include the page’s JavaScript baseline, exclude native DOM and GPU memory and depend on the browser and build.

The browser command samples Galley’s heap after garbage collection every 220 paragraphs. It also checks a stream with 120 link definitions. For the comparison above we used a fresh page per renderer, kept the same bundle and called the same render function with each baseline flag.

## Reference links and code

A line like `items[0]` inside a fence used to make Galley resolve earlier links again. We included [the previous build](https://github.com/AksharP5/galley/commit/bcfad37bdf057476a7e9cd5309a095a1d5e84475) in the same bundle. With a reference link before the code, the 24 updates took **154.20 → 53.40 ms** and p95 fell from **6.90 to 2.40 ms**. Without references, the 1,000-line code example took **51.65 → 51.85 ms**. The footnote case took **32.60 → 33.65 ms**.

## Check your app

Use your own parser options and message sizes. Compare with the simplest change you could make in the host. If it already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
