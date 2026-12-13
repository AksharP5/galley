import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { resolve } from "node:path";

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
  assert.match(await reply.innerText(), /its own result\.$/);
  assert.equal(await reply.getAttribute("aria-busy"), "false");
  assert.equal(await page.locator("details").evaluate((el) => el.open), true);
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + "/example.png" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
