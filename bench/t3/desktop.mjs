import { spawn } from "node:child_process";
import { chromium } from "playwright-core";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { open } from "./browser.mjs";
import assert from "node:assert/strict";

for (const variant of ["control", "galley"]) {
  const dir = await mkdtemp(join(tmpdir(), "galley-electron-"));
  const child = spawn(
    process.env.ELECTRON,
    [
      "--user-data-dir=" + dir,
      "--mute-audio",
      "--ozone-platform=headless",
      "--remote-debugging-port=0",
      "bench/t3/electron.cjs",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const timer = setTimeout(() => child.kill(), 20000);
  try {
    const lines = createInterface({ input: child.stderr });
    let endpoint;
    for await (const line of lines) {
      if (line.startsWith("DevTools listening on ")) {
        endpoint = line.split(" ").at(-1);
        break;
      }
      console.error(line);
    }
    assert.ok(endpoint);
    const browser = await chromium.connectOverCDP(endpoint);
    const context = browser.contexts()[0];
    const win = context.pages()[0] ?? (await context.waitForEvent("page", { timeout: 6000 }));
    await win.setViewportSize({ width: 960, height: 720 });
    const { page, errors } = await open(browser, variant, 500, win);
    console.log(variant, await page.evaluate(() => navigator.userAgent));
    const start = "```ts\n" + "const value = read(0);\n".repeat(300) + "const total";
    const code = page.locator(".chat-markdown-shiki code");
    await page.evaluate((text) => window.push(text), start);
    await code.waitFor({ timeout: 6000 });
    const first = await code.locator(".line > span").first().elementHandle();
    const updated = start + " = read(42);";
    await page.evaluate((text) => window.push(text), updated);
    await code.getByText("42", { exact: true }).waitFor({ timeout: 6000 });
    assert.equal(await code.textContent(), updated.slice(6) + "\n");
    if (variant === "galley") assert.ok(await first.evaluate((token) => token.isConnected));
    const selected = await code.evaluate((el) => {
      const lines = el.querySelectorAll(".line");
      getSelection().setBaseAndExtent(lines[15], 0, lines[16], lines[16].childNodes.length);
      return getSelection().toString();
    });
    assert.match(selected, /read\(0\);\nconst value/);
    await page.evaluate((text) => window.finish(text + "\n```\n\n## Completed"), updated);
    await page.getByRole("heading", { name: "Completed" }).waitFor({ timeout: 6000 });
    if (variant === "galley") {
      assert.equal(await page.evaluate(() => getSelection().toString()), selected);
    }
    assert.deepEqual(errors, []);
    await browser.close();
  } finally {
    clearTimeout(timer);
    if (child.exitCode === null && !child.signalCode) {
      child.kill();
      await new Promise((resolve) => child.once("exit", resolve));
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
