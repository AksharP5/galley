# T3 Code in the browser

The [demo](#try-the-app) runs the T3 composer, local server, WebSocket, SQLite store, timeline and Markdown renderer. T3’s replay agent supplies a generated reply at the same pace in every build. No live model, account or personal chat history is needed.

## Current demo

[The build](../bench/t3/build.sh) pins [T3 Code 4e01183](https://github.com/pingdotgg/t3code/tree/4e011830958d9a9bb8578713f8e49f288757879f). All three builds include upstream’s [selection and speech fix](https://github.com/pingdotgg/t3code/pull/55447), [incremental highlighting](https://github.com/pingdotgg/t3code/pull/55431) and [minimap update](https://github.com/pingdotgg/t3code/pull/55458). The [isolated timeline and mobile tests](t3.md) use an earlier pin.

**Stock** is the original app. **Host** adds the [scrolling](../bench/t3/follow.patch), [grammar loading](../bench/t3/highlight.patch) and [line styling](../bench/t3/host.patch) changes. **Galley** uses the same scrolling and loading changes with the [React adapter](../bench/t3/galley.patch) for groups of blocks and highlighted lines.

The patched web build passed [211 tests across 14 files](../bench/t3/test.sh). In the full production app the largest change came from the independent T3 fixes. Galley’s clearest additional gain was main-thread time during long prose, down from 632 to 507 ms on average across the two runs. The user saw the end of that answer only 9.5 ms earlier on average.

| Milliseconds, both runs | Stock | Host | Galley |
| --- | ---: | ---: | ---: |
| Send to finished short reply | 604 / 614 | 610 / 607 | 606 / 641 |
| Send to finished prose | 2,927 / 2,953 | 2,739 / 2,707 | 2,714 / 2,713 |
| Main-thread work during prose | 670 / 776 | 653 / 611 | 508 / 506 |
| Longest frame gap during prose | 57 / 71 | 102 / 71 | 53 / 53 |
| Slowest observed prose update | 141 / 145 | 149 / 124 | 151 / 175 |
| Send to finished code | 3,711 / 3,742 | 2,596 / 2,492 | 2,543 / 2,468 |
| Main-thread work during code | 837 / 963 | 815 / 687 | 743 / 662 |
| Longest frame gap during code | 208 / 288 | 150 / 124 | 122 / 111 |
| Work in three idle seconds after code | 2.4 / 2.8 | 2.9 / 2.2 | 2.6 / 2.5 |

These [samples marked `4e01183`](../bench/t3/app.jsonl) used the stock, host, Galley sequence and its reverse on a shared Intel Core i5-14400F Linux desktop with Chromium 155.0.8059.84 at 1,240 × 780. The slowest observed prose update took longer with Galley both times. Only five or six distinct tails reached the DOM, so the reported p95 is the maximum of a small sample. Short replies showed no consistent benefit. Retained heap after code was within 0.5 MiB across the six runs. All 18 idle windows recorded zero layouts. Idle work after prose varied from 2.5 to 48.7 ms. Two runs per build cannot resolve small differences or establish the cause of idle outliers.

## Earlier comparison on T3 Code ef54fc1

To reproduce this section, use the [earlier benchmark checkout](https://github.com/AksharP5/galley/tree/606f4b6) with [T3 Code ef54fc1](https://github.com/pingdotgg/t3code/tree/ef54fc1eb74a254b4848f036019590868679d0ba). At that revision, the selection and tokenizer fixes were applied only to Host and Galley. The following data predates their inclusion upstream.

In the Galley production build, I disabled wrapping on a TypeScript fence and selected 48 characters in paragraph two while the answer streamed. After completion the selection remained, the code stayed unwrapped and Cite added the passage to the composer. The first list item after the code carried its original start offset of 276. The patched web app also passed [211 upstream tests](../bench/t3/test.sh), including Read Aloud on a streamed reply.

### Replay measurements

Each cell shows both measurements in run order. These are the [samples marked `aligned`](../bench/t3/app.jsonl). The builds ran in stock, host, Galley order and then in reverse on a shared Linux desktop with an Intel Core i5-14400F, 32 GiB RAM and Chromium 155.0.8059.84. Two runs per build can show large differences but cannot establish a reliable ranking for startup or small replies.

| What we measured | Stock T3 | Host | Galley |
| --- | ---: | ---: | ---: |
| Send to finished prose (ms) | 2,948 / 2,949 | 2,747 / 2,818 | 2,781 / 2,740 |
| Main-thread work during prose (ms) | 790 / 793 | 705 / 892 | 567 / 553 |
| Longest frame gap during prose (ms) | 76 / 75 | 72 / 75 | 53 / 58 |
| Send to finished code (ms) | 3,769 / 3,812 | 2,498 / 2,554 | 2,515 / 2,532 |
| Main-thread work during code (ms) | 901 / 999 | 680 / 756 | 735 / 747 |
| Longest frame gap during code (ms) | 216 / 256 | 124 / 127 | 134 / 115 |
| Send to finished short reply (ms) | 607 / 730 | 613 / 625 | 629 / 650 |
| Pairing page to sidebar (ms) | 1,082 / 1,146 | 1,025 / 1,072 | 1,148 / 1,185 |
| Retained JS heap after code (MiB) | 49.8 / 50.9 | 50.6 / 50.5 | 50.7 / 50.8 |
| Work in 3 s idle after code (ms) | 2.6 / 3.4 | 2.8 / 2.8 | 2.9 / 2.7 |

Galley used less main-thread time for long prose in both runs. The smaller fixes delivered essentially the same code turnaround and finished short replies sooner. Playwright reported the sidebar last for Galley both times. The [follow-up measurements](#startup-and-short-replies) separate browser rendering time from polling delay. The idle windows started three seconds after the final provider chunk. None of the 18 windows recorded a layout. After prose, three windows saw over 40 ms of work with under 1 ms in script. These samples cannot explain the earlier idle outlier.

In a separate Chromium trace of the Galley code reply, inserting the highlighted fence took 20 ms to parse HTML, 87 ms to update styles and 17 ms for layout. The longest frame gap was 115 ms. These durations can cross frame boundaries. The expensive step was styling the highlighted tokens when all 980 lines arrived together.

In a separate experiment on that rendered reply, combining neighboring tokens of the same color reduced the span count from 10,781 to 9,801. The median time for styles and layout across six insertions fell from 93 to 85 ms. Replacing inline colors with CSS classes took 90 ms. Those timings exclude the work of combining tokens and generating classes. Neither experiment is in the adapter.

### Startup and short replies

Four more launches per build measured the sidebar inside the page. Playwright reported it 102 to 123 ms later than the first visible frame. The [samples marked `short`](../bench/t3/app.jsonl) did not reproduce a consistent slowdown. Galley still had the slowest individual short reply.

| Median in ms (range) | Stock T3 | Host | Galley |
| --- | ---: | ---: | ---: |
| First visible sidebar frame | 897.5 (860–922) | 910.5 (876–1,123) | 898.5 (885–907) |
| Send to finished short reply | 610.5 (600–627) | 610.5 (604–630) | 610 (602–656) |
| Main-thread work during short reply | 142 (140–177) | 143.5 (134–152) | 140 (133–188) |

Following [T3’s startup check](https://github.com/pingdotgg/t3code/blob/ef54fc1eb74a254b4848f036019590868679d0ba/apps/web/scripts/verify-eager-chunks.ts#L60) from `src/main.tsx`, all three production manifests had 21 static JavaScript chunks totaling 5,929,548 bytes. The Markdown chunk loads separately. The initial stylesheet grew from 598,006 bytes stock to 598,204 for host and 598,548 for Galley. These are uncompressed file sizes.

## Earlier comparison on T3 Code 6829b65

The table shows medians of four runs per build from the [full-app samples](../bench/t3/app.jsonl) marked `final`. Lower is better. “Host” is the smaller T3 fix without the Galley package. “Galley” includes the shared T3 fixes.

| What we measured | Stock T3 | Host | Galley | What it means |
| --- | ---: | ---: | ---: | --- |
| Send to finished 980-line code reply | 3.720 s | 2.458 s | 2.436 s | 1.28 s saved. The standalone fixes account for nearly all of it. |
| Last code update to finished reply | 1,568 ms | 303 ms | 280 ms | 82% less waiting for highlighting and scrolling to finish. This is part of the row above. |
| Longest frame gap during code | 94 ms | 103 ms | 85 ms | A noticeable pause remains. |
| Main-thread work during code | 669 ms | 461 ms | 426 ms | 36% less than stock. |
| Send to finished long prose | 2.936 s | 2.729 s | 2.726 s | 210 ms saved. The replay itself takes about 2.56 s. |
| Main-thread work during prose | 692 ms | 647 ms | 510 ms | Galley saves 21% over the smaller fix and 26% over stock. |
| Longest frame gap during prose | 63 ms | 61 ms | 53 ms | Fewer milliseconds blocked in the worst frame of a typical run. |
| Send to finished short reply | 609 ms | 625 ms | 612 ms | No clear benefit for a small chat. |
| Pairing page to sidebar | 904 ms | 905 ms | 874 ms | No slowdown observed. This excludes starting the server. |
| JS heap after code | 51.0 MiB | 50.4 MiB | 50.5 MiB | Little difference after garbage collection. |
| Work in 3 s after code settles | 26.5 ms | 32.9 ms | 33.3 ms | Galley and the smaller fix both did more work in this window. |

For long Markdown replies, the Galley integration leaves more time for other main-thread work. For code alone, the smaller fix delivers similar turnaround. Both retain the reader’s selection and wrap setting through completion in the [timeline tests](t3.md#interaction-evidence). The comparison measures the entire integration. It cannot assign all the savings to grouping blocks. T3 already batches updates, so these web builds do not use Galley’s frame scheduler.

The [default server filter](https://github.com/pingdotgg/t3code/blob/6829b65dc283ab4ff9ae8b6c9408a07840d0b5f8/apps/server/src/orchestration-v2/assistantStreaming.ts#L216) sends finished paragraphs at most once every 400 ms. It can release a partial paragraph after 800 ms of silence. The code reply showed an introduction, then the complete fence when it closed. The 80 extra lines did not arrive on screen one by one. Use the [open-fence test](t3.md#measurements) to measure that case separately.

## Try the app

Use a disposable checkout on Linux x86-64 with Git, Bun 1.4.4, Node 26.12, pnpm 12.26.0 and Chromium. Run from the root of Galley’s `host-benchmarks` branch.

```sh
bun install --frozen-lockfile
bun run build
export T3=$(mktemp -d)
export CHROMIUM=/usr/bin/chromium
bash bench/t3/build.sh --app
bash bench/t3/test.sh
node bench/t3/app.mjs galley --demo
```

Open the one-time local pairing URL printed in the terminal. Choose the code, prose or short thread. Type a prompt and press Enter. Each thread has one prepared reply after its initial exchange. Stop with Ctrl+C and restart with `stock`, `host` or `galley` for a fresh session. Set `PORT` if 17913 is busy. Run one process per checkout. It switches the web build via a symlink and keeps disposable data inside that checkout. Keep pairing URLs and session directories private.

## Reproduce the measurements

For the current demo, stop the interactive process and use the same shell. The `--aligned` option measures three seconds of idle work starting three seconds after the final provider chunk. It forces garbage collection only after the idle measurement, then samples retained heap. This avoids moving the measurement window when one renderer finishes earlier.

```sh
for build in stock host galley galley host stock; do
  node bench/t3/app.mjs "$build" --aligned
done > aligned.jsonl

for build in stock host galley galley host stock host galley stock stock galley host; do
  node bench/t3/app.mjs "$build" --short
done > short.jsonl
```

The `--short` run records the first animation frame where Chromium reports a visible sidebar row (`sidebarFrame`) alongside the time Playwright reports the row (`ready`). It sends the same short reply and skips the two long replies and idle measurements. The harness disables automatic mise downloads in the disposable profile. That change followed the `aligned` measurements, when provider discovery sometimes downloaded tools into a fresh home directory.

To repeat the samples marked `final` and `idle15`, build [Galley f146e26](https://github.com/AksharP5/galley/tree/f146e2610221b10173ae558284e5d1f70a2faa91) with its [T3 Code 6829b65](https://github.com/pingdotgg/t3code/tree/6829b65dc283ab4ff9ae8b6c9408a07840d0b5f8) pin and run these commands there.

```sh
for round in 1 2; do
  for build in stock host galley galley host stock; do
    node bench/t3/app.mjs "$build"
  done
done > app.jsonl

for build in stock galley galley stock; do
  node bench/t3/app.mjs "$build" --idle
done > idle.jsonl
```

- All three variants use production web builds and the T3 server from source. Source maps and the release license manifest are omitted for these private tests. Do not distribute these builds.
- Host and Galley share the scroll, tokenizer and grammar patches. Host isolates individual lines with CSS. Galley keeps T3’s own parser and interactive elements. Both require host changes. The package alone does not change T3.
- The [runner](../bench/t3/app.mjs) creates a fresh local project, database, browser and three seeded threads for each launch. It disables external providers, preserves replay frame boundaries and timestamps each dispatch. Each launch sends short, code and prose prompts in that order at 24 ms per key with a 300 ms pause before Enter.
- The short answer has seven chunks at 70 ms intervals. Code starts with 900 lines, adds 80 more and closes the fence. Prose begins with 260 formatted paragraphs and adds 100 entries. Both long cases use 25 ms intervals. Each finishes with the same heading.
- The earlier comparison machine had eight AMD EPYC vCPUs and 16 GiB RAM, Debian 13, Chromium 154.0.8037.57 and a 1240 × 780 viewport. The comparison excludes live inference, WAN latency, the desktop shell and physical displays. Four repetitions per build can reveal a large difference. A few milliseconds are inconclusive.

## What the samples mean

`sendToEnd` starts at Enter and stops on the first animation frame that sees a completed answer with the final heading visible above the composer, the timeline within one pixel of the bottom and, for code, highlighted text already visible. The runner compares all 980 lines with the source, checks the short answer, counts the 260 bold labels and verifies the last prose entry. Page errors fail the run. The measurements describe the DOM at frame callbacks, before display scanout. The timer covers the visible answer. T3’s sidebar can still show “Working” while it catches up.

`provider` is the time between first and last chunks. `first` and `highlight` start at the first chunk. `end` starts at the last chunk. The prose counter appeared in about five distinct updates per run. Their median within-run `p95` went from 176 ms to 144 ms. This excludes skipped counters and cannot describe every token. `maxGap` is the longest time between frame callbacks, including the first wait. `stalls` counts gaps over 34 ms.

`task` measures Chromium main-thread task time from sending through completion. `heap` is retained JavaScript memory after forced collection. It excludes native and GPU memory. The default `idle` measures task time for three seconds after a 500 ms settling period and collection. The longer `--idle` run starts collection three seconds after the last provider update and measures 15 seconds, including script time and layout count. Times are in milliseconds.

## What went wrong in the first pass

The [initial grammar patch](https://github.com/AksharP5/galley/blob/f91cb3f3e44dd4d2cbdd7d8445d98d20a0e861ce/bench/t3/highlight.patch) left a blank area until the language loaded. The Galley build finished code quickly but its longest frame gap was 169 ms versus 93 ms stock. Retained JS heap was 52.8 versus 51.0 MiB. The samples marked `initial` preserve those runs. To repeat them, substitute that patch before building in a separate scratch copy.

The current adapter shows plain text immediately and lets React defer applying color. A fence that first appears complete skips the incremental line renderer. An active selection keeps the plain code in place until the selection clears. This preserves access to the text at the cost of seeing color later. The 85 ms median longest gap still exceeds a 60 Hz frame budget.

## Earlier idle measurements on 6829b65

The default three-second window starts earlier for the faster build. Galley measured 35.1 versus 31.5 ms for short replies, 33.3 versus 26.5 ms after code, and 32.2 versus 29.4 ms after prose. The standalone fixes also raised the code reading to 32.9 ms.

The two alternating pairs marked `idle15` use the same start relative to the last provider update. Each cell gives both runs, in order, in milliseconds of main-thread work over 15 seconds.

| After | Stock | Galley |
| --- | ---: | ---: |
| Short | 25.0, 25.0 | 24.6, 31.2 |
| Code | 114.0, 89.9 | 223.7, 87.8 |
| Prose | 28.4, 37.2 | 28.0, 29.8 |

All twelve windows recorded one layout each. In the 223.7 ms outlier, only 13 ms was script execution. The second pair reversed the difference for code. These samples leave the idle cost after large code replies unresolved.

A separate Chromium trace of each build showed a timer followed by several layouts about 4.3 seconds after Enter. For Galley the timer ran about 1.8 seconds after completion. For stock it ran about 0.6 seconds after completion, next to the forced collection. The traced Galley run did not reproduce the 223.7 ms outlier. The traces show why a fixed delay after completion samples different activity. They do not identify the cause of the outlier.
