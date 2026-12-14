import assert from "node:assert/strict";
import { launch, open } from "./browser.mjs";

// Start before navigation so Playwright's locator polling isn't part of the interval.
function observeStartup() {
  window.started = new Promise((resolve, reject) => {
    let mounted;
    function check() {
      const viewport = window.list?.()?.getScrollableNode();
      const line = document.querySelector(".chat-markdown[data-streaming] > p");
      const input = document.querySelector("input[aria-label=Draft]");
      if (viewport && line?.textContent === "Ready" && input) {
        if (!mounted) {
          mounted = performance.now();
          input.focus();
        }
        const { top, bottom } = line.getBoundingClientRect();
        if (
          top >= 0 &&
          bottom <= viewport.clientHeight &&
          line.checkVisibility({ opacityProperty: true }) &&
          document.activeElement === input &&
          viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1
        ) {
          resolve({
            mounted,
            ready: performance.now(),
            rowsMounted: document.querySelectorAll("[data-timeline-row-id]").length,
          });
          return;
        }
      }
      if (performance.now() > 10000) return reject(Error("Timeline did not become ready"));
      requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  });
}

async function run(browser, build, rows) {
  const page = await browser.newPage({ viewport: { width: 960, height: 720 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.addInitScript(observeStartup);
  const { errors } = await open(browser, build, rows, page);
  const sample = await page.evaluate(async () => ({
    ...(await window.started),
    loaded: performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd,
    count: performance.getEntriesByType("resource").length,
  }));
  const { metrics } = await cdp.send("Performance.getMetrics");
  const counters = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  assert.deepEqual(errors, []);
  await page.close();
  return {
    rows,
    build,
    ...sample,
    task: counters.TaskDuration * 1000,
    layout: counters.LayoutDuration * 1000,
    layouts: counters.LayoutCount,
    script: counters.ScriptDuration * 1000,
  };
}

const sizes = process.argv.length > 3 ? process.argv.slice(3).map(Number) : [0, 2000];
const browser = await launch();
try {
  for (let i = 0; i < Number(process.argv[2] ?? 8); i++) {
    for (const rows of sizes) {
      const builds = process.env.BUILDS?.split(",") ?? ["control", "host", "galley"];
      for (const build of i % 2 ? builds.reverse() : builds) {
        console.log(JSON.stringify(await run(browser, build, rows)));
      }
    }
  }
} finally {
  await browser.close();
}
