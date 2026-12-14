import assert from "node:assert/strict";
import { open, launch } from "./browser.mjs";

const pieces = [
  "## Review\n\nThe first **change",
  "** preserves [history](https://exa",
  "mple.com).\n\n- alpha\n- ",
  "beta\n\n| Key | Value |\n| ---",
  " | --- |\n| a | 1 |\n\n``",
  "`ts\nconst total = ",
  "42;\n``",
  "`\n\nAfter code",
  "\n\n<details><summary>Notes</summary>Hidden</details>",
  "\n\n[late][ref]\n\n[ref]: https://example.org",
  "\n\n## Review\n\nLast word",
];
const settle = (page) =>
  page.evaluate(async () => {
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
const atEnd = (page) =>
  page.waitForFunction(
    () => {
      const el = window.list().getScrollableNode();
      return el.scrollHeight - el.scrollTop - el.clientHeight <= 1;
    },
    null,
    { timeout: 3000 },
  );

async function check(browser, build) {
  const { page, errors } = await open(browser, build, 1000);
  page.setDefaultTimeout(4000);
  const live = page.locator(".chat-markdown[data-streaming]");
  const push = async (value) => {
    await page.evaluate((text) => window.push(text), value);
    await settle(page);
  };
  const states = [];
  await atEnd(page);
  assert.ok((await page.locator("[data-timeline-row-id]").count()) < 100);
  const disclosure = page.getByRole("button", { name: /Worked for/ });
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await page.getByText("vp test", { exact: false }).first().waitFor({ timeout: 3000 });
  await page.keyboard.press("Enter");
  let text = "";
  for (const piece of pieces) {
    text += piece;
    await push(text);
    if (text.includes("```ts")) await live.locator(".chat-markdown-shiki code").waitFor();
    states.push(
      await live.evaluate((el) => ({
        text: el.innerText,
        // Base UI numbers tooltips in mount order, including virtualized history.
        tags: [
          ...el.querySelectorAll(
            "p,ol,ul,li,strong,pre,code,table,tr,td,a,details,[role=heading],h4",
          ),
        ].map((e) => [
          e.tagName,
          e.getAttribute("href"),
          e.id.replace(/^base-ui-_r_\w+_$/, "base-ui"),
        ]),
      })),
    );
  }
  assert.match(await live.innerText(), /Last word/);
  assert.equal(await live.locator("table").count(), 1);
  await live.getByRole("button", { name: "Notes" }).click();
  assert.match(await live.innerText(), /Hidden/);
  const blocks = Array.from({ length: 32 }, (_, i) => "Paragraph " + i + " with **context**.");
  const prefix = blocks.join("\n\n");
  await push(prefix);
  await live.evaluate((el) => {
    const [first, second] = el.querySelectorAll("p");
    document.getSelection().setBaseAndExtent(first.firstChild, 0, second.firstChild, 11);
  });
  const selected = await page.evaluate(() => String(getSelection()));
  assert.match(selected, /Paragraph 1/);
  await push(prefix + "\n\nLive");
  assert.equal(await page.evaluate(() => String(getSelection())), selected);
  await page.evaluate(() => getSelection().removeAllRanges());
  await page.mouse.move(450, 360);
  await page.mouse.wheel(0, 3000);
  await atEnd(page);
  await page.setViewportSize({ width: 390, height: 650 });
  await atEnd(page);
  await page.mouse.move(170, 330);
  await page.mouse.wheel(0, -410);
  await page.waitForTimeout(350);
  await settle(page);
  const anchor = live.getByText("Paragraph 15 ", { exact: false });
  const top = async () => (await anchor.boundingBox()).y;
  const before = await top();
  await push(prefix + "\n\nLive\n\n" + "More text. ".repeat(120));
  const drift = Math.abs(before - (await top()));
  assert.ok(before > 0 && before < 600);
  await page.mouse.wheel(0, 3000);
  await atEnd(page);
  await page.getByRole("textbox").fill("draft");
  await push(prefix + "\n\nLive\n\n" + "More text. ".repeat(150));
  assert.equal(await page.evaluate(() => document.activeElement.value), "draft");
  await atEnd(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Page.setWebLifecycleState", { state: "frozen" });
  await cdp.send("Page.setWebLifecycleState", { state: "active" });
  await page.evaluate((text) => {
    window.push("discarded prefix");
    window.push("pending prefix");
    window.finish(text);
  }, text);
  await live.waitFor({ state: "detached", timeout: 3000 });
  await settle(page);
  await atEnd(page);
  const final = page.locator(".chat-markdown").filter({ hasText: "Last word" });
  assert.equal(await final.count(), 1);
  assert.doesNotMatch(await page.locator("body").innerText(), /pending prefix|discarded prefix/);
  const tree = await final.ariaSnapshot();
  assert.match(tree, /heading "Review"/);
  assert.match(tree, /link "history"/);
  assert.match(tree, /table/);
  assert.deepEqual(errors, []);
  console.error(build, { drift, frames: states.length, selected });
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + "/" + build + ".png" });
  await page.close();
  return { states, tree, drift };
}

async function largeReply(browser, build) {
  const { page, errors } = await open(browser, build, 80);
  page.setDefaultTimeout(8000);
  const lead = Array.from({ length: 32 }, (_, i) => "Finding " + i).join("\n\n");
  const source = Array.from(
    { length: 1200 },
    (_, i) => "const row" + i + " = lookup(" + i + ");",
  ).join("\n");
  const diff = Array.from({ length: 1200 }, (_, i) => "-old " + i + "\n+new " + i).join("\n");
  const push = async (text) => {
    await page.evaluate((value) => window.push(value), text);
    await settle(page);
  };
  const code = lead + "\n\n```ts\n";
  await push(code + source);
  const live = page.locator(".chat-markdown[data-streaming]");
  await live.locator(".chat-markdown-shiki .line").nth(1199).waitFor({ state: "attached" });
  const codeSelection = await live.evaluate((el) => {
    const lines = el.querySelectorAll(".chat-markdown-shiki .line");
    getSelection().setBaseAndExtent(lines[15], 0, lines[16], lines[16].childNodes.length);
    return getSelection().toString();
  });
  assert.match(codeSelection, /row15 = lookup\(15\);\s+const row16/);
  await push(code + source + "\nconst last = lookup(1200);\n```");
  if (build === "galley") {
    assert.equal(await page.evaluate(() => getSelection().toString()), codeSelection);
  }
  await page.evaluate(() => getSelection().removeAllRanges());
  const toggle = live.getByRole("button", { name: /wrap/i }).first();
  const initial = await toggle.getAttribute("aria-pressed");
  assert.match(initial, /^(true|false)$/);
  await toggle.click();
  assert.notEqual(await toggle.getAttribute("aria-pressed"), initial);
  const value = code + source + "\nconst last = lookup(1200);\n```\n\n```diff\n" + diff + "\n```";
  await push(value);
  await live.evaluate((el) => {
    const lines = el.querySelectorAll("p");
    getSelection().setBaseAndExtent(lines[15].firstChild, 0, lines[16].firstChild, 10);
  });
  const selected = await page.evaluate(() => getSelection().toString());
  assert.match(selected, /Finding 15\s+Finding 16/);
  await page.evaluate((text) => window.finish(text + "\n\nFinished"), value);
  await page.getByText("Finished", { exact: true }).waitFor();
  const final = page.locator(".chat-markdown").filter({ hasText: "Finished" });
  await final.locator(".chat-markdown-shiki").nth(1).waitFor({ state: "attached" });
  const content = await final.innerText();
  assert.match(content, /const last = lookup\(1200\);/);
  assert.match(content, /\+new 1199/);
  const keptSelection = (await page.evaluate(() => getSelection().toString())) === selected;
  const keptWrap =
    (await final.getByRole("button", { name: /wrap/i }).first().getAttribute("aria-pressed")) ===
    String(initial === "false");
  console.error(build, { keptSelection, keptWrap });
  assert.deepEqual(errors, []);
  await page.close();
  return { keptSelection, keptWrap };
}

async function streamingCode(browser, build) {
  const { page, errors } = await open(browser, build, 40);
  page.setDefaultTimeout(6000);
  const code = page.locator(".chat-markdown-shiki code");
  const toggle = page.getByRole("button", { name: /wrap/i }).first();
  const lines = Array.from({ length: 45 }, (_, i) => "const row" + i + " = read(" + i + ");");
  lines[2] = "  // " + "several words   ".repeat(14);
  lines[3] = "\tconst wide = '" + "W".repeat(160) + "';";
  lines[14] = lines[15] = lines[16] = "";
  lines[29] = "   ";
  lines[30] = "// مرحبا بالعالم";
  lines[31] = "  // <blink> & <b>hello</b>";
  let text = "```ts\n" + lines.join("\n");
  const update = async (value) => {
    await page.evaluate((source) => window.push(source), value);
    await settle(page);
    await code.waitFor();
  };
  // Replace the first language while its grammar can still be loading.
  await page.evaluate(() => window.push("```python\nprint('obsolete')"));
  await page.locator('.chat-markdown-codeblock[data-language="python"]').waitFor();
  await update(text);
  assert.equal(await code.textContent(), lines.join("\n") + "\n");
  const states = [];
  const snapshot = async () => {
    const state = await code.evaluate((el) => {
      const pre = el.parentElement;
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const selected = selection.toString();
      selection.removeAllRanges();
      return {
        text: el.textContent,
        visible: el.innerText,
        selected,
        size: [pre.scrollWidth, pre.scrollHeight],
        lines: Array.from(el.querySelectorAll(".line"), (line) => line.innerHTML),
        positions: Array.from(el.querySelectorAll(".line > span"), (token) => [
          token.offsetLeft,
          token.offsetTop,
          token.offsetWidth,
          token.offsetHeight,
        ]),
      };
    });
    states.push({ ...state, tree: await code.ariaSnapshot() });
  };
  for (const width of [960, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await settle(page);
    await snapshot();
    await toggle.click();
    await settle(page);
    await snapshot();
    await toggle.click();
  }
  for (const delta of [
    "\n/* split",
    "\ncomment */",
    "\nconst val",
    "ue = read(",
    "42);",
    "\n\n",
    "\n```",
  ]) {
    text += delta;
    await update(text);
    await snapshot();
  }
  await update("```ts\n" + lines.slice(0, 15).join("\n") + "\nconst changed = 7;");
  await snapshot();
  await page.evaluate((source) => window.finish(source), text);
  await page.locator(".chat-markdown[data-streaming]").waitFor({ state: "detached" });
  await settle(page);
  await snapshot();
  assert.deepEqual(errors, []);
  await page.close();
  return states;
}

async function prose(browser, build) {
  const { page, errors } = await open(browser, build, 0);
  page.setDefaultTimeout(5000);
  const live = page.locator(".chat-markdown[data-streaming]");
  const prefix = Array.from(
    { length: 50 },
    (_, i) => "Passage " + i + " with **context**.",
  ).join("\n\n");
  const push = async (text) => {
    await page.evaluate((value) => window.push(value), text);
    await settle(page);
  };
  await page.evaluate(() => document.fonts.ready);
  await push(prefix + "\n\nNext word");
  const opacityTransitions = (el) =>
    el.getAnimations({ subtree: true }).filter((a) => a.transitionProperty === "opacity").length;
  const fades = await live.evaluate(opacityTransitions);
  assert.ok(fades > 0, "New paragraphs should fade in");
  const geometry = await live.evaluate((el) => {
    const items = el.querySelectorAll("p");
    getSelection().setBaseAndExtent(items[15].firstChild, 0, items[32].firstChild, 10);
    return [...items].map((p) => p.getBoundingClientRect().top - el.getBoundingClientRect().top);
  });
  await push(prefix + "\n\nNext words in français and 中文");
  const selected = await page.evaluate(() => getSelection().toString());
  assert.match(selected, /Passage 15[\s\S]+Passage 32/);
  await page.evaluate(() => getSelection().removeAllRanges());
  await atEnd(page);
  await page.waitForTimeout(650);
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + "/" + build + "-prose.png" });
  const trees = [await live.ariaSnapshot()];
  await page.emulateMedia({ reducedMotion: "reduce" });
  await push(prefix + "\n\nNext words\n\nQuiet paragraph");
  assert.equal(await live.evaluate(opacityTransitions), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const text of [
    prefix + "\n\nNext [link](https://example.org)",
    "Edited **first** paragraph.\n\nNext plain text",
    "A [late][ref]\n\n[ref]: https://example.org\n\nNext plain text",
    "```txt\nfirst\n\nNext plain text",
    "- item\n\n  nested\n\nNext plain text",
  ]) {
    await push(text);
    if (text.startsWith("```")) {
      const code = live.locator(".chat-markdown-shiki code");
      await code.waitFor();
      assert.match(await code.ariaSnapshot(), /first Next plain text/);
    }
    trees.push(await live.ariaSnapshot());
  }
  await push(prefix + "\n\nLast paragraph\n\nOne more");
  assert.ok(await live.evaluate(opacityTransitions));
  await page.evaluate(
    (text) => window.finish(text),
    prefix + "\n\nLast paragraph complete\n\nOne more",
  );
  await live.waitFor({ state: "detached" });
  const final = page.locator(".chat-markdown").filter({ hasText: "Last paragraph complete" });
  await final.waitFor();
  if (build === "galley") assert.equal(await final.evaluate(opacityTransitions), 0);
  trees.push(await final.ariaSnapshot());
  assert.deepEqual(errors, []);
  console.error(build, { fades });
  await page.close();
  return { geometry, selected, trees };
}

async function finishWhileScrolling(browser, follow) {
  const { page, errors } = await open(browser, "galley", 2000);
  const prefix = Array.from({ length: 260 }, (_, i) => "Paragraph " + i + ".").join("\n\n");
  await page.evaluate((text) => window.push(text), prefix);
  await page.getByText("Paragraph 259.", { exact: true }).waitFor();
  await atEnd(page);
  if (!follow) {
    await page.mouse.move(450, 360);
    await page.mouse.wheel(0, -460);
    await page.waitForFunction(() => !window.list().getState().isFollowingEnd);
    await page.waitForTimeout(350);
  }
  const anchor = page.getByText("Paragraph 243.", { exact: true });
  const before = (await anchor.boundingBox()).y;
  await page.evaluate(async (text) => {
    for (let i = 0; i < 6; i++) {
      window.push(text += "\n\nUpdate " + i);
      await new Promise((resolve) => setTimeout(resolve, 65));
    }
    window.finish(text + "\n\n## Complete");
  }, prefix);
  await page.getByRole("heading", { name: "Complete" }).waitFor();
  await settle(page);
  if (follow) {
    const gap = await page.evaluate(() => {
      const el = window.list().getScrollableNode();
      return el.scrollHeight - el.scrollTop - el.clientHeight;
    });
    assert.ok(gap <= 1, "Completion left " + gap + "px below the viewport");
  } else {
    await page.waitForTimeout(450);
    assert.ok(Math.abs((await anchor.boundingBox()).y - before) <= 1, "Completion moved the reader");
  }
  assert.deepEqual(errors, []);
  await page.close();
}

async function selectWhileLoading(browser) {
  const { page, errors } = await open(browser, "galley", 0);
  const grammar = Promise.withResolvers();
  await page.route("**/*.js", async (route) => {
    await grammar.promise;
    await route.fallback();
  });
  const live = page.locator(".chat-markdown[data-streaming]");
  await page.evaluate(() => window.push("```python\nprint(42)\n```\n\n```python\nprint(43)\n```"));
  const first = live.locator("pre code").first();
  await first.waitFor({ timeout: 4000 });
  assert.equal(await first.innerText(), "print(42)\n");
  const selected = await first.evaluate((code) => {
    const range = document.createRange();
    range.selectNodeContents(code);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    return window.getSelection().toString();
  });
  assert.equal(selected.trimEnd(), "print(42)");
  await settle(page);
  grammar.resolve();
  const highlighted = live.locator(".chat-markdown-shiki code");
  await highlighted.filter({ hasText: "print(43)" }).waitFor({ timeout: 4000 });
  assert.equal(await page.evaluate(() => window.getSelection().toString()), selected);
  await page.evaluate(() => window.getSelection().removeAllRanges());
  await highlighted.filter({ hasText: "print(42)" }).waitFor({ timeout: 4000 });
  assert.deepEqual(errors, []);
  await page.close();
}

const browser = await launch();
try {
  await selectWhileLoading(browser);
  await finishWhileScrolling(browser, true);
  await finishWhileScrolling(browser, false);
  const baseline = await prose(browser, "control");
  assert.deepEqual(await prose(browser, "galley"), baseline);
  const original = await check(browser, "control");
  const updated = await check(browser, "galley");
  assert.ok(updated.drift <= original.drift + 1);
  assert.deepEqual(updated.states, original.states);
  assert.equal(updated.tree, original.tree);
  const reference = await streamingCode(browser, "control");
  assert.deepEqual(await streamingCode(browser, "host"), reference);
  assert.deepEqual(await streamingCode(browser, "galley"), reference);
  await largeReply(browser, "control");
  await largeReply(browser, "host");
  const kept = await largeReply(browser, "galley");
  assert.ok(kept.keptSelection && kept.keptWrap);
} finally {
  await browser.close();
}
