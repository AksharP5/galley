# Integrate an existing renderer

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

Keep the empty last item when the source ends in a newline. For highlighting, pass the host tokenizer's line objects and render their tokens in the span. Reuse completed objects and replace the unfinished ones. A trailing newline added by a Markdown parser can disappear on the next token. Keep it in the display, outside the tokenizer's committed prefix.

## Server rendering

Use the same component, source and streaming flag on the server and client. Galley renders a code block as one string on the server. As tokens arrive in the browser, it updates the changed text at the end so readers can keep a selection in the unchanged part. Custom paragraph and code renderers control their own text.

React can pause layout effects and refs in a hidden `<Activity>`. The text catches up when the reply becomes visible. Use the message source for search and copy while the reply is hidden.

## Optional frame scheduling

```ts
import { createStream } from "@aksharp5/galley";

const reply = createStream<string>(showText);
reply.push("The");
reply.push("The result");
reply.finish("The result is ready.");
```

Use one stream per independently replaceable value. The first push after idle renders immediately. Further pushes before a frame replace the pending snapshot. After a quiet frame the scheduler stops.

- When a reply completes or the reader presses **Stop**, call `finish(received)` with all the text received so far. It cancels the pending frame and delivers that text synchronously, even in a background tab.
- When the view unmounts, call `cancel()` to discard the pending snapshot.

A host can pass its own frame function as the second argument. It must request a future callback and return its cancellation function.

Keep every raw delta in the source of truth. Send only full display snapshots to Galley. Deliver errors, approvals, tool events and completion directly, even while display frames are suspended. Search and copy should read the authoritative source. Skip scheduling when the host already batches updates.

See [evaluation criteria](evaluation.md) for the checks to run before enabling an adapter.
