# Galley

Galley renders streaming AI replies in React. When the next word arrives, it reuses finished paragraphs so the browser can spend less time rendering the same text.

```tsx
import { Galley } from "@aksharp5/galley/markdown";

<Galley key={message.id} content={message.text} streaming={message.streaming} />
```

Pass the **full reply so far** on each update. Set `streaming` to `false` when the reply finishes or stops. Give each reply its own key. Your app owns the conversation, tools, approvals and scrolling.

## Add it to a React app

Galley uses React 18 or newer and `react-markdown` 10. Install from GitHub with npm. The repository builds the package during installation.

```sh
npm install github:AksharP5/galley react-markdown@^10.1.0
```

Already using `react-markdown`? Keep your components and pass the text as children.

```tsx
import { Galley } from "@aksharp5/galley/markdown";

<Galley key={message.id} streaming={message.streaming} components={components}>
  {message.text}
</Galley>
```

Reuse the same `components` object between updates. Galley keeps the parser’s URL handling, HTML rules and source positions. Plugins, filters and other Markdown options run on the whole reply because they can depend on distant parts of the document.

## What happens as the answer grows

Imagine a reply with two finished paragraphs and a third that’s still growing. Galley lets React reuse the first two while the Markdown parser works on the third. If the sender corrects an earlier paragraph, Galley renders the change. When the reply finishes, the paragraphs stay mounted so a reader can keep a selection.

The shortcut works on simple, single-line paragraphs separated by blank lines. At a list, fence, reference or other ambiguous boundary, Galley keeps the remaining text together. An existing completed message starts as one document. A reply that starts with a large code block may see little benefit from the Markdown component.

| If your app already has… | Use |
| --- | --- |
| A parser that knows where blocks or code lines end | [`createBlockRenderer`](docs/rendering.md) to keep your own React or native views |
| More text updates than the display can show | [`createStream`](docs/rendering.md#optional-frame-scheduling) to paint the latest snapshot each frame |
| Batching in the host | Keep that batching. An extra queue made [OpenCode](docs/opencode.md) slower during bursts. |

## Try the example

With Bun 1.4.4, run these commands in a clone.

```sh
bun install --frozen-lockfile
bun run example
python3 -m http.server 8080 --bind 127.0.0.1 --directory .local/example
```

Open [localhost:8080](http://127.0.0.1:8080). Expand **Read cache.ts**, select text as it arrives, then stop and replay the answer. [View the example source](example/reply.tsx).

## Evidence

In [two browser runs](docs/evaluation.md#react-markdown-comparison), Galley spent 91–92% less time updating a 260-paragraph reply than `react-markdown`. A short reply was about even. A link defined at the end forced a full parse and took slightly longer to finish.

Run `bun run check` and `bun run test:browser` for tests. Add `--measure` to the browser command to compare the Markdown component with `react-markdown` on identical replies. Set `CHROMIUM` to your browser executable if it isn’t at `/usr/bin/chromium`.

The [full T3 Code demo](docs/app.md#try-the-app) uses the lower-level renderer and T3’s own Markdown parser. On a long prose reply, the integration used 21% less main-thread time than T3 with the standalone fixes alone. The standalone fixes accounted for most of the improvement on code. Short replies were about even and idle work sometimes increased. [See the measurements and limitations](docs/app.md).

[Native app tests](docs/t3.md#native-clients) check the scheduler with T3’s own Expo and Nitro renderers on Android and iOS. They cover visible updates and completion. Native speed is still unmeasured.

## License

[MIT](LICENSE). The host comparisons are independent experiments. T3 Code and OpenCode are separate projects. Their patches include [upstream source notices](bench/NOTICE.md).
