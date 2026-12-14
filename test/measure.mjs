import assert from "node:assert/strict";

// Both renderers use the same production bundle and synchronous React updates.
// Measure through layout, excluding the deliberate frame waits.
async function stream({ name, baseline }) {
  const frame = () => new Promise(requestAnimationFrame);
  const history = (count) =>
    Array.from(
      { length: count },
      (_, i) => "Check " + i + ". Read `cache.get(key)` before updating the *limit*.\n\n",
    ).join("");
  const mixed =
    "See [the docs](/docs).\n\n- Read the file\n- Edit it\n\n```ts\nconst x = 1;\n```\n\n";
  const start = name === "reference" ? "See [source][file].\n\n" : name === "mixed" ? mixed : "";
  let text =
    name === "code"
      ? "Review the code.\n\n```ts\n" + "const line = collection.get(key);\n".repeat(1000)
      : start + history(name === "short" ? 1 : name === "growing" ? 0 : 260) + "Checking";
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
    if (name === "code") text += "const key" + i + " = 4;\n";
    else if (name === "growing") text += "\n\n" + history(10) + "Verified " + i;
    else text += " " + i;
    updates.push(show(true));
  }
  await frame();
  text += name === "code" ? "```" : name === "reference" ? ".\n\n[file]: /cache.ts" : ".";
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
  for (const name of ["short", "prose", "mixed", "growing", "code", "reference"]) {
    let expected;
    for (let round = 0; round <= 4; round++) {
      for (const baseline of round % 2 ? [true, false] : [false, true]) {
        const { html, ...times } = await page.evaluate(stream, { name, baseline });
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
