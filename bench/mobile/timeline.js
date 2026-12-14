async function testTimeline() {
  const live = () => document.querySelector(".chat-markdown[data-streaming]");
  const frame = () => new Promise(requestAnimationFrame);
  async function waitFor(check, message) {
    for (let i = 0; i < 300; i++) {
      await frame();
      if (check()) return;
    }
    throw Error(message);
  }
  const pinned = () => {
    const viewport = window.list().getScrollableNode();
    return viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <= 1;
  };
  await waitFor(() => live()?.textContent === "Ready" && pinned(), "initial position");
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
  for (let i = 0; i < 24; i++) {
    source += " word" + i;
    window.push(source);
    await waitFor(() => live()?.textContent.endsWith("word" + i), "prose " + i);
  }
  if (selection.toString() !== selected) throw Error("lost selection");
  selection.removeAllRanges();
  draft.focus();
  const code = Array.from({ length: 160 }, (_, i) => "const a" + i + " = get(" + i + ");").join("\n");
  source += "\n\n```ts\n" + code + "\nconst total";
  window.push(source);
  const lines = () => live()?.querySelector(".chat-markdown-shiki code");
  await waitFor(() => lines()?.textContent.includes("const total"), "initial highlights");
  window.push(source + " = get(42);");
  await waitFor(() => lines()?.textContent.includes("const total = get(42);"), "partial code");
  window.finish(source + " = get(42);\n```\n\n## Complete");
  await waitFor(() => !live() && pinned() &&
    [...document.querySelectorAll('.chat-markdown :is([role="heading"],h2,h4)')]
      .some((heading) => heading.innerText === "Complete"), "final text or position");
  if (!document.body.innerText.includes("const total = get(42);")) throw Error("lost code");
  if (document.activeElement !== draft || draft.value !== "unsent") throw Error("draft");
}

testTimeline().then(
  () => { document.title = "passed"; },
  (error) => { document.title = "failed " + String(error); },
);
