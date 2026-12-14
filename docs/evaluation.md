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
| One plain paragraph | 0.50 → 0.50 | 11.70 → 9.50 | 0.60 → 0.50 | 0.40 → 0.30 |
| Short GFM reply with custom paragraphs | 0.50 → 0.40 | 14.05 → 9.05 | 0.70 → 0.55 | 0.55 → 0.40 |
| One formatted paragraph and a short reply | 0.65 → 0.65 | 13.30 → 9.95 | 0.70 → 0.55 | 0.50 → 0.35 |
| One 13,600-character paragraph | 3.60 → 1.80 | 65.80 → 25.75 | 2.95 → 1.20 | 2.60 → 1.10 |
| 260 formatted paragraphs | 13.80 → 9.40 | 202.55 → 15.45 | 10.10 → 0.70 | 7.60 → 0.70 |
| Same 260 paragraphs with Windows line endings | 13.50 → 9.20 | 190.80 → 14.85 | 8.45 → 0.70 | 7.65 → 0.70 |
| Link, list and code before 260 paragraphs | 14.70 → 9.95 | 216.05 → 14.15 | 9.80 → 0.70 | 8.70 → 0.55 |
| TypeScript generic before 260 paragraphs | 14.45 → 9.45 | 201.90 → 13.20 | 9.50 → 0.70 | 8.05 → 0.60 |
| Mapped type in a fence before 260 paragraphs | 14.10 → 9.60 | 206.55 → 14.20 | 9.45 → 0.70 | 8.10 → 0.50 |
| GFM table and tasks before 260 paragraphs | 21.50 → 10.60 | 355.05 → 11.95 | 16.75 → 0.60 | 14.10 → 0.40 |
| GFM table growing from 190 to 214 rows | 18.05 → 10.60 | 340.75 → 37.50 | 16.20 → 1.75 | 13.45 → 0.40 |
| List growing from 320 to 344 items | 23.90 → 15.40 | 335.15 → 32.55 | 15.50 → 1.50 | 14.25 → 0.85 |
| Ten new paragraphs per update | 0.55 → 0.60 | 125.70 → 29.45 | 8.90 → 1.40 | 8.30 → 0.70 |
| Appending lines inside a 1,000-line fence | 9.55 → 4.40 | 194.40 → 54.30 | 10.30 → 2.45 | 4.20 → 0.50 |
| Link defined at the end of a long reply | 14.95 → 9.80 | 222.95 → 15.45 | 10.95 → 0.70 | 9.50 → 1.45 |
| More text after a late link definition | 13.65 → 9.20 | 227.65 → 16.65 | 10.50 → 0.80 | 8.85 → 0.70 |
| Second footnote reference after 260 paragraphs | 20.45 → 10.05 | 373.25 → 33.00 | 17.30 → 1.55 | 14.85 → 1.25 |
| One live reply below 40 saved replies | 3.80 → 2.30 | 60.80 → 11.60 | 2.75 → 0.60 | 2.45 → 0.50 |

Both GFM renderers use `remark-gfm`. The code example has no highlighter. In the history test, wrapping `react-markdown` in `memo` cut the 24 updates from 60.80 to 12.95 ms, close to Galley’s 11.60 ms. Finish took 0.40 ms with `memo` and 0.50 ms with Galley. Both used stable props.

The table covers [Galley 9e21866](https://github.com/AksharP5/galley/commit/9e21866b691d3dcfb639719e54c62922312e3521). It shows medians from two AMD EPYC virtual machines running Debian 13 and headless Chromium 154 at 760 × 720. Each ran four rounds after a warm-up, reversing the order each round. Builds used Bun 1.4.4 and the versions in [bun.lock](../bun.lock). The command above runs four measured rounds on one machine. Differences of a few tenths of a millisecond vary between runs.

## Inline components

If you pass `components={{ p: Paragraph }}`, Galley now compares the entries before it discards earlier work. In a separate GFM run, creating the mapping and `[remarkGfm]` array on every update took **89.8 → 15.6 ms** across the 24 mixed-reply updates. Moving the props outside the component took **15.9 → 15.1 ms**. Under 40 saved replies, the inline case took **30.65 → 15.10 ms**.

These are medians against 9e21866 from six alternating rounds on one machine with the same browser settings. We used the mixed and history inputs above with stable paragraph, code and list item renderers. Defining a new link component on every update still invalidates the mapping. That history case took **29.95 → 32.15 ms**. Keep component functions stable when you can.

## Opening a reply and keeping it in memory

In a separate check of 96 mounts per renderer, opening 260 formatted paragraphs took 13.60 → 9.05 ms. Opening the same text after a GFM table and tasks took 21.70 → 10.10 ms. These figures start with the JavaScript already loaded. Use `streaming={false}` to open saved replies as single documents.

Galley keeps React components for settled sections. After 880 plain paragraphs arrived one at a time, the page used **4.66 → 5.82 MB** of JavaScript heap. After replacing the reply, usage fell to about **4.00 → 3.86 MB**. These samples include the page’s JavaScript baseline, exclude native DOM and GPU memory and depend on the browser and build.

The browser command samples Galley’s heap after garbage collection every 220 paragraphs. It also checks a stream with 120 link definitions. For the comparison above we used a fresh page per renderer, kept the same bundle and called the same render function with each baseline flag.

## Changes from the previous build

We included [Galley 1c7bdb4](https://github.com/AksharP5/galley/commit/1c7bdb4d7e2f8a6751aa2d8606185edea3623b7e) in the timed bundle. To compare revisions, import the earlier Markdown and GFM components alongside the new ones and give both the same props.

Across 24 updates, the growing table fell from 347.95 to 37.50 ms, the list from 124.50 to 32.55 ms and text after a late link definition from 246.50 to 16.65 ms. Formatted prose went from 14.40 to 15.45 ms and the mixed reply from 13.25 to 14.15 ms. Both opened faster and had the same 0.70 ms p95 update as before.

## Check your app

Use your own parser options and message sizes. Compare with the simplest change you could make in the host. If it already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
