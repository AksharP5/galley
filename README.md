# Galley

Galley renders the changing part of an AI reply while the host keeps its own Markdown, code highlighting, tools and scrolling. It works with DOM or native React components. A separate frame scheduler works without React.

[Run the full T3 Code demo](docs/app.md#try-the-app) or [compare the results](docs/app.md). In four alternating runs per build, a 980-line reply finished in 3.72 s on stock T3, 2.46 s with standalone T3 fixes and 2.44 s with Galley plus the shared fixes. Galley added the most value on long prose, using 21% less main-thread time than the standalone fixes. Short replies were about even. The browser did more work than stock in the three-second idle check.

This is a private ESM package. The [T3 Code](docs/t3.md) and [OpenCode](docs/opencode.md) experiments compare real host components with their existing renderers. These integrations run in disposable checkouts. Keep OpenCode's existing renderer. Its client already batches events, and another queue made burst latency worse.

The [mobile tests](docs/t3.md#mobile-webviews) exercise the package and T3’s production web timeline in iOS WKWebView and Android WebView. The [native app tests](docs/t3.md#native-clients) feed generated replies through Galley’s scheduler in T3’s Expo and Nitro clients. Both keep their native text renderers.

## Try it

Use Bun 1.4.4. Run these commands in the checkout.

```sh
bun install --frozen-lockfile
bun run check
bun run example
```

Serve `.local/example` with a static file server. The [example](example/reply.tsx) streams a typed reply. Select the first paragraph, open the file read, then stop and replay the response. To exercise it in Chromium, run `CHROMIUM=/path/to/chromium bun run test:browser`. The default executable is `/usr/bin/chromium`.

For a local app, run `bun run build` and use a file dependency pointing at this directory. React is an optional peer. The engine owns no transport, HTML injection, clipboard access or global cache.

## Render a reply

Declare the component once. Give each message its own key and pass the blocks your parser already recognizes.

```tsx
import { createBlockRenderer } from "@aksharp5/galley/react";

const Reply = createBlockRenderer<string, "light" | "dark">(
  (source, theme, stable) =>
    <HostMarkdown source={source} theme={theme} cache={stable} />
);

<Reply key={message.id} blocks={blocks} context={theme} streaming={message.streaming} />
```

- Keep the array and its values immutable. Galley compares each group of 16 blocks by value with `Object.is`. A changed group reruns its render callback. Stable groups keep their React children. The default block layout adds no wrapper elements.
- On the web, pass `"batch"` as the second argument to share an entrance transition across blocks that arrive together. A group first mounted with 16 settled blocks gets a `div[data-galley-batch]`. Growing groups keep their original DOM as they fill. Check direct-child styles and margins before enabling this mode.
- Block positions identify content within one reply. Use a keyed list for reorderable tool cards. Put changing render options in `context` and reuse it while the options stay the same.
- During streaming, only the last block gets `stable=false`. This flag is a cache hint. A correction can replace earlier blocks. Read the actual message status for permissions, controls and completion.
- A blank line can occur inside a fence or a list. A later reference can change an earlier link. When the parser cannot guarantee independent blocks, pass `[message.text]`. Keep the host's URL rules, sanitizer and extensions.

## Stream a code fence on the web

Use line mode inside a preformatted code block. Pass one immutable value per logical line and render each as a single inline element. The stylesheet lets the browser lay out completed groups independently. It preserves the actual text and separators for selection, copy and search.

```tsx
import "@aksharp5/galley/lines.css";
import { createBlockRenderer } from "@aksharp5/galley/react";

const Lines = createBlockRenderer<string, undefined>(
  (line) => <span>{line}</span>,
  "lines",
);

<pre data-wrap="true" style={{ whiteSpace: "pre-wrap" }}>
  <code><Lines blocks={source.split("\n")} context={undefined} streaming /></code>
</pre>
```

Use `data-wrap="true"` on a wrapping pre or its container to enable independent line boxes. For horizontal scrolling, omit the attribute or set it to `"false"`. The React grouping still works.

Keep the empty last item when the source ends in a newline. For highlighting, pass the host tokenizer's line objects and render their tokens in the span. Reuse completed objects and replace the unfinished ones. A trailing newline added by a Markdown parser can disappear on the next token. Keep it in the display, outside the tokenizer's committed prefix. See the [T3 adapter](docs/t3.md) for the handling of corrections and multiline syntax.

## Optional frame scheduling

```ts
import { createStream } from "@aksharp5/galley";

const reply = createStream<string>(showText);
reply.push("The");
reply.push("The result");
reply.finish("The result is ready.");
```

Use one stream per independently replaceable value. The first push after idle renders immediately. Further pushes before a frame replace the pending snapshot. After a quiet frame the scheduler stops. `finish(value)` cancels any pending frame and delivers the final snapshot synchronously. `cancel()` discards pending work on unmount or interruption. A host can pass its own frame function as the second argument. It must request a future callback and return its cancellation function.

Keep every raw delta in the source of truth. Send only full display snapshots to Galley. Deliver errors, approvals, tool events and completion directly, even while display frames are suspended. Search and copy should read the authoritative source. Skip scheduling when the host already batches updates.

See [evaluation criteria](docs/evaluation.md) for the checks to run before enabling an adapter.
