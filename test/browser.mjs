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

  const streamed = await page.evaluate(() => {
    const prefix = "Review **changes**.\n\nHere is the [file][link].";
    window.markdown("", true);
    window.markdown(prefix, true);
    const button = document.querySelector("button");
    button.focus();
    const first = document.querySelector("p").firstChild;
    getSelection().setBaseAndExtent(first, 0, first, 6);
    const code = prefix + "\n\n```ts\nconst x = 1;\n\nconst y = 2;";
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

  await page.route("https://example.test/**", (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({ path: resolve(".local/example", name) });
  });
  await page.goto("https://example.test/index.html");
  await page.getByText("Read cache.ts").click();
  const reply = page.getByRole("article");
  await page.waitForFunction(() => document.querySelector("article")?.innerText.includes("cache"));
  await page.getByRole("button", { name: "Stop" }).click();
  const partial = await reply.innerText();
  await page.waitForTimeout(100);
  assert.equal(await reply.innerText(), partial);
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
