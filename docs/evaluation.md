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
