import { chromium } from "playwright-core";
import { join } from "node:path";

export function launch() {
  return chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--mute-audio"],
  });
}

export async function open(browser, build, rows, existing) {
  const page = existing ?? (await browser.newPage({ viewport: { width: 960, height: 720 } }));
  const root = join(process.env.T3, "apps/web/dist", build);
  const errors = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
    console.error(error);
  });
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    return url.origin === "https://fixture.test" &&
      (url.pathname === "/fixture.html" || url.pathname.startsWith("/assets/"))
      ? route.fulfill({ path: join(root, url.pathname) })
      : route.abort();
  });
  await page.goto("https://fixture.test/fixture.html?rows=" + rows);
  await page.getByText("Ready", { exact: true }).waitFor({ timeout: 8000 });
  if (errors.length) throw new Error(errors.join("\n"));
  return { page, errors };
}
