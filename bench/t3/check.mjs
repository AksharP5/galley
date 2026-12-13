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
    states.push(
      await live.evaluate((el) => ({
        text: el.innerText,
        tags: [
          ...el.querySelectorAll(
            "p,ol,ul,li,strong,pre,code,table,tr,td,a,details,[role=heading],h4",
          ),
        ].map((e) => [e.tagName, e.getAttribute("href"), e.getAttribute("id")]),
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
  await live.getByText("row1199", { exact: false }).first().waitFor({ state: "attached" });
  await push(code + source + "\nconst last = lookup(1200);\n```");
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

const browser = await launch();
try {
  const original = await check(browser, "control");
  const updated = await check(browser, "galley");
  assert.ok(updated.drift <= original.drift + 1);
  assert.deepEqual(updated.states, original.states);
  assert.equal(updated.tree, original.tree);
  await largeReply(browser, "control");
  await largeReply(browser, "host");
  const kept = await largeReply(browser, "galley");
  assert.ok(kept.keptSelection && kept.keptWrap);
} finally {
  await browser.close();
}
