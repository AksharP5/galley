import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFile, spawn } from "node:child_process";
import {
  lstatSync,
  symlinkSync,
  renameSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);
assert.ok(process.env.T3, "Set T3 to the checkout created with build.sh --app");
const root = resolve(process.env.T3);
const server = join(root, "apps/server");
const port = Number(process.env.PORT ?? 17913);

function recording(chunks, period) {
  const prompt = "session/prompt";
  const entries = [
    { type: "expect_outbound", frame: { kind: "request", method: prompt } },
    ...chunks.map((text) => ({
      type: "emit_inbound",
      afterMs: period,
      frame: {
        kind: "notification",
        method: "session/update",
        params: {
          sessionId: "local",
          update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text } },
        },
      },
    })),
    {
      type: "emit_inbound",
      frame: { kind: "response", method: prompt, result: { stopReason: "end_turn" } },
    },
  ];
  return entries.map((entry) => JSON.stringify(entry)).join("\n");
}

function workload(name) {
  const lines = (n, render) => Array.from({ length: n }, (_, i) => render(i + 1));
  const end = "\n\n## Review complete";
  if (name === "code")
    return [
      "The cache keys use separate namespaces. Here is the generated lookup table.\n\n```ts\n" +
        lines(900, (i) => "const entry" + i + " = cache.read(" + i + ");\n").join(""),
      ...lines(80, (i) => "const key" + i + " = index.get(" + i + ");\n"),
      "```" + end,
    ];
  if (name === "short")
    return [
      "The cache ",
      "key should include ",
      "the user’s ",
      "workspace ID. ",
      "That keeps ",
      "entries separate.",
      end,
    ];
  return [
    lines(260, (i) => "**Check " + i + ".** Read `cache.get(key)` before updating the limit.\n\n").join(
      "",
    ),
    ...lines(100, (i) => "Verified entry " + i + "." + (i % 4 ? " " : "\n\n")),
    end,
  ];
}

async function start() {
  const home = mkdtempSync(join(root, ".galley-run-"));
  const base = join(home, "base");
  const project = join(home, "Cache");
  mkdirSync(project);
  await run("git", ["init", "-q", "-b", "main", project]);
  mkdirSync(join(base, "userdata"), { recursive: true });
  const agent = join(home, "replay.ts");
  const original = readFileSync(join(server, "scripts/dev-replay-agent.ts"), "utf8");
  // Each generated frame already has its own pace. Preserve its boundaries and timestamp dispatch.
  const timed = original
    .replace("const WORDS_PER_CHUNK = 3;", "const WORDS_PER_CHUNK = Infinity;")
    .replace("const playTurn = async (", "const sent: number[] = [];\n  const playTurn = async (")
    .replace(
      "        send({\n          method: frame.method,",
      "        sent.push(Date.now());\n        send({\n          method: frame.method,",
    )
    .replace(
      "session.cancel = undefined;",
      'NodeFS.writeFileSync(new URL("./sent.json", import.meta.url), JSON.stringify(sent.splice(0))); session.cancel = undefined;',
    );
  writeFileSync(agent, timed);
  mkdirSync(join(home, "dev-replay"));
  const models = { code: "bench-stream", prose: "bench-heavy", short: "showcase" };
  for (const [name, model] of Object.entries(models)) {
    const file = model.replace("-", "_");
    const first = recording(["The cache module is ready for review."], 25);
    const turn = recording(workload(name), name === "short" ? 70 : 25);
    writeFileSync(join(home, "dev-replay", file + "_transcript.ndjson"), [first, turn].join("\n"));
  }
  const disabled = ["codex", "claudeAgent", "cursor", "muse", "pi", "opencode", "antigravity"];
  const providers = Object.fromEntries(disabled.map((driver) => [driver, { driver, enabled: false }]));
  providers.codex.config = { binaryPath: "/bin/false" };
  providers.devReplay = {
    displayName: "Replay (dev)",
    driver: "acpRegistry",
    config: { source: "local", commandPath: process.execPath, commandArgs: [agent] },
  };
  writeFileSync(
    join(base, "userdata/settings.json"),
    JSON.stringify({
      defaultModelSelection: { instanceId: "devReplay", model: "showcase" },
      providerInstances: providers,
    }),
  );
  const env = {
    HOME: home,
    USERPROFILE: home,
    PATH: process.env.PATH,
    LANG: "C.UTF-8",
    // A fresh HOME can make PATH shims download tools during provider discovery.
    MISE_AUTO_INSTALL: "false",
    MISE_OFFLINE: "true",
    T3CODE_ENVIRONMENT_LABEL: "Local",
    T3CODE_ENVIRONMENT_MACHINE_KIND: "laptop",
    T3CODE_DEV_SEED: "0",
    T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD: "0",
    OTEL_SDK_DISABLED: "true",
  };
  const cli = async (...args) =>
    (
      await run(process.execPath, ["src/bin.ts", ...args, "--base-dir", base], {
        env,
        cwd: server,
        timeout: 90000,
      })
    ).stdout;
  const child = spawn(
    process.execPath,
    ["src/bin.ts", "serve", "--host", "127.0.0.1", "--port", String(port), "--base-dir", base],
    { env, cwd: server, stdio: ["ignore", "ignore", "inherit"] },
  );
  const stop = () => {
    child.kill();
  };
  process.on("exit", stop);
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  for (let i = 0; !existsSync(join(base, "userdata/server-runtime.json")); i++) {
    if (child.exitCode !== null || i > 450) throw Error("Server unavailable");
    await wait(200);
  }
  await cli("project", "add", project);
  const ids = {};
  await Promise.all(
    Object.entries(models).map(async ([name, model]) => {
      const startThread = () =>
        cli(
          "thread",
          "start",
          project,
          "Prepare the cache module for review.",
          "--provider",
          "devReplay",
          "--model",
          model,
          "--title",
          "Cache review · " + name,
          "--wait",
          "--json",
        );
      for (let attempt = 0; ; attempt++) {
        try {
          ids[name] = JSON.parse(await startThread()).threadId;
          break;
        } catch (error) {
          if (attempt >= 8 || !error.stderr?.includes("not advertised")) throw error;
          await wait(1500);
        }
      }
    }),
  );
  const pairing = async () => {
    const url = (await cli("pair", "--label", "renderer")).match(/https?:\/\/\S+\/pair#token=\S+/)?.[0];
    if (!url) throw Error("Missing pairing URL");
    return url;
  };
  return { home, ids, pairing, stop };
}

// The same seeded server, native replay process and full composer serve every build.
// Measure when the result can be read, including the final scroll behind the composer.
function observe(name) {
  window.result = new Promise((resolve) => {
    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Enter") throw Error("Expected Enter");
        const start = performance.now();
        const clock = () => Math.round(performance.timeOrigin + performance.now());
        const frames = [];
        const tails = [];
        let last = start;
        let first;
        let highlighted;
        let lastIndex = 0;
        const viewport = document.querySelector(".messages-timeline-scroll");
        const draftTop = document.querySelector(".ProseMirror").getBoundingClientRect().top;
        const top = viewport.getBoundingClientRect().top;
        const visible = (node) => {
          const rect = node.getBoundingClientRect();
          return (
            rect.top < draftTop && rect.bottom > top && node.checkVisibility({ opacityProperty: true })
          );
        };
        function sample() {
          const now = performance.now();
          frames.push(Math.round((now - last) * 10) / 10);
          last = now;
          const live = viewport.querySelector(".chat-markdown[data-streaming]");
          const heading = viewport.querySelector("#user-content-review-complete");
          const reply = live ?? heading?.closest(".chat-markdown");
          if (reply) {
            const code = reply.querySelector(".chat-markdown-shiki code");
            const content = (code ?? reply).textContent;
            if (!first && content && visible(reply)) first = clock();
            if (code && !highlighted && visible(code)) highlighted = clock();
            const match =
              name === "code"
                ? /index\.get\((\d+)\);\s*$/.exec(content)
                : /Verified entry (\d+)\.\s*$/.exec(content);
            if (match && Number(match[1]) > lastIndex) {
              lastIndex = Number(match[1]);
              tails.push([lastIndex, clock()]);
            }
          }
          if (
            !live &&
            heading &&
            (name !== "code" || highlighted) &&
            heading.getBoundingClientRect().bottom <= draftTop &&
            visible(heading) &&
            viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1
          ) {
            resolve({
              frames,
              first,
              highlighted,
              tails,
              end: clock(),
              elapsed: Math.round(now - start),
            });
            return;
          }
          if (now - start > 18000) {
            resolve({
              error: {
                heading: Boolean(heading),
                live: Boolean(live),
                bottom: viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight,
              },
            });
            return;
          }
          requestAnimationFrame(sample);
        }
        requestAnimationFrame(sample);
      },
      { capture: true, once: true },
    );
  });
}

async function measure(app, build) {
  const { chromium } = createRequire(join(root, "scripts/package.json"))("playwright-core");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? "/usr/bin/chromium",
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1240, height: 780 } });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const metrics = async () =>
      Object.fromEntries(
        (await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]),
      );
    const url = await app.pairing();
    const shortOnly = process.argv.includes("--short");
    if (shortOnly) {
      // Playwright polls from another process. Sample the first visible row
      // inside the page as well to separate rendering from the polling delay.
      await page.addInitScript(() => {
        function sample() {
          const row = document.querySelector("[data-sidebar-row]");
          if (!row?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
            requestAnimationFrame(sample);
            return;
          }
          window.sidebarFrame = Math.round(performance.now());
        }
        requestAnimationFrame(sample);
      });
    }
    await page.goto(url);
    await page.waitForSelector("[data-sidebar-row]");
    const ready = Math.round(await page.evaluate(() => performance.now()));
    for (const name of shortOnly ? ["short"] : ["short", "code", "prose"]) {
      const row = page.locator('[data-sidebar-row$=":' + app.ids[name] + '"]').first();
      await row.click();
      await page.getByText("The cache module is ready for review.", { exact: true }).waitFor();
      const draft = page.locator(".ProseMirror[contenteditable=true]").first();
      await draft.click();
      const prompt =
        name === "code"
          ? "Show the lookup table and check the last 80 keys."
          : name === "short"
            ? "How should the cache key change?"
            : "Summarize the cache checks and verify the entries.";
      await page.keyboard.type(prompt, { delay: 24 });
      await wait(300);
      await page.evaluate(observe, name);
      const before = await metrics();
      await page.keyboard.press("Enter");
      const result = await page.evaluate(() => window.result);
      const after = await metrics();
      if (result.error) throw Error(name + " did not finish: " + JSON.stringify(result.error));
      const sent = JSON.parse(readFileSync(join(app.home, "sent.json"), "utf8"));
      const chunks = workload(name);
      assert.equal(sent.length, chunks.length);
      assert.ok(result.first && result.first >= sent[0]);
      assert.ok(result.end >= sent.at(-1));
      const final = page
        .locator(".chat-markdown")
        .filter({ has: page.locator("#user-content-review-complete") });
      if (name === "short") assert.match(await final.textContent(), /That keeps entries separate\./);
      if (name === "code") {
        const actual = await final.locator("code").textContent();
        assert.equal(actual, chunks.join("").split("```ts\n")[1].split("```")[0]);
      }
      if (name === "prose") {
        assert.equal(await final.locator("strong").count(), 260);
        assert.match(await final.textContent(), /Verified entry 100\./);
      }
      assert.deepEqual(errors, []);
      const delivery = {
        build,
        name,
        ready: name === "short" ? ready : undefined,
        sendToEnd: result.elapsed,
        provider: sent.at(-1) - sent[0],
        end: result.end - sent.at(-1),
        maxGap: Math.max(...result.frames),
        task: Math.round((after.TaskDuration - before.TaskDuration) * 1000),
      };
      if (shortOnly) {
        const sidebarFrame = await page.evaluate(() => window.sidebarFrame);
        assert.ok(sidebarFrame);
        console.log(JSON.stringify({ ...delivery, sidebarFrame }));
        return;
      }
      // Use the same point in replay for each aligned idle window, even when
      // one build spends an extra second scrolling the final reply into view.
      const longIdle = process.argv.includes("--idle");
      const aligned = process.argv.includes("--aligned");
      if (longIdle || aligned) {
        const remaining = sent.at(-1) + 3000 - Date.now();
        assert.ok(remaining > 0, "Reply missed the start of the idle window");
        await wait(remaining);
      } else {
        await wait(500);
      }
      // Keep deliberate collection out of the aligned idle period and its lead-in.
      if (!aligned) await cdp.send("HeapProfiler.collectGarbage");
      const idle = await metrics();
      await wait(longIdle ? 15000 : 3000);
      const rest = await metrics();
      if (aligned) await cdp.send("HeapProfiler.collectGarbage");
      const retained = aligned ? await metrics() : idle;
      const quantile = (values) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1];
      const lag = result.tails.map(([index, time]) => time - sent[index]);
      console.log(
        JSON.stringify({
          ...delivery,
          ...(aligned && { idleStart: 3000, idleLength: longIdle ? 15000 : 3000 }),
          first: result.first - sent[0],
          highlight: result.highlighted ? result.highlighted - sent[0] : undefined,
          observed: lag.length,
          p95: quantile(lag),
          stalls: result.frames.filter((x) => x > 34).length,
          idle: Math.round((rest.TaskDuration - idle.TaskDuration) * 10000) / 10,
          idleLayouts: rest.LayoutCount - idle.LayoutCount,
          idleScript: Math.round((rest.ScriptDuration - idle.ScriptDuration) * 10000) / 10,
          heap: Math.round((retained.JSHeapUsedSize / 1048576) * 10) / 10,
        }),
      );
    }
  } finally {
    await browser.close();
  }
}

const demo = process.argv.includes("--demo");
const build = process.argv.slice(2).find((value) => !value.startsWith("--")) ?? "galley";
assert.ok(["stock", "host", "galley"].includes(build));
const dist = join(root, "apps/web/dist");
const variant = join(root, ".galley-builds", build);
assert.ok(
  existsSync(join(variant, "index.html")) && lstatSync(dist).isSymbolicLink(),
  "Run build.sh --app first",
);
symlinkSync(variant, dist + ".next");
renameSync(dist + ".next", dist);
if (demo) assert.ok(process.stdout.isTTY, "Run the demo in a terminal");
const app = await start();
if (demo) {
  // Pair locally. Never put a bootstrap link in the JSON results or CI logs.
  console.log(await app.pairing());
} else {
  try {
    await measure(app, build);
  } finally {
    app.stop();
  }
}
