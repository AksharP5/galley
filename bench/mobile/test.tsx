import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { createStream } from "@aksharp5/galley";
import { createBlockRenderer } from "@aksharp5/galley/react";

const Reply = createBlockRenderer<string, undefined>(
  (text, _, stable) => <p aria-busy={!stable}>{text}</p>,
  "batch",
);
const Lines = createBlockRenderer<string, undefined>(
  (text) => <span>{text}</span>,
  "lines",
);

function check(condition: boolean, message: string) {
  if (!condition) throw Error(message);
}

async function exercise() {
  const root = createRoot(document.querySelector("main")!);
  const draft = document.querySelector("input")!;
  const blocks = Array.from({ length: 50 }, (_, i) => "Paragraph " + i);
  const lines = Array.from({ length: 128 }, (_, i) => "const n = " + i + ";");
  lines[15] = "";
  lines[16] = "// مرحبا " + "wrapped text ".repeat(20);
  const stream = createStream(({ count, live }: { count: number; live: boolean }) => {
    flushSync(() =>
      root.render(
        <>
          <Reply blocks={blocks.slice(0, count)} streaming={live} context={undefined} />
          <pre data-wrap="true">
            <code><Lines blocks={lines} streaming={live} context={undefined} /></code>
          </pre>
          <details><summary>Tool result</summary>Success</details>
        </>,
      ),
    );
  });
  stream.push({ count: 20, live: true });
  const items = document.querySelectorAll("p");
  const selection = getSelection()!;
  selection.setBaseAndExtent(items[15]!.firstChild!, 0, items[16]!.firstChild!, 12);
  const selected = selection.toString();
  check(/Paragraph 15\s+Paragraph 16/.test(selected), "cross-group selection");
  const details = document.querySelector("details")!;
  details.open = true;
  for (let count = 21; count <= 48; count++) {
    stream.push({ count, live: true });
    await new Promise(requestAnimationFrame);
    check(document.querySelectorAll("p").length === count, "missed update " + count);
  }
  check(selection.toString() === selected, "selection lost while streaming");
  const code = document.querySelector("code")!;
  check(code.textContent === lines.join("\n"), "line separators");
  check(code.scrollWidth <= document.documentElement.clientWidth + 1, "code overflow");
  const height = code.offsetHeight;
  document.body.style.width = "215px";
  document.body.style.fontSize = "22px";
  check(code.offsetHeight > height, "code did not reflow");
  draft.focus();
  draft.value = "draft 中文";
  check(document.activeElement === draft, "draft focus");
  stream.push({ count: 49, live: true });
  stream.push({ count: 20, live: true });
  stream.finish({ count: 50, live: false });
  await new Promise(requestAnimationFrame);
  const last = document.querySelectorAll("p")[49];
  check(last?.textContent === "Paragraph 49" && last.getAttribute("aria-busy") === "false", "final state");
  check(details.open && details.isConnected, "tool state lost");
  check(document.activeElement === draft && draft.value === "draft 中文", "draft replaced");
}

exercise().then(
  () => { document.title = "passed"; },
  (error) => { document.title = "failed " + String(error); },
);
