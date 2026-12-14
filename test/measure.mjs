import assert from "node:assert/strict";

// Both renderers use the same production bundle and synchronous React updates.
// Measure through layout, excluding the deliberate frame waits.
async function stream({ name, baseline }) {
  const frame = () => new Promise(requestAnimationFrame);
  const history = (count) =>
    Array.from(
      { length: count },
      (_, i) => "Check " + i + ". Read `cache.get(key)` before updating the *limit*.\n\n",
    ).join("");
  const mixed =
    "See [the docs](/docs).\n\n- Read the file\n- Edit it\n\n```ts\nconst x = 1;\n```\n\n";
  const start = name === "reference" ? "See [source][file].\n\n" : name === "mixed" ? mixed : "";
  let text =
    name === "plain" || name === "thread"
      ? "Checking the cache"
      : name === "code"
        ? "Review the code.\n\n```ts\n" + "const line = collection.get(key);\n".repeat(1000)
        : start + history(name === "short" ? 1 : name === "growing" ? 0 : 260) + "Checking";
  if (name === "windows") text = text.replaceAll("\n", "\r\n");
  const saved =
    name === "thread"
      ? Array.from({ length: 40 }, (_, i) => "Result " + i + ". **Verified** the `cache` entry.")
      : undefined;
  window.render(["Waiting"], true);
  await frame();

  function show(streaming) {
    const start = performance.now();
    window.markdown(text, streaming, baseline, saved);
    window.scrollTo(0, document.body.scrollHeight);
    return performance.now() - start;
  }

  const open = show(true);
  const updates = [];
  for (let i = 1; i <= 24; i++) {
    await frame();
    await frame();
    if (name === "code") text += "const key" + i + " = 4;\n";
    else if (name === "growing") text += "\n\n" + history(10) + "Verified " + i;
    else text += " " + i;
    updates.push(show(true));
  }
  await frame();
  text += name === "code" ? "```" : name === "reference" ? ".\n\n[file]: /cache.ts" : ".";
  const finish = show(false);
  return {
    open,
    work: updates.reduce((a, b) => a + b),
    p95: updates.sort((a, b) => a - b)[22],
    finish,
    html: document.querySelector("main").innerHTML,
  };
}

export async function measureMarkdown(page) {
  for (const name of [
    "plain",
    "short",
    "prose",
    "windows",
    "mixed",
    "growing",
    "code",
    "reference",
    "thread",
  ]) {
    let expected;
    const order = name === "thread" ? [true, "memo", false] : [true, false];
    for (let round = 0; round <= 4; round++) {
      for (const baseline of round % 2 ? order : order.toReversed()) {
        const { html, ...times } = await page.evaluate(stream, { name, baseline });
        expected ??= html;
        assert.equal(html, expected);
        if (round) {
          const build = baseline === "memo" ? "memo" : baseline ? "react-markdown" : "galley";
          console.log(JSON.stringify({ name, build, round, ...times }));
        }
      }
    }
  }
  await measureHeap(page);
}

// Force GC between batches so temporary allocations do not hide retained snapshots.
async function measureHeap(page) {
  const session = await page.context().newCDPSession(page);
  const sample = async (paragraphs) => {
    await session.send("HeapProfiler.collectGarbage");
    const { usedSize } = await session.send("Runtime.getHeapUsage");
    console.log(JSON.stringify({ paragraphs, heapBytes: usedSize }));
  };
  await page.evaluate(() => window.render(["Waiting"], false));
  await sample(0);
  for (let start = 0; start < 880; start += 220) {
    await page.evaluate((start) => {
      let text = "";
      for (let i = 0; i < start + 220; i++) {
        text +=
          "\n\nCheck " +
          i +
          " of this long status report. See the remaining work and answer a question.";
        if (i >= start) window.markdown(text, true);
      }
    }, start);
    await sample(start + 220);
  }
  assert.equal(await page.locator("p").count(), 880);
  await page.evaluate(() => window.render(["Done"], false));
  await sample(0);
  await session.detach();
}
