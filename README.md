# Galley

Galley renders streaming Markdown in React. When a new word arrives, it reuses the finished parts of the reply and parses the part that changed.

```tsx
import { Galley } from "@aksharp5/galley/markdown";

<Galley key={message.id} streaming={message.streaming}>
  {message.text}
</Galley>
```

Pass the **full reply so far** on every update. Set `streaming` to `false` when the reply finishes or stops. Give each reply its own key. Your app keeps control of scrolling, tool calls, approvals and message history.

## Install

Use React 18 or newer. The npm command builds Galley from GitHub using its `prepare` script.

```sh
npm install github:AksharP5/galley react-markdown@^10.1.0
```

**For Bun, pnpm or projects that block install scripts**, download the `galley` artifact from a [passing main build](https://github.com/AksharP5/galley/actions/workflows/check.yml?query=branch%3Amain+status%3Asuccess). Unzip it and install the included `.tgz` file. Replace `bun add` with `pnpm add` or `npm install` as needed.

```sh
bun add ./aksharp5-galley-0.1.0.tgz react-markdown@^10.1.0
```

If you use `react-markdown`, keep your components and options. You can also pass the reply as `content`.

```tsx
<Galley
  key={message.id}
  content={message.text}
  streaming={message.streaming}
  components={components}
/>
```

## What changes

- **Prose and lists.** Galley keeps independent sections mounted as the next one grows. A correction, list continuation or late link definition can cause earlier text to be parsed again.
- **Code.** Galley keeps finished lines of plain code selectable while new lines arrive. A custom highlighter still receives the full code string. Reuse your `components` object between renders.
- **Completion.** Finishing a stream keeps existing sections mounted so readers can keep their selection. Opening a saved reply parses it once as a complete document.
- **Plugins and filters.** Options that can affect the entire document use the regular `react-markdown` path. Keep these options if your app depends on them. Galley preserves the parser’s URL handling, HTML rules and source positions.

Already have a parser? [Use your own renderer](docs/rendering.md) to reuse blocks or highlighted lines. If updates arrive faster than the display can show them, [schedule full snapshots](docs/rendering.md#optional-frame-scheduling). Skip that step when your app already batches updates.

## Try it

In a clone with Bun 1.4.4, run

```sh
bun install --frozen-lockfile
bun run example
python3 -m http.server 8080 --bind 127.0.0.1 --directory .local/example
```

Open [localhost:8080](http://127.0.0.1:8080). Expand **Read cache.ts**, select text as it arrives, then stop and replay the answer. [View the source](example/reply.tsx).

## Performance

In [Chromium](docs/evaluation.md), 24 updates to a long reply containing a link, a list and code took 10.65 ms with Galley and 200.35 ms with `react-markdown`. Appending to 1,000 lines of code took 51.7 ms and 187.7 ms respectively. These timings measure rendering through layout. Short replies showed little difference. Opening 260 paragraphs took 0.85 ms longer with Galley.

Run `bun run check` and `bun run test:browser` for tests. Add `--measure` to the browser command to repeat the comparison.

[MIT](LICENSE)
