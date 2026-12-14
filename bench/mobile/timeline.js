async function testTimeline() {
  const live = () => document.querySelector(".chat-markdown[data-streaming]");
  const frame = () => new Promise(requestAnimationFrame);
  async function waitFor(check, message) {
    for (let i = 0; i < 300; i++) {
      await frame();
      if (check()) return;
    }
    const viewport = window.list().getScrollableNode();
    const gap = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop;
    throw Error(message + ", bottom gap " + gap + "px, streaming " + Boolean(live()) +
      ", final heading " + document.body.innerText.includes("Complete"));
  }
  const pinned = () => {
    const viewport = window.list().getScrollableNode();
    return viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1;
  };
  await waitFor(() => live()?.textContent === "Ready" && pinned(), "initial position");
  const ready = performance.now();
  const draft = document.querySelector('input[aria-label="Draft"]');
  draft.focus();
  draft.value = "unsent";
  const prefix = Array.from({ length: 50 }, (_, i) => "Paragraph " + i + " with **context**.")
    .join("\n\n");
  window.push(prefix + "\n\nLive");
  await waitFor(() => live()?.querySelectorAll("strong").length === 50, "markdown");
  const paragraphs = live().querySelectorAll("p");
  const selection = getSelection();
  selection.setBaseAndExtent(paragraphs[15].firstChild, 0, paragraphs[16].firstChild, 12);
  const selected = selection.toString();
  if (!/Paragraph 15[\s\S]+Paragraph 16/.test(selected)) throw Error("selection");
  let source = prefix + "\n\nLive";
  const frames = [];
  for (let i = 0; i < 24; i++) {
    const sent = performance.now();
    source += " word" + i;
    window.push(source);
    await waitFor(() => live()?.textContent.endsWith("word" + i), "prose " + i);
    frames.push(performance.now() - sent);
  }
  if (selection.toString() !== selected) throw Error("lost selection");
  selection.removeAllRanges();
  draft.focus();
  const code = Array.from({ length: 160 }, (_, i) => "const a" + i + " = get(" + i + ");").join("\n");
  source += "\n\n```ts\n" + code + "\nconst total";
  const sentCode = performance.now();
  window.push(source);
  const lines = () => live()?.querySelector(".chat-markdown-shiki code");
  await waitFor(() => lines()?.textContent.includes("const total"), "initial highlights");
  window.push(source + " = get(42);");
  await waitFor(() => lines()?.textContent.includes("const total = get(42);"), "partial code");
  const finish = performance.now();
  window.finish(source + " = get(42);\n```\n\n## Complete");
  await waitFor(() => !live() && pinned() &&
    [...document.querySelectorAll('.chat-markdown :is([role="heading"],h2,h4)')]
      .some((heading) => heading.innerText === "Complete"), "final text or position");
  if (!document.body.innerText.includes("const total = get(42);")) throw Error("lost code");
  if (document.activeElement !== draft || draft.value !== "unsent") throw Error("draft");
  frames.sort((a, b) => a - b);
  return {
    build: location.port === "9153" ? "galley" : "control",
    ready: Math.round(ready),
    prose95: Math.round(frames[Math.ceil(frames.length * 0.95) - 1]),
    code: Math.round(finish - sentCode),
    end: Math.round(performance.now() - finish),
  };
}

testTimeline().then(
  (result) => { document.title = "sample " + JSON.stringify(result); },
  (error) => { document.title = "failed " + location.port + " " + String(error); },
);
