# T3 Code in the browser

The [demo](#try-the-app) runs the T3 composer, local server, WebSocket, SQLite store, timeline and Markdown renderer. T3’s replay agent supplies a generated reply at the same pace in every build. No live model, account or personal chat history is needed.

## What changes for the reader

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

Use a disposable checkout on Linux x86-64 with Git, Bun 1.4.4, Node 26.12, pnpm 12.26.0 and Chromium. Run from Galley.

```sh
bun install --frozen-lockfile
bun run build
export T3=$(mktemp -d)
export CHROMIUM=/usr/bin/chromium
bash bench/t3/build.sh --app
node bench/t3/app.mjs galley --demo
```

Open the one-time local pairing URL printed in the terminal. Choose the code, prose or short thread. Type a prompt and press Enter. Each thread has one prepared reply after its initial exchange. Stop with Ctrl+C and restart with `stock`, `host` or `galley` for a fresh session. Set `PORT` if 17913 is busy. Run one process per checkout. It switches the web build via a symlink and keeps disposable data inside that checkout. Keep pairing URLs and session directories private.

## Reproduce the measurements

After building, stop the interactive demo and run the following from Galley in the same shell.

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

The [build](../bench/t3/build.sh) pins [T3 Code 6829b65](https://github.com/pingdotgg/t3code/tree/6829b65dc283ab4ff9ae8b6c9408a07840d0b5f8). The web chat components and server streaming filter were unchanged when checked against [8cb9a58](https://github.com/pingdotgg/t3code/tree/8cb9a589864fdf61bf2715057614fac74b9ecc0e). The patches also applied cleanly at [8b56fc1](https://github.com/pingdotgg/t3code/commit/8b56fc1097692d8d358b51b173efa2c94832a641), which avoids recalculating fork support for every text update. The times above predate that change. The native clients have changed since the [separate mobile runs](t3.md#native-clients).

- All three use production web builds and the T3 server from source. Source maps and the release license manifest are omitted for these private tests. Do not distribute these builds.
- Stock uses the original renderer. Host and Galley share the scroll, tokenizer and grammar patches. Host retains completed blocks and isolates individual lines with CSS. Galley uses its [React adapter](../bench/t3/galley.patch) for groups of blocks and lines, with T3’s own parser and interactive elements. Both require host changes. The package alone does not change T3.
- The [runner](../bench/t3/app.mjs) creates a fresh local project, database, browser and three seeded threads for each launch. It disables external providers, preserves replay frame boundaries and timestamps each dispatch. Each launch sends short, code and prose prompts in that order at 24 ms per key with a 300 ms pause before Enter.
- The short answer has seven chunks at 70 ms intervals. Code starts with 900 lines, adds 80 more and closes the fence. Prose begins with 260 formatted paragraphs and adds 100 entries. Both long cases use 25 ms intervals. Each finishes with the same heading.
- The machine had eight AMD EPYC vCPUs and 16 GiB RAM, Debian 13, Chromium 154.0.8037.57 and a 1240 × 780 viewport. The comparison excludes live inference, WAN latency, the desktop shell and physical displays. Four repetitions per build can reveal a large difference. A few milliseconds are inconclusive.

## What the samples mean

`sendToEnd` starts at Enter and stops on the first animation frame that sees a completed answer with the final heading visible above the composer, the timeline within one pixel of the bottom and, for code, highlighted text already visible. The runner compares all 980 lines with the source, checks the short answer, counts the 260 bold labels and verifies the last prose entry. Page errors fail the run. The measurements describe the DOM at frame callbacks, before display scanout.

`provider` is the time between first and last chunks. `first` and `highlight` start at the first chunk. `end` starts at the last chunk. The prose counter appeared in about five distinct updates per run. Their median within-run `p95` went from 176 ms to 144 ms. This excludes skipped counters and cannot describe every token. `maxGap` is the longest time between frame callbacks, including the first wait. `stalls` counts gaps over 34 ms.

`task` measures Chromium main-thread task time from sending through completion. `heap` is retained JavaScript memory after forced collection. It excludes native and GPU memory. The default `idle` measures task time for three seconds after a 500 ms settling period and collection. The longer `--idle` run starts collection three seconds after the last provider update and measures 15 seconds, including script time and layout count. Times are in milliseconds.

## What went wrong in the first pass

The [initial grammar patch](https://github.com/AksharP5/galley/blob/f91cb3f3e44dd4d2cbdd7d8445d98d20a0e861ce/bench/t3/highlight.patch) left a blank area until the language loaded. The Galley build finished code quickly but its longest frame gap was 169 ms versus 93 ms stock. Retained JS heap was 52.8 versus 51.0 MiB. The samples marked `initial` preserve those runs. To repeat them, substitute that patch before building in a separate scratch copy.

The current adapter shows plain text immediately and lets React defer applying color. A fence that first appears complete skips the incremental line renderer. An active selection keeps the plain code in place until the selection clears. This preserves access to the text at the cost of seeing color later. The 85 ms median longest gap still exceeds a 60 Hz frame budget.

## Idle work

The default three-second window starts earlier for the faster build. Galley measured 35.1 versus 31.5 ms for short replies, 33.3 versus 26.5 ms after code, and 32.2 versus 29.4 ms after prose. The standalone fixes also raised the code reading to 32.9 ms.

The two alternating pairs marked `idle15` use the same start relative to the last provider update. Each cell gives both runs, in order, in milliseconds of main-thread work over 15 seconds.

| After | Stock | Galley |
| --- | ---: | ---: |
| Short | 25.0, 25.0 | 24.6, 31.2 |
| Code | 114.0, 89.9 | 223.7, 87.8 |
| Prose | 28.4, 37.2 | 28.0, 29.8 |

All twelve windows recorded one layout each. In the 223.7 ms outlier, only 13 ms was script execution. The second pair reversed the difference for code. These samples leave the idle cost after large code replies unresolved.

A separate Chromium trace of each build showed a timer followed by several layouts about 4.3 seconds after Enter. For Galley the timer ran about 1.8 seconds after completion. For stock it ran about 0.6 seconds after completion, next to the forced collection. The traced Galley run did not reproduce the 223.7 ms outlier. The traces show why a fixed delay after completion samples different activity. They do not identify the cause of the outlier.
