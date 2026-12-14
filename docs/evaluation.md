# Evaluating a conversation renderer

Start with the editor people use today. Record the host revision, platform, existing optimizations and behavior before replacing a component. List the surfaces that share a renderer and those that require their own adapter.

## Scenarios

- Open a short exchange and a long thread at the latest response. Measure when the correct content is visible and accepts input.
- Stream Markdown split inside a code fence, list, table and link. Check intermediate frames and compare the final document with the host.
- Read an earlier paragraph as output arrives. Expand a tool call above it, load an image, resize the window and return to the live end. Track the visible line and its position.
- Select text across blocks, find a match in collapsed content, follow a file link, navigate with the keyboard and check the accessibility tree.
- On mobile, exercise text selection, the software keyboard, orientation changes, large text, touch scrolling and interruption during a live reply.

## Evidence

Feed the same generated data and timed events to both versions. Keep raw conversations, local paths and credentials out of fixtures. Alternate production builds on the same device and repeat each workload. Document the hardware, renderer, viewport, commands, sample counts and timing boundaries.

Report typical and tail latency, frame stalls, memory growth, idle cost and the work required to integrate. Check the visible result and interaction behavior. Flag missing features, slower paths and untested devices. Keep browser emulation, simulator runs and physical device measurements separate.

A faster isolated parser is useful evidence about the parser. A speed claim for the app requires an in-app comparison.

## React Markdown comparison

How much work does the browser do when another word arrives? Run `bun run test:browser --measure` to compare the [Galley component](../src/markdown.tsx) with `react-markdown` in the same production bundle. The [harness](../test/measure.mjs) checks that the final HTML matches. These measurements cover synchronous React work through layout and scrolling. They exclude frame waits, paint, networking and the rest of a chat app.

Each cell shows the medians from two separate runs in milliseconds, in run order. Each run warmed both renderers once, then alternated which went first across four pairs. Each reply started with the stated history and grew by 24 updates, two animation frames apart. The p95 column uses each reply’s second slowest update. Opening and finishing are measured separately.

| Reply | Renderer | Open | 24 updates | p95 update | Finish |
| --- | --- | ---: | ---: | ---: | ---: |
| One paragraph | react-markdown | 0.70 / 0.75 | 13.95 / 11.85 | 0.80 / 0.60 | 0.65 / 0.45 |
| | Galley | 0.85 / 0.70 | 13.10 / 11.60 | 0.65 / 0.70 | 0.60 / 0.40 |
| 260 paragraphs with inline formatting | react-markdown | 15.65 / 14.35 | 194.90 / 177.30 | 11.55 / 10.10 | 6.55 / 6.50 |
| | Galley | 14.85 / 13.60 | 17.15 / 13.95 | 0.95 / 0.80 | 0.70 / 0.65 |
| Same long reply with a link defined at the end | react-markdown | 13.80 / 15.55 | 209.00 / 197.80 | 11.90 / 11.45 | 8.90 / 8.00 |
| | Galley | 14.90 / 13.40 | 216.80 / 190.30 | 11.65 / 10.10 | 9.80 / 8.60 |

On long prose, reusing paragraphs cut update work by 91–92%. Opening still required parsing all the existing text. The short reply showed little difference. With a reference at the start, both renderers parsed the whole reply. Galley took longer to finish in both runs and spent more time updating in the first run.

Measured on an Intel Core i5-14400F running Arch Linux, headless Chromium 155 at 760 × 720, with dependencies from [the measured revision](https://github.com/AksharP5/galley/tree/591e23076c52db4fa169b9cc38df0f6930f47afc). For a full app using its own parser, see the [T3 Code comparison](app.md).
