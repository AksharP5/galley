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
    await page.evaluate(() => window.push("**In progress**"));
    await page.getByText("In progress").waitFor({ timeout: 6000 });
    await page.evaluate(() => window.finish("## Completed\n\nFinal response"));
    await page.getByRole("heading", { name: "Completed" }).waitFor({ timeout: 6000 });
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
