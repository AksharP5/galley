import assert from "node:assert/strict";

// Both builds use the same production bundle, custom components and synchronous
// React updates. Measure through layout, excluding the deliberate frame waits.
async function stream({ paragraphs, baseline, reference }) {
  const frame = () => new Promise(requestAnimationFrame);
  const prefix = Array.from({ length: paragraphs }, (_, i) =>
    "Check " + i + ". Read `cache.get(key)` before updating the *limit*.\n\n",
  ).join("");
  let text = (reference ? "See [source][file].\n\n" : "") + prefix + "Checking";
  window.render(["Waiting"], true);
  await frame();

  function show(streaming) {
    const start = performance.now();
    window.markdown(text, streaming, baseline);
    window.scrollTo(0, document.body.scrollHeight);
    return performance.now() - start;
  }

  const open = show(true);
  const updates = [];
  for (let i = 1; i <= 24; i++) {
    await frame();
    await frame();
    text += " " + i;
    updates.push(show(true));
  }
  await frame();
  text += reference ? ".\n\n[file]: /cache.ts" : ".";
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
  for (const [name, paragraphs, reference] of [
    ["short", 1, false],
    ["prose", 260, false],
    ["reference", 260, true],
  ]) {
    let expected;
    for (let round = 0; round <= 4; round++) {
      for (const baseline of round % 2 ? [true, false] : [false, true]) {
        const { html, ...times } = await page.evaluate(stream, { paragraphs, baseline, reference });
        expected ??= html;
        assert.equal(html, expected);
        if (round) {
          const build = baseline ? "react-markdown" : "galley";
          console.log(JSON.stringify({ name, build, round, ...times }));
        }
      }
    }
  }
}
