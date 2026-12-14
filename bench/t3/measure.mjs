import assert from "node:assert/strict";
import { launch, open } from "./browser.mjs";

const paragraph = (i) =>
  "Step " + i + ". Compare **warm** requests with `cache.get(key)` before changing the limit.\n\n";
const prose = Array.from({ length: 260 }, (_, i) => paragraph(i)).join("");
const codePrefix =
  "```ts\n" +
  Array.from({ length: 900 }, (_, i) => "const entry" + i + " = cache.read(" + i + ");\n").join("");
const workloads = {
  short: { rows: 0, prefix: "", count: 36, period: 35 },
  long: { rows: 2000, prefix: prose, count: 60, period: 25 },
  steady: { rows: 2000, prefix: prose, count: 60, period: 25, settle: 1400 },
  huge: { rows: 2000, prefix: prose.repeat(6), count: 60, period: 25, settle: 1400 },
  unique: {
    rows: 2000,
    prefix: Array.from({ length: 1560 }, (_, i) => paragraph(i)).join(""),
    count: 60,
    period: 25,
    settle: 1400,
  },
  burst: { rows: 2000, prefix: prose, count: 180, period: 5 },
  code: { rows: 2000, prefix: codePrefix + "```\n\n", count: 90, period: 10 },
  smallCode: { rows: 0, prefix: "```ts\n// ", count: 48, period: 25 },
  open: { rows: 2000, prefix: codePrefix + "// ", count: 48, period: 25 },
  global: {
    rows: 50,
    prefix: "[see][note]\n\n" + prose.slice(0, 2400) + "\n\n[note]: https://example.com\n\n",
    count: 60,
    period: 12,
  },
};
const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const round = (x) => Math.round(x * 10) / 10;

async function run(browser, build, workload, phase) {
  const growing = workload === "open" || workload === "smallCode";
  const { rows, prefix, count, period, settle = 350 } = workloads[workload];
  const { page, errors } = await open(browser, build, rows);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  async function metrics() {
    const { metrics } = await cdp.send("Performance.getMetrics");
    return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  }
  const start = await page.evaluate(async () => {
    const viewport = window.list().getScrollableNode();
    const line = document.querySelector(".chat-markdown[data-streaming]");
    const input = document.querySelector("input[aria-label=Draft]");
    input.focus();
    for (let i = 0; i < 120; i++) {
      await new Promise(requestAnimationFrame);
      const { top, bottom } = line.getBoundingClientRect();
      if (
        top >= 0 &&
        bottom <= viewport.clientHeight &&
        line.checkVisibility({ opacityProperty: true }) &&
        document.activeElement === input &&
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1
      )
        return performance.now();
    }
    throw Error("Opening did not settle");
  });
  const { prepare, visible } = await page.evaluate(async (text) => {
    const start = performance.now();
    window.push(text + "Results");
    const live = document.querySelector(".chat-markdown[data-streaming]");
    for (let i = 0; i < 180; i++) {
      await new Promise(requestAnimationFrame);
      if (text.startsWith("```") && !live.querySelector(".chat-markdown-shiki code")) continue;
      if (!live.textContent.trimEnd().endsWith("Results")) continue;
      const prepare = performance.now() - start;
      if (!text.startsWith("```")) return { prepare };
      const code = live.querySelector(".chat-markdown-shiki code");
      const viewport = window.list().getScrollableNode();
      for (let frame = 0; frame < 180; frame++) {
        await new Promise(requestAnimationFrame);
        const box = code.getBoundingClientRect();
        const clip = viewport.getBoundingClientRect();
        if (
          box.bottom > clip.top &&
          box.top < clip.bottom &&
          code.checkVisibility({ opacityProperty: true })
        ) {
          return { prepare, visible: performance.now() - start };
        }
      }
      throw Error("Highlighted code did not enter the viewport");
    }
    throw Error("Missing initial content");
  }, prefix);
  await page.waitForTimeout(settle);
  await cdp.send("HeapProfiler.collectGarbage");
  const before = await metrics();
  const { latency, commit, queue, gaps, seen, duration, end, distance } = await page.evaluate(
    async ({ prefix, count, period, growing, phase }) => {
      const viewport = window.list().getScrollableNode();
      const now = () => performance.now();
      const live = document.querySelector(".chat-markdown[data-streaming]");
      const latency = [],
        queue = [],
        commit = [],
        gaps = [];
      let text = prefix + "Results",
        seen = 0;
      const worker = new Worker(
        URL.createObjectURL(
          new Blob(
            [
              "onmessage = ({data: {count, period, deadline}}) => {" +
                "const start = deadline ? deadline-performance.timeOrigin : performance.now(); let i=0;" +
                "function send(){postMessage([++i,performance.timeOrigin+performance.now()]);if(i<count)setTimeout(send,start+i*period-performance.now())}" +
                "if(deadline)setTimeout(send,start-performance.now());else send()};" +
                (phase === undefined ? "" : "postMessage(null)"),
            ],
            { type: "text/javascript" },
          ),
        ),
      );
      const sent = [];
      const record = (samples, time) => {
        let line = live.lastElementChild;
        if (growing) {
          // Markdown adds an empty line after the last visible token.
          const tail = live.querySelector(".chat-markdown-shiki code").lastElementChild;
          const empty = tail.classList.contains("line") ? tail : tail.lastElementChild;
          line = empty.previousElementSibling ?? tail.previousElementSibling?.lastElementChild;
        }
        const value = Number(line?.textContent.match(/(\d+)$/)?.[1]);
        if (!value || value <= samples.length) return false;
        while (samples.length < value) samples.push(time - sent[samples.length]);
        return true;
      };
      const observer = new MutationObserver(() => record(commit, now()));
      observer.observe(live, { subtree: true, childList: true, characterData: true });
      const channel = new MessageChannel();
      // At 60 Hz a 25 ms stream lands at two recurring offsets. Give each
      // build the same offsets without making the producer wait for paints.
      let start = now();
      let last = start;
      if (phase !== undefined) {
        await new Promise((resolve) => {
          worker.onmessage = resolve;
        });
        last = await new Promise(requestAnimationFrame);
        start = last + 1000 / 30 + phase;
      }
      worker.onmessage = ({ data: [i, published] }) => {
        sent.push(now());
        queue.push(sent.at(-1) + performance.timeOrigin - published);
        text += growing
          ? ["\nconst row", " = read(", " + ", "); // "][(i - 1) % 4] + i
          : (i % 12 === 0 ? "\n\nBatch " : " item") + i;
        window.push(text);
      };
      worker.postMessage({
        count,
        period,
        deadline: phase === undefined ? undefined : performance.timeOrigin + start,
      });
      while (latency.length < count) {
        const frame = await new Promise(requestAnimationFrame);
        gaps.push(frame - last);
        last = frame;
        // Read after the frame's callbacks, including ones queued after our observer.
        await new Promise((resolve) => {
          channel.port1.onmessage = resolve;
          channel.port2.postMessage(null);
        });
        if (now() - start > 15000) throw Error("Live tail stalled at " + latency.length);
        if (record(latency, now())) seen++;
      }
      observer.disconnect();
      worker.terminate();
      channel.port1.close();
      channel.port2.close();
      const duration = now() - start;
      if (growing) {
        if (live.querySelector(".chat-markdown-shiki code").textContent !== text.slice(6) + "\n")
          throw Error("Incomplete code");
        text += "\n```";
      }
      window.finish(text + "\n\nComplete");
      for (let i = 0; i < 180; i++) {
        await new Promise(requestAnimationFrame);
        const distance = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
        if (
          distance <= 1 &&
          !document.querySelector(".chat-markdown[data-streaming]") &&
          Array.from(document.querySelectorAll(".chat-markdown")).some((el) =>
            el.textContent.endsWith("Complete"),
          )
        ) {
          return {
            latency,
            commit,
            queue,
            gaps,
            seen,
            duration,
            end: now() - start - duration,
            distance,
          };
        }
      }
      throw Error("Final text or end position did not settle");
    },
    { prefix, count, period, growing, phase },
  );
  const after = await metrics();
  await page.waitForTimeout(350);
  await cdp.send("HeapProfiler.collectGarbage");
  const settled = await metrics();
  await page.waitForTimeout(500);
  const idle = await metrics();
  // Include one full cycle of the host's three-second connection poll.
  let idle3000;
  if (phase !== undefined) {
    await page.waitForTimeout(2500);
    idle3000 = round(((await metrics()).TaskDuration - settled.TaskDuration) * 1000);
  }
  assert.equal(latency.length, count);
  assert.equal(commit.length, count);
  assert.deepEqual(errors, []);
  await page.close();
  return {
    workload,
    build,
    phase,
    start: round(start),
    prepare: round(prepare),
    visible: visible === undefined ? undefined : round(visible),
    p50: round(quantile(latency, 0.5)),
    p95: round(quantile(latency, 0.95)),
    arrival95: round(
      quantile(
        latency.map((value, i) => value + queue[i]),
        0.95,
      ),
    ),
    dom95: round(quantile(commit, 0.95)),
    maxGap: round(Math.max(...gaps)),
    stalls: gaps.filter((t) => t > 34).length,
    seen,
    duration: round(duration),
    end: round(end),
    distance,
    layout: round((after.LayoutDuration - before.LayoutDuration) * 1000),
    script: round((after.ScriptDuration - before.ScriptDuration) * 1000),
    task: round((after.TaskDuration - before.TaskDuration) * 1000),
    heapMiB: round(settled.JSHeapUsedSize / 1048576),
    heap: round((settled.JSHeapUsedSize - before.JSHeapUsedSize) / 1048576),
    idle3000,
    idle: round((idle.TaskDuration - settled.TaskDuration) * 1000),
  };
}

const browser = await launch();
try {
  console.error(browser.version());
  const names = process.argv.slice(3);
  for (let i = 0; i < Number(process.argv[2] ?? 4); i++) {
    for (const workload of names.length ? names : Object.keys(workloads)) {
      const builds = process.env.BUILDS?.split(",") ?? ["control", "host", "galley"];
      for (const build of i % 2 ? builds.reverse() : builds) {
        const phase = process.env.MATCH_FRAMES === "1" ? (i * 3) % 8 : undefined;
        console.log(JSON.stringify(await run(browser, build, workload, phase)));
      }
    }
  }
} finally {
  await browser.close();
}
