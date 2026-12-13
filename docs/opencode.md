# OpenCode TUI

**Keep OpenCode's current renderer.** Adding Galley to the assistant text component made the 95th percentile slower in all four burst pairs. The short session saw a small improvement in three pairs. The extra frame scheduling adds 640 bytes to the minified test bundle. Keep this adapter as a reproducible experiment.

The experiment uses [OpenCode 27c5682](https://github.com/anomalyco/opencode/tree/27c5682eff5a840fbae01314fab10109c64f0d06) and OpenTUI 0.9.13. The [Solid client](https://github.com/anomalyco/opencode/blob/27c5682eff5a840fbae01314fab10109c64f0d06/packages/client/src/solid/connection.ts#L67-L76) already batches events for 10 ms. Its [session](https://github.com/anomalyco/opencode/blob/27c5682eff5a840fbae01314fab10109c64f0d06/packages/tui/src/routes/session/index.tsx#L478-L495) opens on the last 40 weighted entries and loads older entries in chunks of 60. It keeps selected rows and Find results mounted during resize. OpenTUI parses streaming Markdown natively.

[The patch](../bench/opencode/text-part.patch) changes only the Solid TUI's assistant text component. It sends complete text snapshots to Galley on the renderer's frame clock. The store still receives every delta. Completion and active search read the original text immediately. Removing a row cancels pending work. OpenTUI still owns layout, highlighting, links, media and plugin blocks.

Two other renderers need separate integration work. Rune desktop and WebGPU use the Rust [session-view crate](https://github.com/anomalyco/opencode/tree/27c5682eff5a840fbae01314fab10109c64f0d06/packages/desktop/crates/session-view/src/timeline/row_height), with incremental scans and a bounded cache of Markdown heights for resizing. The [Rust CLI](https://github.com/anomalyco/opencode/blob/27c5682eff5a840fbae01314fab10109c64f0d06/packages/cli-rs/crates/ui/src/markdown.rs#L184-L208) uses the native OpenTUI Markdown widget with append support and a separate parser for displayed text. Neither uses this Solid component. We haven't measured either Rust path.

## What changed on screen

The first adapter also routed search through the displayed snapshot. An upstream test caught a second match missing from the count when a code fence arrived with Find open. The current patch lets Find read the source and bypasses scheduling while a query is active. It also skips setting up a stream for completed messages. All 18 selected upstream tests passed, and the final terminal spans matched in all 16 runs.

On this host, use the existing Solid batch and direct Markdown binding. To reduce repeated string trimming, a host could share one Solid memo between the visibility check, Find and Markdown. To change release cadence, OpenCode already exposes a connection flush interval. That setting affects all events, including approvals. Neither alternative was timed here.

## Local results

Linux x86-64, Intel Core i5-14400F, Bun 1.4.4. Each cell is the median of four runs. Percentiles use the nearest rank within each run. The [samples](../bench/opencode/results.jsonl) include the individual maxima and frame counts. Times are in milliseconds.

| Measure | Short stock | Short Galley | Burst stock | Burst Galley |
|---|---:|---:|---:|---:|
| Ready with prompt focus | 411.9 | 356.4 | 393.5 | 399.0 |
| Revision p50 | 19.4 | 19.3 | 16.1 | 16.6 |
| Revision p95 | 27.9 | 27.0 | 25.1 | 26.6 |
| Frame gap p95 | 18.2 | 17.5 | 17.8 | 18.1 |
| Longest frame gap per run | 35.8 | 23.7 | 29.1 | 33.9 |
| Keystroke to frame | 23.2 | 17.0 | 21.7 | 23.6 |
| Stream elapsed | 1374.0 | 1373.2 | 1013.2 | 1014.0 |
| Final update to frame | 16.0 | 17.1 | 19.0 | 18.3 |
| Stream CPU | 360.5 | 361.3 | 389.1 | 373.2 |
| Idle CPU over 300 ms | 7.9 | 7.1 | 8.3 | 8.3 |
| RSS change in MiB | 10.9 | 8.1 | 6.8 | 5.8 |

Startup varied widely on the shared machine. Short runs took 323–550 ms on stock and 315–493 ms with Galley. Four pairs and one keystroke per run give little confidence in startup or input gains. CPU measures the whole app and test instrumentation. The burst median fell by 16 ms, but one pair used more CPU with Galley.

## Run the comparison

Use Bun 1.4.4, Bash, Git, patch and GNU timeout on Linux. Start at the Galley root.

```sh
bun install --frozen-lockfile
bun run build
host=$(mktemp -d)
git -C "$host" init -q
git -C "$host" fetch --depth 1 https://github.com/anomalyco/opencode.git 27c5682eff5a840fbae01314fab10109c64f0d06
git -C "$host" checkout -q --detach FETCH_HEAD
(cd "$host" && bun install --frozen-lockfile --ignore-scripts --filter @opencode/tui)
TEST_HOST=1 bash bench/opencode/run.sh "$host" 4
```

The runner copies the TUI source and fixtures into a temporary directory under the checkout. The fixture servers bind to 127.0.0.1. The runner builds two minified production bundles with OpenTUI's Solid transform and external native core. Only the second build includes Galley. `TEST_HOST=1` also runs upstream tests for Find, plugins, tables, completion, approval order, backfilled disclosures, resize anchoring and row mounting on the patched copy.

Each repetition launches both builds in fresh Bun processes and reverses the order on the next pair. The app runs through OpenCode's `createAppFixture`, including a local SSE server, application store, session, prompt and native test renderer at 100 columns by 34 rows with a 60 fps target. This excludes the packaged CLI, model, public network and physical terminal.

The short session has one completed turn. The burst session has 100 and starts the live reply with a 300-line TypeScript fence. Both send ten deltas split inside a list, emphasis, link, table and code fence, then 50 revision names at 23 ms intervals or 240 at 4 ms. The runner checks each revision appears, types into the prompt during streaming, verifies the full final Markdown and completion flag, compares terminal spans including colors and attributes, narrows to 60 columns, searches for the first revision and checks that closing Find restores the draft and focus.

Each JSON line describes one run. Startup begins before fixture creation and ends when the latest reply and focused prompt coexist. Revision latency runs from SSE enqueue to the first presented test frame containing the revision. Frame gaps cover the stream. Finish measures sending the final text and step events to seeing the completion line. CPU counts process user and system time. Idle samples 300 ms after settling. RSS growth includes native memory and garbage collection, so individual changes can be negative.
