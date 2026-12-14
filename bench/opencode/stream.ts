import assert from "node:assert/strict";
import type { SessionMessageInfo } from "@opencode/client";
import type { Renderable } from "@opentui/core";
import { CliRenderEvents, MarkdownRenderable, TextareaRenderable } from "@opentui/core";
import { createAppFixture } from "../test/fixture/app";
import { directory, json } from "../test/fixture/tui-client";

const [, , scenario, variant] = process.argv;
const burst = scenario === "burst";
const sessionID = "ses_build";
const assistantMessageID = "msg_tail";
const tokens = { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } };
const session = {
  id: sessionID,
  title: "Build report",
  projectID: "proj_test",
  location: { directory },
  cost: 0,
  tokens,
  time: { created: 0, updated: 0 },
};
const model = { providerID: "fixture", id: "fixture" };
const history: SessionMessageInfo[] = [];
for (let i = 0; i < (burst ? 100 : 1); i++) {
  const id = "msg_" + String(i).padStart(3, "0");
  history.push(
    { id: id + "a", type: "user", text: `Review build ${i}`, time: { created: i * 3 } },
    {
      id: id + "b",
      type: "assistant",
      agent: "build",
      model,
      finish: "stop",
      time: { created: i * 3 + 1, completed: i * 3 + 2 },
      content: [
        {
          type: "text",
          text: `## Build ${i}\n\nReviewed **changes** in [files](https://example.org).\n\n- Lint passed\n- Compiled\n- Tests passed`,
        },
      ],
    },
  );
}
const prefix = burst
  ? "\n\n```ts\n" +
    Array.from({ length: 300 }, (_, i) => `const path${i} = "src/feature-${i}.ts"`).join("\n") +
    "\n```\n\n"
  : "";
let text = prefix + "Latest revisions";
history.push(
  {
    id: "msg_request",
    type: "user",
    text: "List revisions and summarize the checks",
    time: { created: 400 },
  },
  {
    id: assistantMessageID,
    type: "assistant",
    agent: "build",
    model,
    time: { created: 401 },
    content: [{ type: "text", text }],
  },
);
const now = () => performance.now();
const start = now();
await using app = await createAppFixture({
  width: 100,
  height: 34,
  args: { sessionID },
  config: { animations: false, tabs: { mode: "off" }, experimental: { "session-find": true } },
  fetch(url) {
    assert.equal(url.hostname, "127.0.0.1");
    if (url.pathname === "/api/session") return json({ data: [session], cursor: {} });
    if (url.pathname === "/api/session/" + sessionID) return json({ data: session });
    if (url.pathname.endsWith("/message")) return json({ data: history.toReversed(), cursor: {} });
    if (url.pathname.endsWith("/inbox")) return json({ data: [] });
  },
});
await app.waitForFrame(
  (frame) =>
    frame.includes("Latest revisions") && app.renderer.currentFocusedRenderable instanceof TextareaRenderable,
);
const startup = now() - start;
await app.waitForVisualIdle({ quietFrames: 5 });
await Bun.sleep(500);
const rss = process.memoryUsage.rss();
const cpu = process.cpuUsage();
await Bun.sleep(300);
const idle = process.cpuUsage(cpu);

const parts = [
  "\n\n- **Checks",
  " passed** on [Linux",
  "](https://example.org)\n",
  "- Build results\n",
  "\n| OS | Status |\n|",
  "---|---|\n| Linux | ok |\n",
  "\n``",
  "`ts\nconst count = 1",
  "\n``",
  "`\n\n",
];
const interval = burst ? 4 : 23;
const count = burst ? 240 : 50;
const revisions = Array.from({ length: count }, (_, i) => `rev${String(i).padStart(3, "0")} `);
const sent: number[] = [];
const latency: number[] = [];
const gaps: number[] = [];
let last = 0;
let seen = 0;
let sawMarkdown = false;
let typed = 0;
let inputLag = 0;
const collect = () => {
  const time = now();
  if (last) gaps.push(time - last);
  last = time;
  const frame = app.captureCharFrame();
  sawMarkdown ||= frame.includes("Checks passed") && frame.includes("Linux") &&
    frame.includes("┌") && frame.includes("Status") && frame.includes("const count = 1");
  if (typed && !inputLag && frame.split("\n").some((line) => line.replace("┃", "").trim() === "z"))
    inputLag = time - typed;
  while (seen < sent.length && frame.includes(revisions[seen].trim())) latency.push(time - sent[seen++]);
};
app.renderer.on(CliRenderEvents.FRAME, collect);
const streamCPU = process.cpuUsage();
const streamStart = now();
for (const [i, delta] of [...parts, ...revisions].entries()) {
  const delay = streamStart + i * interval - now();
  if (delay > 0) await Bun.sleep(delay);
  if (i === count / 2) {
    typed = now();
    app.mockInput.pressKey("z");
  }
  if (i >= parts.length) sent.push(now());
  text += delta;
  app.events.emit({
    type: "session.text.delta",
    id: "evt_delta_" + i,
    created: 500 + i,
    data: { sessionID, assistantMessageID, ordinal: 0, delta },
  });
}
await app.waitForFrame(() => seen === count);
app.renderer.off(CliRenderEvents.FRAME, collect);
assert(sawMarkdown, "List, table and code did not render during the stream");
assert(inputLag > 0, "Typing did not appear while streaming");
const used = process.cpuUsage(streamCPU);
const elapsed = now() - streamStart;
// End a reply while text is queued. Late deltas must not overwrite the final replacement.
for (let i = 0; i < 3; i++) {
  app.events.emit({
    type: "session.text.delta",
    id: "evt_pending_" + i,
    created: 790 + i,
    data: { sessionID, assistantMessageID, ordinal: 0, delta: " draft" },
  });
}
const completion = now();
text += "\n\n**All checks complete**";
app.events.emit({
  type: "session.text.ended",
  id: "evt_text_end",
  created: 800,
  durable: { aggregateID: sessionID, seq: 1, version: 1 },
  data: { sessionID, assistantMessageID, ordinal: 0, text },
});
app.events.emit({
  type: "session.step.ended",
  id: "evt_step_end",
  created: 801,
  durable: { aggregateID: sessionID, seq: 2, version: 1 },
  data: { sessionID, assistantMessageID, finish: "stop", cost: 0, tokens },
});
await app.waitForFrame((frame) => frame.includes("All checks complete"));
const finish = now() - completion;
await app.waitForVisualIdle({ quietFrames: 5 });
await Bun.sleep(500);
const rssGrowth = (process.memoryUsage.rss() - rss) / 2 ** 20;
function matches(node: Renderable): boolean {
  return (
    (node instanceof MarkdownRenderable && !node.streaming && node.content === text.trim()) ||
    node.getChildren().some(matches)
  );
}
assert(matches(app.renderer.root), "Missing final Markdown content or streaming flag");
const screen = app.captureSpans();
await Bun.write(
  "screen.txt",
  screen.lines
    .map((line) =>
      JSON.stringify(
        line.spans.map((span) => [
          span.text,
          span.width,
          span.fg.toInts(),
          span.bg.toInts(),
          span.attributes,
        ]),
      ),
    )
    .join("\n") + "\n",
);
app.resize(60, 34);
await app.waitForFrame(
  (frame) => frame.includes("All checks complete") && frame.includes(revisions.at(-1)!.trim()),
);
app.mockInput.pressKey("x", { ctrl: true });
app.mockInput.pressKey("f");
await app.waitForFrame((frame) => frame.includes("Find in session"));
await app.mockInput.typeText("rev000");
await app.waitForFrame((frame) => frame.includes("1 of 1") && frame.includes("rev000"));
app.mockInput.pressEscape();
await app.waitForFrame(
  (frame) => !frame.includes("1 of 1") && app.renderer.currentFocusedRenderable instanceof TextareaRenderable,
);
await app.mockInput.typeText("continue");
await app.waitForFrame((frame) => frame.includes("zcontinue"));

const quantile = (samples: number[], q: number) =>
  samples.toSorted((a, b) => a - b)[Math.ceil(q * samples.length) - 1];
await Bun.write(
  "sample.json",
  JSON.stringify(
    {
      scenario,
      variant,
      startup,
      elapsed,
      finish,
      rssGrowth,
      inputLag,
      cpu: (used.user + used.system) / 1000,
      idle: (idle.user + idle.system) / 1000,
      p50: quantile(latency, 0.5),
      p95: quantile(latency, 0.95),
      max: Math.max(...latency),
      gap95: quantile(gaps, 0.95),
      maxGap: Math.max(...gaps),
      frames: gaps.length + 1,
    },
    (_, value) => (typeof value === "number" ? +value.toFixed(2) : value),
  ) + "\n",
);
