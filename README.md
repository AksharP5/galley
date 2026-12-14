# Galley

Galley renders streaming Markdown in React. When a new word arrives, it reuses the finished parts of the reply and parses the part that changed.

Already using the synchronous `react-markdown` component? Change the default import and keep your JSX. Keep importing types and plugins from their original packages.

```tsx
import Markdown from "@aksharp5/galley/markdown";

<Markdown key={message.id}>{message.text}</Markdown>
```

Pass the **full reply so far** on each update. Streaming is on by default. Your app keeps control of scrolling, tool calls, approvals and message history.

## Install

Use React 18 or newer. The npm command builds Galley from GitHub using its `prepare` script.

```sh
npm install github:AksharP5/galley react-markdown@^10.1.0
```

If your project blocks install scripts, use the prebuilt package. With [GitHub CLI](https://cli.github.com/) and Bun, run

```sh
gh run download -R AksharP5/galley -n galley -D vendor
bun add ./vendor/aksharp5-galley-0.1.0.tgz react-markdown@^10.1.0
```

You can also unzip the `galley` artifact from a [passing main build](https://github.com/AksharP5/galley/actions/workflows/check.yml?query=branch%3Amain+status%3Asuccess) into `vendor`. Keep the tarball with your project for reproducible installs. For pnpm or npm, replace `bun add` with `pnpm add` or `npm install`.

## GitHub Flavored Markdown

For tables, task lists, strikethrough, footnotes and automatic links, install `remark-gfm@^4.0.1` and change the import.

```tsx
import Markdown from "@aksharp5/galley/gfm";

<Markdown key={message.id}>{message.text}</Markdown>
```

This entry enables `remark-gfm`. You can keep an existing `remarkPlugins={[remarkGfm]}` prop. Custom plugin options, extra plugins and document filters keep using the full parser. Footnotes share one footer across the reply.

## Live and saved replies

If you know which reply is live, pass `streaming` so saved replies open as complete documents. Set it to `false` on completion or cancellation. The named export and `content` prop work too.

```tsx
import { Galley } from "@aksharp5/galley/markdown";

<Galley
  key={message.id}
  content={message.text}
  streaming={message.streaming}
  components={components}
/>
```

## What changes

- **Prose and lists.** The default paragraph keeps selected text when new words arrive after it. Galley reuses completed items in tight lists with one line per item. When a late definition changes an earlier link, Galley resolves the whole reply and keeps unaffected paragraphs mounted.
- **Code.** Galley keeps finished lines of plain code selectable while new lines arrive. A custom highlighter still receives the full code string. If you provide your own `p`, `pre` or `code`, that component controls selection. Reuse your `components` object between renders.
- **History.** With stable props, unchanged replies skip rendering when the parent updates. Finishing a stream keeps existing sections mounted so readers can keep their selection.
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

In [Chromium](docs/evaluation.md), 24 updates to a reply with a link, a list, code and 260 paragraphs took 15.10 ms with Galley and 189.40 ms with `react-markdown`. This measures rendering through layout. Short replies save less time. Some long replies take longer to open, and keeping completed sections mounted uses memory.

Run `bun run check` and `bun run test:browser` for tests. Add `--measure` to the browser command to repeat the comparison.

[MIT](LICENSE)
