# OpenCode TUI

Keep OpenTUI’s native Markdown renderer. Test Galley as a replacement for the client’s batching timer if both burst latency and CPU matter.

The [Solid client](https://github.com/anomalyco/opencode/blob/3bd0a5fad1d1002a62a35553326043fcb19b8692/packages/client/src/solid/connection.ts#L67-L76) holds events for 10 ms before it updates the app. OpenTUI already parses streaming Markdown natively. The [session](https://github.com/anomalyco/opencode/blob/3bd0a5fad1d1002a62a35553326043fcb19b8692/packages/tui/src/routes/session/index.tsx#L170-L171) shows 40 weighted entries at the end and loads older entries in chunks of 60.

Putting Galley in front of the Markdown view left two separate waits in the path from a token to the screen. That [earlier experiment](https://github.com/AksharP5/galley/blob/f146e2610221b10173ae558284e5d1f70a2faa91/docs/opencode.md) raised burst p95 in all four pairs. The current comparison tests three ways to release events from the same queue on [OpenCode 3bd0a5f](https://github.com/anomalyco/opencode/tree/3bd0a5fad1d1002a62a35553326043fcb19b8692) with OpenTUI 0.9.13.

- **Stock** keeps the 10 ms timer.
- **Direct** sets the existing `flushInterval` option to zero. The client still runs its timer callback on a later event loop turn.
- **Galley** replaces the timer in the [test copy of the client](../bench/opencode/frame.patch). The first text delta after idle goes straight through. Subsequent deltas share a Solid batch on the next OpenTUI frame. A 25 ms timer can release the same batch when the renderer stalls. Whichever fires first cancels the other. Any other event, including completion or an approval, immediately releases the entire queue in order.

Only the wake-up signal is replaceable. Every delta reaches the original handlers. Search, plugins and Markdown still see the same source and native widgets. This experiment changes delivery timing in the copied client, so it requires a host patch and does not establish compatibility with other clients.

## Local results

On a shared Intel Core i5-14400F Linux machine, each entry is the median of four runs in milliseconds unless noted. The [samples](../bench/opencode/results.jsonl) use `baseline`, `direct` and `timed` for stock, the host option and Galley respectively. Each build ran twice in forward order and twice in reverse order per scenario. Percentiles use nearest rank within each run.

| Measure | Short stock | Short direct | Short Galley | Burst stock | Burst direct | Burst Galley |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Revision p50 | 19.2 | 10.7 | 9.5 | 16.6 | 11.2 | 11.6 |
| Revision p95 | 27.0 | 18.6 | 17.2 | 26.0 | 17.4 | 19.0 |
| Frame gap p95 | 17.5 | 17.4 | 17.3 | 18.9 | 17.0 | 19.5 |
| Longest frame gap | 20.1 | 29.3 | 31.0 | 38.9 | 33.4 | 38.0 |
| Keystroke to frame | 17.9 | 16.7 | 18.4 | 25.7 | 22.7 | 27.2 |
| Stream duration | 1374.5 | 1368.8 | 1370.1 | 1010.0 | 1003.8 | 1007.7 |
| Completion to frame | 18.0 | 16.3 | 16.4 | 20.4 | 16.5 | 18.2 |
| Stream CPU | 389.7 | 375.7 | 384.2 | 438.8 | 527.0 | 412.6 |
| Launch to prompt focus | 358.4 | 354.0 | 350.2 | 449.9 | 435.4 | 425.0 |
| Idle CPU over 300 ms | 8.0 | 7.7 | 7.6 | 8.4 | 8.5 | 8.7 |
| RSS change, MiB | 8.6 | 13.5 | 13.7 | 8.8 | 11.4 | 8.7 |

Galley reduced p95 latency in every comparison with stock. The direct option was 1.6 ms faster than Galley at burst p95, but used 28% more CPU time during the burst. Stream duration barely changed because the test fixes when revisions are sent.

Short sessions showed larger maximum frame gaps and more RSS growth with both alternatives. Galley’s burst p95 frame gap was 0.6 ms longer than stock and its median input delay was 1.5 ms longer. Four repetitions and one keystroke per run provide little evidence about typing or startup. The application’s existing batching remains the safer default where those costs matter.

The application and client suites passed all 24 selected upstream tests. A separate check withheld all frame callbacks and delivered 100 deltas followed by a replacement. The client dispatched all 101 events in order. The terminal spans matched across all three builds. The Galley trial added 623 bytes to the minified test bundle. The direct option added 16 bytes.

## Reproduce

Use Bun 1.4.4, Bash, Git, patch and GNU timeout on Linux. Start at the root of Galley’s `host-benchmarks` branch.

```sh
bun install --frozen-lockfile
bun run build
host=$(mktemp -d)
git -C "$host" init -q
git -C "$host" fetch --depth 1 https://github.com/anomalyco/opencode.git 3bd0a5fad1d1002a62a35553326043fcb19b8692
git -C "$host" checkout -q --detach FETCH_HEAD
(cd "$host" && bun install --frozen-lockfile --ignore-scripts --filter @opencode/tui)
TEST_HOST=1 bash bench/opencode/run.sh "$host" 4
```

The [runner](../bench/opencode/run.sh) copies OpenCode’s TUI and client source into a temporary directory. It uses OpenTUI’s Solid transform and external native core to build three minified production bundles. Each runs in a fresh Bun process. The script reverses the order on alternate repetitions. The recorded runs used two repetitions per order, interleaved with other workloads under a shared machine lock. `TEST_HOST=1` also runs the upstream tests for connection recovery, Find, plugins, tables, completion, approval order, backfilled disclosures, resize anchoring and row mounting.

The [workload](../bench/opencode/stream.ts) runs OpenCode’s real session and prompt through `createAppFixture`, a loopback SSE server and the native test renderer at 100 columns by 34 rows with a 60 fps target. It excludes the packaged CLI, live model, public network and physical terminal. The short session has one completed turn. The burst session has 100 and starts the live reply with a 300-line TypeScript fence. Ten deltas split a list, emphasis, link, table and code fence. The server then sends 50 revision names at 23 ms intervals or 240 at 4 ms.

The runner checks every revision appears, types during streaming and sends three more draft fragments just before a final replacement. It verifies complete Markdown and the final streaming flag, compares terminal spans including colors and attributes, narrows to 60 columns, searches for the first revision and checks that closing Find restores the draft and focus.

Startup begins before fixture creation and ends when the latest reply and focused prompt coexist. Revision latency runs from SSE enqueue to the first test frame containing the revision. Frame gaps cover the stream. Finish runs from enqueueing the final text and step events to seeing the completion line. CPU counts process user and system time including instrumentation. Idle covers 300 ms after settling. RSS growth includes native memory and garbage collection, so individual changes can be negative.

The [Rune desktop and WebGPU renderer](https://github.com/anomalyco/opencode/tree/3bd0a5fad1d1002a62a35553326043fcb19b8692/packages/desktop/crates/session-view/src/timeline/row_height) and the [Rust CLI](https://github.com/anomalyco/opencode/blob/3bd0a5fad1d1002a62a35553326043fcb19b8692/packages/cli-rs/crates/ui/src/markdown.rs#L185-L190) use separate Rust paths. These measurements do not apply to them.
