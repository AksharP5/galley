# Galley

Galley renders streaming AI replies in React. If the model adds one word after a long code example, Galley keeps the example on screen and parses the new text.

Already using the synchronous `react-markdown` component? Change the import path and keep your JSX.

```tsx
import Markdown from "@aksharp5/galley/markdown";

<Markdown key={message.id}>{message.text}</Markdown>
```

Pass the **full reply so far** on each update. Give each message a stable key. Your app keeps control of scrolling, tool calls, approvals and message history.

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

This entry enables `remark-gfm`. You can keep an existing `remarkPlugins={[remarkGfm]}` prop.

Both entry points export the same `Options`, `Components`, `ExtraProps`, `AllowElement`, `UrlTransform` and `defaultUrlTransform` as `react-markdown`. Keep importing `MarkdownAsync` and `MarkdownHooks` from `react-markdown`.

## Live and saved replies

Streaming is on by default. Pass `streaming={false}` for saved replies so each opens as a single document. When a live reply finishes or stops, switch to `false` with the final text. The finished sections stay mounted.

```tsx
import { Galley } from "@aksharp5/galley/markdown";

<Galley
  key={message.id}
  content={message.text}
  streaming={message.streaming}
  components={components}
/>
```

## How it works

Galley finds places where the reply can safely split. React reuses the finished sections as the last one grows. If the model edits an earlier section, Galley goes back to the last unchanged boundary.

| What arrives | What Galley does |
| --- | --- |
| More prose or code | Renders simple paragraphs, flush-left fences and resolved reference links directly to React elements, skipping unified setup. Readers can keep a selection in the unchanged part. |
| Another list item or table row | Reuses earlier rows in pipe-delimited GFM tables and tight bullet lists directly, and falls back to incremental row reuse for other simple lists and tables. Reparses the last row in case it changed. |
| A late link or footnote definition | Resolves sections with references together. Unrelated paragraphs stay mounted. Brackets inside code fences stay literal. |
| URL rules, HTML skipping or tag lists | Keeps incremental rendering active for `urlTransform`, `skipHtml`, `allowedElements`, `disallowedElements` and `unwrapDisallowed`. |
| Custom plugins or `allowElement` | Passes the complete document to `react-markdown` so plugins and element-index filters see the full tree. |

You can write `components={{ a: Link }}` inline. Define `Link` outside the rendering function so it stays the same component across updates. Custom components receive the original source positions. If you supply your own paragraph or code renderer, it controls selection inside it. A highlighter still receives the complete code string.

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

In a [Chromium test](docs/evaluation.md), Galley spent **11.35 ms** rendering 24 updates to a reply with a link, a list, a code block and 260 paragraphs. `react-markdown` spent **201.25 ms**. On a short plain paragraph the totals were 9.30 and 12.65 ms. Galley beat `react-markdown` on open, streaming updates, p95 and completion across all 25 measured workloads. These measurements cover rendering through layout. Your app still pays for painting, highlighting and any work it does on each update.

Keeping sections mounted costs memory. With 880 streamed paragraphs on a fresh page, the JavaScript heap grew by 2.11 MB with Galley (2.78 to 4.89 MB) and 1.66 MB with `react-markdown` (2.78 to 4.45 MB).

Run `bun run check` and `bun run test:browser` for tests. Add `--measure` to the browser command to repeat the comparison.

[MIT](LICENSE)
