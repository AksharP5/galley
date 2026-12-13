import assert from "node:assert/strict";
import { launch, open } from "./browser.mjs";

const paragraph = (i) =>
  "Step " + i + ". Compare **warm** requests with `cache.get(key)` before changing the limit.\n\n";
const prose = Array.from({ length: 260 }, (_, i) => paragraph(i)).join("");
const fence =
  "```ts\n" +
  Array.from({ length: 900 }, (_, i) => "const entry" + i + " = cache.read(" + i + ");\n").join(
    "",
  ) +
  "```\n\n";
const workloads = {
  short: { rows: 0, prefix: "", count: 36, period: 35 },
  long: { rows: 2000, prefix: prose, count: 60, period: 25 },
  burst: { rows: 2000, prefix: prose, count: 180, period: 5 },
  code: { rows: 2000, prefix: fence, count: 90, period: 10 },
  global: {
    rows: 50,
    prefix: "[see][note]\n\n" + prose.slice(0, 2400) + "\n\n[note]: https://example.com\n\n",
    count: 60,
    period: 12,
  },
};
const quantile = (values, p) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const round = (x) => Math.round(x * 10) / 10;

async function run(browser, build, workload) {
  const { rows, prefix, count, period } = workloads[workload];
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
  await page.evaluate((text) => window.push(text + "Results"), prefix);
  await page.waitForFunction(() =>
    document.querySelector(".chat-markdown[data-streaming]")?.textContent.endsWith("Results"),
  );
  await page.waitForTimeout(350);
  await cdp.send("HeapProfiler.collectGarbage");
  const before = await metrics();
  const { latency, commit, gaps, seen, duration, end, distance } = await page.evaluate(
    async ({ prefix, count, period }) => {
      const viewport = window.list().getScrollableNode();
      const now = () => performance.now();
      const live = document.querySelector(".chat-markdown[data-streaming]");
      const latency = [],
        commit = [],
        gaps = [];
      let text = prefix + "Results",
        seen = 0;
      const worker = new Worker(
        URL.createObjectURL(
          new Blob(
            [
              "onmessage = ({data: {count, period}}) => {" +
                "const start = performance.now(); let i=0;" +
                "function send(){postMessage(++i);if(i<count)setTimeout(send,start+i*period-performance.now())}send()}",
            ],
            { type: "text/javascript" },
          ),
        ),
      );
      const sent = [];
      const record = (samples, time) => {
        const value = Number(live.lastElementChild?.textContent.match(/(\d+)$/)?.[1]);
        if (!value || value <= samples.length) return false;
        while (samples.length < value) samples.push(time - sent[samples.length]);
        return true;
      };
      const observer = new MutationObserver(() => record(commit, now()));
      observer.observe(live, { subtree: true, childList: true, characterData: true });
      const channel = new MessageChannel();
      const start = now();
      let last = start;
      worker.onmessage = ({ data: i }) => {
        sent.push(now());
        text += (i % 12 === 0 ? "\n\nBatch " : " item") + i;
        window.push(text);
      };
      worker.postMessage({ count, period });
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
          return { latency, commit, gaps, seen, duration, end: now() - start - duration, distance };
        }
      }
      throw Error("Final text or end position did not settle");
    },
    { prefix, count, period },
  );
  const after = await metrics();
  await page.waitForTimeout(350);
  await cdp.send("HeapProfiler.collectGarbage");
  const settled = await metrics();
  await page.waitForTimeout(500);
  const idle = await metrics();
  assert.equal(latency.length, count);
  assert.equal(commit.length, count);
  assert.deepEqual(errors, []);
  await page.close();
  return {
    workload,
    build,
    start: round(start),
    p50: round(quantile(latency, 0.5)),
    p95: round(quantile(latency, 0.95)),
    dom95: round(quantile(commit, 0.95)),
    maxGap: round(Math.max(...gaps)),
    stalls: gaps.filter((t) => t > 34).length,
    seen,
    duration: round(duration),
    end: round(end),
    distance,
    task: round((after.TaskDuration - before.TaskDuration) * 1000),
    heap: round((settled.JSHeapUsedSize - before.JSHeapUsedSize) / 1048576),
    idle: round((idle.TaskDuration - settled.TaskDuration) * 1000),
  };
}

const browser = await launch();
try {
  console.error(browser.version());
  const names = process.argv.slice(3);
  for (let i = 0; i < Number(process.argv[2] ?? 4); i++) {
    for (const workload of names.length ? names : Object.keys(workloads)) {
      const builds = ["control", "host", "galley"];
      for (const build of i % 2 ? builds.reverse() : builds) {
        console.log(JSON.stringify(await run(browser, build, workload)));
      }
    }
  }
} finally {
  await browser.close();
}
