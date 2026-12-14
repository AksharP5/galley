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
  const item = (i) =>
    "- Verify **entry " + i + "** via `store.get(item)` and revalidate the current branch.";
  const table = name === "table" || name === "files";
  const row = (i) => {
    const path = `src/cache${i}.ts`;
    const file = name === "files" ? `[${path}](/files/${path}#L1)` : path;
    return `| ${file} | **Changed** | ${i} |`;
  };
  const indexed = "const item = ids[0] ?? items[0];\n";
  const prefixes = {
    reference: "See [source][file].\n\n",
    footnote: "See the cache guide.[^a]\n\n[^a]: Read the API docs.\n\n",
    generic: "Use `Map<string, T>` for cached data.\n\n",
    mapped: "```ts\ntype Keys<T> = { [K in keyof T]: T[K] };\n```\n\n",
    gfm: "See www.example.org.\n\n- [x] Read\n- [ ] Edit\n\nFile | Status\n--- | ---\ncache.ts | ~~old~~ new\n\n",
    mixed: "See [the docs](/docs).\n\n- Read the file\n- Edit it\n\n```ts\nconst x = 1;\n```\n\n",
  };
  let text;
  if (name === "plain" || name === "gfm-short" || name === "thread") text = "Checking the cache";
  else if (name === "code")
    text = "Review the code.\n\n```ts\n" + "const line = collection.get(key);\n".repeat(1000);
  else if (name === "steps")
    text = "1. Create a file.\n2. Add this code.\n\n   ```ts\n" + ("   " + indexed).repeat(1000);
  else if (name === "nested")
    text =
      "Copy this Markdown.\n\n````md\n" +
      "Example\n\n```ts\nconst line = collection.get(key);\n```\n".repeat(200);
  else if (name === "citations" || name === "citing")
    text =
      Array.from({ length: 80 }, (_, i) => `[doc${i}]: /guide/${i}\n`).join("") +
      "\n" +
      Array.from({ length: 80 }, (_, i) => `Read **step ${i}** in [guide ${i}][doc${i}].\n\n`).join("") +
      "Next";
  else if (name === "indexed")
    text =
      "See [API notes][a].\n\n[a]: /docs\n\nHere is a complete example.\n\n```ts\n" +
      indexed.repeat(1100);
  else if (name === "list")
    text = "Checks\n\n" + Array.from({ length: 320 }, (_, i) => item(i)).join("\n");
  else if (table)
    text =
      "Files\n\n| File | Status | Lines |\n| --- | --- | ---: |\n" +
      Array.from({ length: 190 }, (_, i) => row(i)).join("\n");
  else if (name === "single") text = "Check whether the item is stored. ".repeat(400);
  else if (name === "dense")
    text = "A *mixed* line with `some code` and a [file](/path). ".repeat(150);
  else
    text =
      (name === "linked" ? prefixes.reference : (prefixes[name] ?? "")) +
      history(name === "short" ? 1 : name === "growing" ? 0 : 260) +
      "Checking";
  if (name === "windows") text = text.replaceAll("\n", "\r\n");
  const saved =
    name === "thread"
      ? Array.from({ length: 40 }, (_, i) => "Result " + i + ". **Verified** the `cache` entry.")
      : undefined;
  window.render(["Waiting"], true);
  await frame();

  const gfm =
    table || ["gfm", "gfm-short", "footnote", "indexed", "citations", "citing", "dense"].includes(name);
  function show(streaming) {
    const start = performance.now();
    if (gfm) window.gfm(text, baseline, streaming);
    else window.markdown(text, streaming, baseline, saved);
    window.scrollTo(0, document.body.scrollHeight);
    return performance.now() - start;
  }

  const open = show(true);
  const updates = [];
  for (let i = 1; i <= 24; i++) {
    await frame();
    await frame();
    if (name === "code") text += "const key" + i + " = 4;\n";
    else if (name === "nested") text += "For step " + i + ", use `cache.get(key)`.\n";
    else if (name === "steps") text += "   " + indexed;
    else if (name === "indexed") text += indexed;
    else if (name === "citing") text += ` See [doc${i}].`;
    else if (name === "list") text += "\n" + item(319 + i);
    else if (table) text += "\n" + row(189 + i);
    else if (name === "linked" && i === 1) text += ".\n\n[file]: /cache.ts\n\nMore";
    else if (name === "footnote" && i === 1) text += " the cache guide.[^a] Steps";
    else if (name === "growing") text += "\n\n" + history(10) + "Verified " + i;
    else text += " " + i;
    updates.push(show(true));
  }
  await frame();
  if (name === "code") text += "```";
  else if (name === "nested") text += "````";
  else if (name === "steps") text += "   ```\n\n3. Run it.";
  else if (name === "citations") text += ". See [doc0].";
  else if (name === "indexed") text += "```\n\nRead [a] now.";
  else if (table) text += "\n\nDone.";
  else if (name === "reference") text += ".\n\n[file]: /cache.ts";
  else text += ".";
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
    "gfm-short",
    "short",
    "single",
    "dense",
    "prose",
    "windows",
    "mixed",
    "generic",
    "mapped",
    "gfm",
    "table",
    "files",
    "list",
    "growing",
    "code",
    "steps",
    "nested",
    "indexed",
    "citations",
    "citing",
    "reference",
    "linked",
    "footnote",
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
  const sample = async (kind, count) => {
    await session.send("HeapProfiler.collectGarbage");
    const { usedSize } = await session.send("Runtime.getHeapUsage");
    console.log(JSON.stringify({ kind, count, heapBytes: usedSize }));
  };
  for (const [kind, batch] of [["paragraphs", 220], ["references", 30]]) {
    await page.evaluate(() => window.render(["Waiting"], false));
    await sample(kind, 0);
    for (let start = 0; start < 4 * batch; start += batch) {
      await page.evaluate(({ kind, start, batch }) => {
        let text = "";
        for (let i = 0; i < start + batch; i++) {
          if (kind === "references") {
            text += `\n\nSee [**section ${i}**][page${i}].\n\nReview the command before running it.`;
            if (i >= start) window.markdown(text, true);
            text += `\n\n[page${i}]: /guide/${i}\n\nThis is part ${i}.`;
          } else {
            text += `\n\nCheck ${i} of this long status report. See the remaining work and answer a question.`;
          }
          if (i >= start) window.markdown(text, true);
        }
      }, { kind, start, batch });
      await sample(kind, start + batch);
    }
    assert.equal(await page.locator(kind === "references" ? "a" : "p").count(), 4 * batch);
    await page.evaluate(() => window.render(["Done"], false));
    await sample(kind, 0);
  }
  await session.detach();
}
