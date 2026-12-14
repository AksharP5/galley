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
| One plain paragraph | 0.70 → 0.80 | 15.90 → 14.55 | 0.80 → 0.70 | 0.60 → 0.60 |
| Short GFM reply with custom paragraphs | 0.90 → 0.65 | 18.35 → 13.90 | 0.90 → 0.70 | 0.75 → 0.55 |
| One formatted paragraph and a short reply | 0.85 → 0.70 | 16.50 → 13.10 | 0.80 → 0.60 | 0.60 → 0.50 |
| One 13,600-character paragraph | 2.65 → 1.55 | 52.35 → 24.75 | 2.30 → 1.20 | 2.05 → 1.00 |
| One paragraph with 150 links, code spans and italics | 9.75 → 4.20 | 200.30 → 52.95 | 9.50 → 2.40 | 7.95 → 2.15 |
| 260 formatted paragraphs | 10.75 → 7.05 | 175.20 → 16.80 | 9.05 → 0.80 | 6.95 → 0.65 |
| Same 260 paragraphs with Windows line endings | 10.75 → 7.05 | 175.85 → 16.20 | 9.15 → 0.80 | 7.15 → 0.65 |
| Link, list and code before 260 paragraphs | 11.75 → 8.00 | 193.50 → 16.65 | 9.60 → 0.80 | 7.55 → 0.65 |
| TypeScript generic before 260 paragraphs | 10.90 → 7.05 | 181.70 → 14.70 | 9.50 → 0.75 | 6.60 → 0.50 |
| Mapped type in a fence before 260 paragraphs | 11.30 → 7.35 | 190.25 → 15.55 | 9.95 → 0.80 | 7.45 → 0.60 |
| GFM table and tasks before 260 paragraphs | 17.45 → 8.80 | 319.25 → 14.65 | 15.30 → 0.75 | 12.45 → 0.60 |
| GFM table growing from 190 to 214 rows | 16.70 → 9.40 | 297.10 → 38.15 | 14.80 → 1.90 | 11.10 → 0.65 |
| Same table with a file link on each row | 21.45 → 10.30 | 381.70 → 43.75 | 19.05 → 2.00 | 17.85 → 0.70 |
| List growing from 320 to 344 items | 21.00 → 12.20 | 282.35 → 35.25 | 14.20 → 1.65 | 11.90 → 1.10 |
| Ten new paragraphs per update | 0.60 → 0.55 | 112.25 → 29.10 | 7.95 → 1.40 | 6.80 → 0.65 |
| Appending lines inside a 1,000-line fence | 7.10 → 3.45 | 145.60 → 46.25 | 6.60 → 2.10 | 3.30 → 0.70 |
| 1,000 lines of code inside a numbered step | 7.20 → 3.45 | 181.10 → 48.85 | 8.05 → 2.30 | 5.20 → 1.10 |
| 1,000 lines with shorter fences inside a Markdown example | 4.55 → 2.55 | 112.55 → 42.95 | 5.15 → 2.00 | 2.50 → 0.60 |
| New prose below 80 reference links | 8.00 → 9.00 | 161.10 → 13.05 | 8.70 → 0.70 | 6.15 → 1.25 |
| 24 more references using the same 80 definitions | 8.20 → 8.40 | 177.25 → 38.75 | 9.95 → 2.00 | 7.00 → 1.85 |
| 1,100 lines of array access after a reference link | 7.75 → 4.10 | 165.50 → 45.20 | 7.50 → 2.05 | 4.00 → 1.50 |
| Link defined at the end of a long reply | 12.00 → 7.50 | 178.00 → 16.10 | 9.15 → 0.80 | 7.40 → 1.40 |
| More text after a late link definition | 11.35 → 7.50 | 189.70 → 16.15 | 9.30 → 0.80 | 7.25 → 0.45 |
| Second footnote reference after 260 paragraphs | 16.95 → 8.10 | 299.05 → 30.80 | 14.55 → 1.55 | 11.45 → 1.00 |
| One live reply below 40 saved replies | 2.95 → 2.00 | 53.60 → 13.75 | 2.60 → 0.70 | 2.00 → 0.55 |

Galley spent less time on the 24 updates in every case. Some replies took longer to open. For example, mounting the 80 reference links took 9.00 ms with Galley and 8.00 ms with `react-markdown`. The next 24 updates took 13.05 and 161.10 ms respectively.

Both GFM renderers use `remark-gfm`. The examples have no syntax highlighter. In the history test, wrapping `react-markdown` in `memo` cut the 24 updates from 53.60 to 14.60 ms. Galley took 13.75 ms.

The table covers [Galley 8cc28ac](https://github.com/AksharP5/galley/commit/8cc28ac52fcee790ad375e4c10025cc8c7477e3c). It shows medians from two AMD EPYC virtual machines running Debian 13 and headless Chromium 154 at 760 × 720. Each ran four rounds after a warm-up, reversing the order each round. Builds used Bun 1.4.4 and the versions in [bun.lock](../bun.lock). The command above runs four measured rounds on one machine. Differences of a few tenths of a millisecond vary between runs.

## What changed

We also ran [the previous build](https://github.com/AksharP5/galley/commit/1049424e64045e142b6b7d236ce2940cc0057135) in the same bundle. These times compare the two Galley versions on the inputs above.

| Example | What changed | Before → now |
| --- | --- | ---: |
| An example with shorter fences inside it | Galley keeps shorter markers inside the code block. | 97.45 → 42.95 ms |
| Code inside a numbered step | The parser checks the indentation and the surrounding list, then skips the literal lines. | 147.65 → 48.85 ms |
| New citations after 80 definitions | Galley reuses the earlier definitions unless an edit changes them. | 187.70 → 38.75 ms |
| One paragraph with 150 links | Simple links can use the same parser as the surrounding text. | 194.00 → 52.95 ms |
| Opening 190 linked table rows | Simple links in cells avoid a full table parse. | 20.85 → 10.30 ms |

The table measures 24 updates except for the last row, which measures the initial mount.

## Inline components

If you pass `components={{ p: Paragraph }}`, Galley now compares the entries before it discards earlier work. In a separate GFM run, creating the mapping and `[remarkGfm]` array on every update took **89.8 → 15.6 ms** across the 24 mixed-reply updates. Moving the props outside the component took **15.9 → 15.1 ms**. Under 40 saved replies, the inline case took **30.65 → 15.10 ms**.

These are medians against 9e21866 from six alternating rounds on one machine with the same browser settings. We used the mixed and history inputs above with stable paragraph, code and list item renderers. Defining a new link component on every update still invalidates the mapping. That history case took **29.95 → 32.15 ms**. Keep component functions stable when you can.

## Opening a reply and keeping it in memory

The **Open** column starts with JavaScript already loaded. For a reply that has finished before it mounts, pass `streaming={false}` to open it as a single document.

Galley keeps React components for settled sections. After 880 plain paragraphs arrived one at a time, the page used **4.70 → 5.51 MB** of JavaScript heap. After replacing the reply, usage fell to **4.09 → 3.96 MB**. These samples include the page’s JavaScript baseline and exclude native DOM and GPU memory.

The browser command samples Galley’s heap after garbage collection every 220 paragraphs. It also checks a stream with 120 link definitions. For the comparison above we used a fresh page per renderer, kept the same bundle and called the same render function with each baseline flag.

## Check your app

Use your own parser options and message sizes. Compare with the simplest change you could make in the host. If it already batches updates, adding a second queue can delay them.

- Compare the visible reply during streaming, after a correction and after completion. Try incomplete links, lists, open fences and a late definition.
- Select and copy text while the reply grows. Check keyboard focus, screen reader output, search, code wrapping and scroll position when resizing.
- Measure first visible text, input latency, frame gaps, memory and idle work in production builds. Keep the same input cadence and alternate run order. Test backgrounding, cancellation and final delivery with display frames paused.
