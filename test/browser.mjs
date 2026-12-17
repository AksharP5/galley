import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";
import { measureMarkdown } from "./measure.mjs";

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
  args: ["--mute-audio"],
});
try {
  const page = await browser.newPage({ viewport: { width: 760, height: 720 } });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setContent("<main></main>");
  await page.addScriptTag({ path: resolve(".local/test/blocks.js") });
  const results = await page.evaluate(() => {
    const blocks = Array.from({ length: 32 }, (_, i) => "Block " + i);
    window.render(blocks, true);
    const items = document.querySelectorAll("p");
    getSelection().setBaseAndExtent(items[15].firstChild, 0, items[16].firstChild, 8);
    const previous = getSelection().toString();
    window.render([...blocks, "Draft"], true);
    const selected = getSelection().toString();
    const closed = items[31].ariaBusy;
    window.render([...blocks, "Final"], false, "es");
    const last = document.querySelector("p:last-child");
    const language = items[0].lang;
    window.render(["Replacement"], false);
    return {
      previous,
      selected,
      closed,
      language,
      final: last.textContent,
      busy: last.ariaBusy,
      replaced: document.body.innerText,
    };
  });
  assert.match(results.previous, /Block 15\s+Block 16/);
  assert.equal(results.selected, results.previous);
  assert.equal(results.closed, "false");
  assert.equal(results.language, "es");
  assert.equal(results.final, "Final");
  assert.equal(results.busy, "false");
  assert.equal(results.replaced, "Replacement");

  const selection = await page.evaluate(() => {
    const blocks = Array.from({ length: 36 }, (_, i) => "Paragraph " + i);
    window.batch(blocks.slice(0, 20), true);
    const items = document.querySelectorAll("p");
    getSelection().setBaseAndExtent(items[15].firstChild, 0, items[16].firstChild, 12);
    window.batch(blocks, true);
    window.batch(blocks, false);
    return getSelection().toString();
  });
  assert.match(selection, /^Paragraph 15\s+Paragraph 16$/);

  await page.addStyleTag({ path: resolve("src/lines.css") });
  const code = await page.evaluate(() => {
    const lines = Array.from({ length: 35 }, (_, i) => "const x" + i + " = " + i);
    lines[15] = lines[16] = "";
    window.code(lines);
    const el = document.querySelector("code");
    const spans = el.querySelectorAll(".line");
    getSelection().setBaseAndExtent(spans[14].firstChild, 0, spans[17].firstChild, 9);
    window.code([...lines, "const y"]);
    const selected = getSelection().toString();
    const visible = el.innerText;
    const source = el.textContent;
    return { selected, visible, source, original: lines.join("\n") };
  });
  assert.equal(code.selected, "const x14 = 14\n\n\nconst x17");
  assert.equal(code.visible, code.original + "\nconst y");
  assert.equal(code.source, code.visible);
  // A separator outside an inline block paints a selection stripe as tall as
  // the entire group. Compare against native text on the same browser and font.
  const pre = page.locator("pre");
  const grouped = await pre.screenshot();
  await page.evaluate((source) => {
    window.code([source], true);
    const text = document.querySelector("code").firstChild;
    getSelection().setBaseAndExtent(
      text,
      source.indexOf("const x14"),
      text,
      source.indexOf("const x17") + 9,
    );
  }, code.source);
  const native = await pre.screenshot();
  assert.ok(grouped.equals(native), "Line groups changed the painted selection");
  await page.evaluate(() => window.code(["edited", "", "last"]));
  assert.equal(await pre.textContent(), "edited\n\nlast");

  if (process.argv.includes("--measure")) await measureMarkdown(page);

  // The default import needs no status flag. Keep the selected word as a
  // paragraph ends, the next block starts and a late definition arrives.
  const paragraph = await page.evaluate(() => {
    window.render(["Waiting"], false);
    let text = "The code";
    window.markdown(text);
    const word = document.querySelector("p").firstChild;
    getSelection().setBaseAndExtent(word, 8, word, 4);
    for (const chunk of [" is", " **re", "ady**.", "\r", "\n", "\r\n", "- Item", "\r\n\r\n[doc]: /file"]) {
      text += chunk;
      window.markdown(text);
    }
    const selected = getSelection().toString();
    const backward = getSelection().anchorOffset > getSelection().focusOffset;
    window.markdown(text.replace("code", "file"));
    return { selected, backward, corrected: getSelection().toString() };
  });
  assert.deepEqual(paragraph, { selected: "code", backward: true, corrected: "" });

  const overrides = await page.evaluate(() => {
    window.overrides("Checking", true);
    const renders = window.overrides("Checking the cache", true);
    const tail = document.querySelector("main p:last-child").textContent;
    window.overrides("Done", false);
    const replaced = Array.from(document.querySelectorAll("strong"), (el) => el.textContent);
    return { renders, tail, replaced };
  });
  assert.deepEqual(overrides, { renders: 0, tail: "Checking the cache", replaced: ["Saved", "Live"] });

  const indexed = await page.evaluate(() => {
    window.overrides("Preparing", true);
    const start = "See **examples** in [docs].\n\n[docs]: /guide\n\n````md\nitems[0]";
    window.overrides(start, true);
    const code = document.querySelector("pre code").firstChild;
    getSelection().setBaseAndExtent(code, 0, code, 5);
    const more = start + "\n```ts\n[ref]: /literal\nitems[1]\n```";
    const renders = window.overrides(more, true);
    window.overrides(more + "\n````\n\nRead [ref].\n\n[ref]: /real", true);
    const links = Array.from(document.querySelectorAll("a"), (a) => a.getAttribute("href"));
    return { renders, links, selected: getSelection().toString() };
  });
  assert.deepEqual(indexed, { renders: 0, links: ["/guide", "/real"], selected: "items" });

  const citations = await page.evaluate(() => {
    const lead = "> [docs]: /guide\n\nRead **this** in [docs].\n\nSee";
    window.overrides(lead, true);
    const button = document.querySelector("p:has(a) button");
    button.focus();
    const renders =
      window.overrides(lead + " [doc", true) +
      window.overrides(lead + " [docs].", true) +
      window.overrides(lead + " [docs].\n\nNext", true);
    const links = Array.from(document.querySelectorAll("a"), (a) => a.getAttribute("href"));
    return { renders, links, focused: button === document.activeElement };
  });
  assert.deepEqual(citations, { renders: 0, links: ["/guide", "/guide"], focused: true });

  const streamed = await page.evaluate(() => {
    const prefix = "Review **changes**.\n\nHere is the [file][link].";
    window.markdown("", true);
    window.markdown(prefix, true);
    const button = document.querySelector("button");
    button.focus();
    const first = document.querySelector("p").firstChild;
    getSelection().setBaseAndExtent(first, 0, first, 6);
    let reply = prefix;
    for (let i = 0; i < 32; i++) {
      reply += "\n\nCheck " + i;
      window.markdown(reply, true);
    }
    const code = reply + "\n\n```ts\nconst x = 1;\n\nconst y = 2;";
    window.markdown(code, true);
    const partial = document.querySelector("pre code").textContent;
    window.markdown(code + "\n```\n\n[link]: /cache.ts", false);
    return {
      partial,
      href: document.querySelector("a").getAttribute("href"),
      focused: button === document.activeElement,
      selected: getSelection().toString(),
    };
  });
  assert.deepEqual(streamed, {
    partial: "const x = 1;\n\nconst y = 2;\n",
    href: "/cache.ts",
    focused: true,
    selected: "Review",
  });

  // Updates elsewhere in a reply must not remount an interactive paragraph.
  const reading = await page.evaluate(() => {
    window.render(["Waiting"], false);
    const lead = "See [docs].\n\nKeep **reading**.";
    window.markdown(lead);
    const button = document.querySelector("button");
    button.focus();
    const text = button.parentNode.firstChild;
    getSelection().setBaseAndExtent(text, 0, text, 4);
    for (const rest of [
      "Next", "Next\n\n1", "Next\n\n1. Step", "Revised\n\n1. Step",
      "Revised\n\n[docs]: /draft", "Revised\n\n[docs]: /draft\n\nNext.",
      "Revised\n\n[docs]: /guide\n\nSee [more](/help).",
      "Revised\n\n[docs]: /guide\n\nSee [more](/help).\n\nDone.",
    ]) window.markdown(lead + "\n\n" + rest);
    return {
      href: document.querySelector("a").getAttribute("href"),
      selected: getSelection().toString(),
      focused: button === document.activeElement,
    };
  });
  assert.deepEqual(reading, { href: "/guide", selected: "Keep", focused: true });

  // Type through the point at which an ordinary paragraph can become a list
  // continuation or a link definition. Compare every intermediate DOM.
  await page.evaluate(() => {
    const paragraphs = "- First\n\n- Second\n\nSee [the file](/cache.ts).";
    const withLink = "Read [docs].\n\nKeep this.\n\n[docs]: /one";
    const snapshots = [
      "", "- First\n\n-", paragraphs, paragraphs + "\n\n[a]",
      paragraphs + "\n\n[a]: /one", paragraphs + "\n\n[a]: /two",
      paragraphs + "\n\nRead [a].\n\n[a]: /two",
      "Read [docs].\n\nKeep this.", withLink, withLink + "\n\nNext.",
      withLink + "\n\nNext.\n\nRead [docs] again.\n\nLast.",
      withLink.replace("/one", "/two") + "\n\nCorrected.",
      "Read [docs].\n\nKeep this.\n\nRemoved.",
      paragraphs.replace("First", "Revised") + "\n\n~~~js\nlet a = 1;\n\n",
      "1. First\n\n2", "1. First\n\n2. Second", "1. First\n\n2. Second\n\n    more",
      "Review.\n```ts", "Review.\n```ts`", "Review.\n```ts\ncode",
      "Next\n\n<!-- hidden\n\nwords -->\n\nVisible",
    ];
    const render = (text, baseline) => {
      window.markdown(text, true, baseline);
      return document.querySelector("main").innerHTML;
    };
    const expected = snapshots.map((text) => render(text, true));
    for (const [index, text] of snapshots.entries()) {
      if (render(text, false) !== expected[index]) throw new Error("Markdown mismatch: " + text);
    }
  });

  // A footnote can refer back across several previously rendered sections.
  const gfm = await page.evaluate(() => {
    const first = "Read www.example.test.\n\nKeep **reading**.";
    const pasted = "\ufeffA | B\n--- | ---\n1 | 2\n3 | 4";
    const row = first + "\n\nA | B\n--- | ---:\nX | ~~old~~";
    const table = row + "\nY\\|Z | `new`";
    const pastedRows = first + "\n\n| A | B |\n|---|---:|\n| [x](/x) | **two** |\n| y | `code` |";
    const list = table + "\n\n- [x] Complete\n- [ ] Check";
    const numbered = first + "\r\n\r\nSteps\r\n\r\n3. Read\r\n4. Edit";
    const note = "[^a]: A note.\n\n    More detail.\n\nRead this first.\n\nThen this.";
    const sources =
      '[old]: /old\r\n[doc-2]: </file>\r\n  "Title"\r\n[SS]: /sharp\r\n\r\nRead [old].\r\n\r\nSee';
    const quote = '> [doc]: /quoted\n>   "Title"\n\nSee [doc].\n\nLater';
    const cited = sources + " [DOC-2] and [ß].";
    const steps = [
      sources, sources + " [DOC-2].", cited, cited + "\r\n\r\nMore [old].",
      cited.replace("/file", "/new"), cited.replace("[SS]: /sharp\r\n", ""),
      quote, quote + " [doc].",
      note, note + "\n\nSee [^a].", note,
      "Ready\n- check", "Ready\n- ",
      pasted, pasted.replace("2", "2:"), first,
      pastedRows, pastedRows + "\n| [z](/", pastedRows + "\n| [z](/z) | new |",
      pastedRows.replace("**two**", "x\\|y"),
      row, table, table + " value", table.replace("---:", ":---"),
      table + "\n[bad](javascript:alert) | Z", table + "\n[good](/new) | Z",
      table + "\n## Heading", list, list + " **more**", list + "\n- [x] Done",
      list + "\n  - Nested", list + "\n\n- Loose",
      numbered, numbered + " it\r\n5. Done", numbered.replace("4.", "4)"),
      first + "\n\n```md\n- First\n- Next\n```",
      list + "[^a]", list + "[^a]\n\n[^a]: A note.\n\n    Continued.",
    ];
    const render = (source, baseline) => {
      window.gfm(source, baseline);
      return document.querySelector("main").innerHTML;
    };
    const expected = steps.map((text) => render(text, true));
    for (const [i, text] of steps.entries()) {
      if (render(text, false) !== expected[i]) throw new Error("GFM mismatch: " + text);
      if (text === first) document.querySelector("button").focus();
    }
    return document.activeElement.textContent;
  });
  assert.equal(gfm, "reading");

  const footnote = await page.evaluate(() => {
    const start = "Read [^a].\r\n\r\nCheck the cache.\r\n\r\n[^a]: First source.";
    const next = start + "\r\n\r\nSave the changes.";
    const end = next + "\r\n\r\nSee [^a] again.";
    window.gfm(end, true);
    const expected = document.querySelector("main").innerHTML;
    window.gfm(start);
    const link = document.querySelector("a[data-footnote-backref]");
    link.focus();
    const text = document.querySelector("section p").firstChild;
    getSelection().setBaseAndExtent(text, 0, text, 5);
    window.gfm(next);
    window.gfm(end, false, false);
    return {
      same: expected === document.querySelector("main").innerHTML,
      selected: getSelection().toString(),
      focused: link === document.activeElement,
    };
  });
  assert.deepEqual(footnote, { same: true, selected: "First", focused: true });

  const selectedRow = await page.evaluate(() => {
    const source = "Files\n\nPath | Status\n--- | ---\nindex.ts | done\nview.ts | **check**";
    window.gfm(source);
    const button = document.querySelector("td button");
    button.focus();
    const selection = getSelection();
    selection.selectAllChildren(document.querySelector("td"));
    window.gfm(source + " now\napp.ts | busy");
    window.gfm(source + " now\napp.ts | done\n\nFinished.", false, false);
    return [selection.toString(), button === document.activeElement];
  });
  assert.deepEqual(selectedRow, ["index.ts", true]);

  // Direct pipe tables keep focus and selection even when a later row falls back to remark.
  const pipeRow = await page.evaluate(() => {
    const source = "Files\n\n| Path | Status |\n| --- | ---: |\n| index.ts | **done** |\n| view.ts | check |";
    window.gfm(source);
    const button = document.querySelector("td button");
    button.focus();
    const selection = getSelection();
    selection.selectAllChildren(document.querySelector("td"));
    window.gfm(source + "\n| app.ts | busy |");
    window.gfm(source + "\n| app.ts | busy |\n| a\\|b.ts | ok |");
    return [selection.toString(), button === document.activeElement];
  });
  assert.deepEqual(pipeRow, ["index.ts", true]);

  // Local options (urlTransform, disallowedElements, skipHtml) keep settled sections mounted.
  const filtered = await page.evaluate(() => {
    const first = "Open **first** at [app](t3://thread/1) and ![skip](/x.png) <b>raw</b>.";
    window.filtered(first + "\n\nNext", false);
    const button = document.querySelector("button");
    button.focus();
    window.filtered(first + "\n\nNext update", false);
    const got = document.querySelector("main").innerHTML;
    const focused = button === document.activeElement;
    window.filtered(first + "\n\nNext update", true);
    return { same: got === document.querySelector("main").innerHTML, focused };
  });
  assert.deepEqual(filtered, { same: true, focused: true });

  const fence = await page.evaluate(() => {
    const opening = "See [the diff](/diff).\r\n\r\n- Review\r\n- Apply\r\n\r\n```ts\r\n";
    const first = "const value = cache.get(id);\r\n";
    const source = first.repeat(260);
    const tail = "if (value < 3) return;\n";
    window.render(["Waiting"], false);
    window.markdown("", false);
    window.markdown(opening + "const value", true);
    const code = document.querySelector("code");
    const selection = getSelection();
    selection.setBaseAndExtent(code.firstChild, 11, code.firstChild, 6);
    window.markdown(opening + "const value =", true);
    window.markdown(opening + source, true);
    window.markdown(opening + source + tail, true);
    for (const suffix of ["`", "``", "```\n"]) {
      window.markdown(opening + source + tail + suffix, true);
    }
    window.markdown(opening + source + tail + "```\n\nDone.", false);
    const selected = selection.toString();
    const backward = selection.anchorOffset > selection.focusOffset;
    const retained = code === document.querySelector("code");
    selection.selectAllChildren(code);
    const copied = selection.toString();
    window.markdown(opening + source + tail + "```\n\nDone.", false, true);
    selection.selectAllChildren(document.querySelector("code"));
    return { selected, backward, retained, copied, expected: selection.toString(), exact: code.textContent === source + tail };
  });
  assert.equal(fence.selected, "value");
  assert.equal(fence.backward, true);
  assert.equal(fence.exact, true);
  assert.equal(fence.copied, fence.expected);
  assert.equal(fence.retained, true);

  // A host can replace quoted code with a placeholder while it detects the language.
  const quoted = await page.evaluate(() => {
    const read = (source) => {
      window.quoted("> ```" + source);
      return document.querySelector("blockquote code")?.dataset.copied;
    };
    return [read("\n> first"), read("ts\n> first"), read("ts\n> first\n> second"), read("\n> first")];
  });
  assert.deepEqual(quoted, ["Loading", "first\n", "first\nsecond\n", "Loading"]);

  // A hidden React tree can commit new props without running layout effects.
  const completed = "Checking. All done.\n\n## Results";
  await page.evaluate((reply) => {
    window.background("Checking.", false);
    window.background(reply, true);
  }, completed);
  await page.waitForFunction(() => document.querySelector("h2")?.textContent === "Results");
  await page.evaluate((reply) => window.background(reply, false), completed);
  assert.equal(await page.locator("p").innerText(), "Checking. All done.");

  await page.route("https://example.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({ path: resolve(".local/example", name) });
  });
  await page.clock.install({ time: new Date(0) });
  await page.clock.pauseAt(new Date(1000));
  await page.goto("https://example.test/index.html");
  const reply = page.getByRole("article");
  await reply.waitFor({ state: "attached" });
  // Stop between frames. The last characters have arrived but may not be visible yet.
  await page.clock.runFor(140);
  await page.getByRole("button", { name: "Stop" }).press("Enter");
  assert.equal(await reply.innerText(), "The cache uses");
  await page.clock.runFor(5000);
  assert.equal(await reply.innerText(), "The cache uses");
  await page.clock.resume();
  await page.getByText("Read cache.ts").click();
  await page.getByRole("button", { name: "Replay" }).click();
  await page.getByText("Complete", { exact: true }).waitFor();
  assert.equal(
    await reply.locator("pre code.language-ts").textContent(),
    "const key = JSON.stringify([workspace, path]);\ncache.set(key, result);\n",
  );
  assert.match(await reply.innerText(), /its own result\.$/);
  assert.equal(await reply.getAttribute("aria-busy"), "false");
  assert.equal(await page.locator("details").evaluate((el) => el.open), true);
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + "/example.png" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
